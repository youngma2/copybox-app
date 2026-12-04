-- 카피박스 6차 DB 마이그레이션 — Cloudflare R2 파일 저장·주문 연결·파기 (Supabase 운영 모드용)
--
--   · 손님 파일은 R2 `orders/{손님 id}/{주문번호}/…` 경로에만 저장되고,
--     order_files 기록은 반드시 그 주문·그 주문자와 같은 경로여야 저장됩니다.
--   · 매일 Worker(cron)가 파기 예정일이 지난 파일을 R2에서 지우고 기록을 '파기됨'으로 바꿉니다.
--   · 탈퇴하면 파일 기록을 지우지 않고(지우면 R2 원본이 남아 버립니다) 파기 대상으로 돌려
--     다음 새벽 Worker가 R2 원본까지 지웁니다.
--   · 사장님이 [보관]으로 체크한 파일·시안은 14일 파기와 탈퇴 삭제에서 빠집니다(재주문용 보관).
--     손님이 주문할 때 고른 '(선택) 파일 보관 동의' 여부가 함께 기록됩니다(모든 상품).
--   · 명함 재주문 때 보관된 지난 확정 시안을 새 주문의 첫 시안으로 다시 쓸 수 있습니다(reorder_of).
--
-- 적용 순서: schema.sql → schema_batch4.sql → schema_batch5.sql → 이 파일. 여러 번 실행해도 안전합니다.

-- 1) 파기 시각 --------------------------------------------------------------
alter table public.order_files add column if not exists purged_at timestamptz;
comment on column public.order_files.purged_at is 'R2 원본을 지운 시각 (storage_path 는 비워지고 기록만 남습니다)';

-- 1-1) 파기 예외(보관) ------------------------------------------------------
alter table public.order_files add column if not exists retain boolean not null default false;
alter table public.order_files add column if not exists retain_set_at timestamptz;
alter table public.card_proof_logs add column if not exists retain boolean not null default false;
alter table public.orders add column if not exists file_retention_consent boolean not null default false;
comment on column public.order_files.retain is '사장님이 [보관] 체크 — 14일 파기·탈퇴 삭제에서 제외 (재주문 양식 보관)';
comment on column public.card_proof_logs.retain is '사장님이 [보관] 체크한 시안 — 탈퇴해도 시안 파일을 지우지 않음';
comment on column public.orders.file_retention_consent is '손님이 주문 때 고른 (선택) 파일·시안 보관 동의 — 탈퇴 후 보관의 근거';

-- 손님이 앱으로 보관 표시를 직접 바꾸지 못하도록, 새 파일·시안은 항상 '보관 안 함'으로 시작합니다.
create or replace function public.copybox_reset_retain_on_insert()
returns trigger
language plpgsql
as $$
begin
  new.retain := false;
  if tg_table_name = 'order_files' then new.retain_set_at := null; end if;
  return new;
end;
$$;

drop trigger if exists order_files_reset_retain on public.order_files;
create trigger order_files_reset_retain
  before insert on public.order_files
  for each row execute function public.copybox_reset_retain_on_insert();
drop trigger if exists card_proof_logs_reset_retain on public.card_proof_logs;
create trigger card_proof_logs_reset_retain
  before insert on public.card_proof_logs
  for each row execute function public.copybox_reset_retain_on_insert();

-- 보관 동의는 모든 상품(A4 출력·잉크·명함) 주문에서 손님이 고를 수 있습니다.
-- (예전에 만든 '명함만' 제한 트리거가 있으면 지웁니다.)
drop trigger if exists orders_card_only_retention_consent on public.orders;
drop function if exists public.copybox_card_only_retention_consent();

-- 사장님 전용 — 파일·시안 [보관] 체크 켜기/끄기
create or replace function public.copybox_set_file_retain(p_file_id uuid, p_retain boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_copybox_staff() then raise exception '사장님만 보관 여부를 바꿀 수 있습니다.'; end if;
  -- 손님이 주문 때 보관에 동의한 주문의 파일만 보관할 수 있습니다.
  if p_retain and not exists (
    select 1 from public.order_files f join public.orders o on o.id = f.order_id
    where f.id = p_file_id and o.file_retention_consent
  ) then
    raise exception '손님이 파일 보관에 동의한 주문만 보관할 수 있습니다.';
  end if;
  update public.order_files
     set retain = p_retain, retain_set_at = case when p_retain then now() else null end
   where id = p_file_id;
end;
$$;

create or replace function public.copybox_set_proof_retain(p_log_id uuid, p_retain boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_copybox_staff() then raise exception '사장님만 보관 여부를 바꿀 수 있습니다.'; end if;
  if p_retain and not exists (
    select 1 from public.card_proof_logs l join public.orders o on o.id = l.order_id
    where l.id = p_log_id and o.file_retention_consent
  ) then
    raise exception '손님이 파일 보관에 동의한 주문만 보관할 수 있습니다.';
  end if;
  update public.card_proof_logs set retain = p_retain where id = p_log_id;
end;
$$;

revoke all on function public.copybox_set_file_retain(uuid, boolean) from public, anon;
revoke all on function public.copybox_set_proof_retain(uuid, boolean) from public, anon;
grant execute on function public.copybox_set_file_retain(uuid, boolean) to authenticated;
grant execute on function public.copybox_set_proof_retain(uuid, boolean) to authenticated;

-- 1-2) 명함 재주문 — 지난 확정 시안 재사용 ------------------------------------
--   손님이 [다시 주문]에서 '지난번 확정 시안과 같게'를 고르면 새 주문에 원래 주문을 연결합니다.
--   같은 손님의 명함 주문이고, 사장님이 [보관] 체크한 시안이 남아 있을 때만 연결됩니다(아니면 비웁니다).
--   새 주문은 시안 수정 횟수 0회부터 시작하고, 손님이 시안을 다시 확인(OK)해야 인쇄로 넘어갑니다.
alter table public.orders add column if not exists reorder_of uuid references public.orders(id) on delete set null;
comment on column public.orders.reorder_of is '지난 확정 시안을 다시 쓰려는 원래 주문 (같은 손님·보관된 시안만)';

create or replace function public.copybox_check_reorder_of()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.reorder_of is not null and not exists (
    select 1
    from public.orders o
    join public.card_proof_logs l on l.order_id = o.id
    where o.id = new.reorder_of
      and o.customer_id = new.customer_id
      and o.product = 'card'
      and new.product = 'card'
      and l.kind = 'proof'
      and l.retain
      and l.proof_url is not null
  ) then
    new.reorder_of := null;
  end if;
  return new;
end;
$$;

drop trigger if exists orders_check_reorder_of on public.orders;
create trigger orders_check_reorder_of
  before insert on public.orders
  for each row execute function public.copybox_check_reorder_of();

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
    and f.purged_at is null
    and not f.retain;   -- [보관] 체크한 파일은 파기하지 않습니다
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
  -- 단, 사장님이 [보관] 체크한 파일은 그대로 둡니다(재주문 양식 보관).
  update public.order_files set file_name = '(탈퇴로 삭제됨)' where customer_id = p_customer_id and not retain;
  delete from public.pickup_photos where customer_id = p_customer_id;
  update public.order_messages set body = '(탈퇴로 삭제됨)' where customer_id = p_customer_id;
  update public.reviews set body = '탈퇴한 고객의 리뷰입니다.', photo_url = null where customer_id = p_customer_id;

  update public.card_proof_logs
    set proof_url = case when retain then proof_url else null end,
        proof_file_name = case when retain then proof_file_name else null end,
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
