-- 카피박스 6차 DB 마이그레이션 — Cloudflare R2 파일 저장·주문 연결·파기 (Supabase 운영 모드용)
--
--   · 손님 파일은 R2 `orders/{손님 id}/{주문번호}/…` 경로에만 저장되고,
--     order_files 기록은 반드시 그 주문·그 주문자와 같은 경로여야 저장됩니다.
--   · 매일 Worker(cron)가 파기 예정일이 지난 파일을 R2에서 지우고 기록을 '파기됨'으로 바꿉니다.
--   · 탈퇴하면 파일 기록을 지우지 않고(지우면 R2 원본이 남아 버립니다) 파기 대상으로 돌려
--     다음 새벽 Worker가 R2 원본까지 지웁니다.
--
-- 적용 순서: schema.sql → schema_batch4.sql → schema_batch5.sql → 이 파일. 여러 번 실행해도 안전합니다.

-- 1) 파기 시각 --------------------------------------------------------------
alter table public.order_files add column if not exists purged_at timestamptz;
comment on column public.order_files.purged_at is 'R2 원본을 지운 시각 (storage_path 는 비워지고 기록만 남습니다)';

-- 2) 파일 ↔ 주문자 연결 검사 — 주문자 일치 + 저장 경로 규칙 ------------------------
create or replace function public.copybox_check_order_file_owner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
begin
  select * into v_order from public.orders o where o.id = new.order_id;
  if not found or v_order.customer_id <> new.customer_id then
    raise exception 'order_files.customer_id does not match orders.customer_id';
  end if;
  if new.storage_path is not null
     and left(new.storage_path, char_length('orders/' || v_order.customer_id || '/' || v_order.order_number || '/'))
         <> 'orders/' || v_order.customer_id || '/' || v_order.order_number || '/' then
    raise exception '파일 저장 경로가 이 주문(%)의 경로가 아닙니다.', v_order.order_number;
  end if;
  return new;
end;
$$;

-- 3) 파기 대상 목록 · 파기 표시 (Worker cron 이 서비스 키로만 부릅니다) -------------
drop function if exists public.copybox_purge_due_pdfs();
create or replace function public.copybox_purge_due_pdfs()
returns table (file_id uuid, order_id uuid, file_name text, storage_path text)
language sql
security definer
set search_path = public
as $$
  select f.id, f.order_id, f.file_name, f.storage_path
  from public.order_files f
  join public.orders o on o.id = f.order_id
  where o.pdf_purge_at is not null
    and o.pdf_purge_at <= now()
    and f.storage_path is not null
    and f.purged_at is null;
$$;

create or replace function public.copybox_mark_file_purged(p_file_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.order_files set storage_path = null, purged_at = now() where id = p_file_id;
$$;

revoke all on function public.copybox_purge_due_pdfs() from public, anon, authenticated;
revoke all on function public.copybox_mark_file_purged(uuid) from public, anon, authenticated;
grant execute on function public.copybox_purge_due_pdfs() to service_role;
grant execute on function public.copybox_mark_file_purged(uuid) to service_role;

-- 4) 탈퇴 RPC — 파일 기록을 지우지 않고 즉시 파기 대상으로 ------------------------
create or replace function public.copybox_delete_my_data(p_customer_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid;
begin
  select auth_user_id into v_owner from public.customers where id = p_customer_id;
  if v_owner is distinct from auth.uid() and not public.is_copybox_staff() then
    raise exception '본인 정보만 삭제할 수 있습니다.';
  end if;

  update public.orders
    set address = null, customer_request = null, card_text = null, card_info = null,
        pdf_purge_at = least(coalesce(pdf_purge_at, now()), now()),
        updated_at = now()
    where customer_id = p_customer_id;
  -- 파일 이름에도 개인정보가 들어갈 수 있어 지우고, R2 원본은 다음 새벽 Worker 가 지웁니다.
  update public.order_files set file_name = '(탈퇴로 삭제됨)' where customer_id = p_customer_id;
  delete from public.pickup_photos where customer_id = p_customer_id;
  update public.order_messages set body = '(탈퇴로 삭제됨)' where customer_id = p_customer_id;
  update public.reviews set body = '탈퇴한 고객의 리뷰입니다.', photo_url = null where customer_id = p_customer_id;

  update public.card_proof_logs
    set proof_url = null,
        proof_file_name = null,
        body = case when kind in ('note', 'revision') then '(탈퇴로 삭제됨)' else body end
    where customer_id = p_customer_id;

  update public.customers
    set name = '탈퇴한 고객', phone = '00000000000', email = null,
        deleted_at = now(), updated_at = now()
    where id = p_customer_id;
end;
$$;

revoke all on function public.copybox_delete_my_data(uuid) from public;
grant execute on function public.copybox_delete_my_data(uuid) to authenticated;
