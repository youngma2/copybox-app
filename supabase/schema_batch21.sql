-- 카피박스 21차 — 주문 정보 보관 동의와 자동 파기 (영민님 2026-12-24)
--
-- 손님이 (선택) 보관에 동의하면: 마지막 주문일부터 1년 동안 두고 지웁니다.
-- 동의하지 않으면: 출고·배송 완료 14일 뒤 지웁니다 (인쇄 파일과 같은 날, orders.pdf_purge_at).
--   취소한 주문은 취소 14일 뒤, 결제하지 않고 멈춘 주문은 30일 뒤.
-- 지우는 것: 이름·연락처·이메일·배송지·요청사항·명함 정보·시안·방문 수령 사진.
-- 남기는 것 (전자상거래법 제6조, 시행령 제6조): 주문번호·상품·금액·일시·상태는 5년, 주문 문의 글은 3년.
--
-- 기간을 바꾸면 src/config/retention.ts 도 같이 고칩니다. schema_batch20.sql 다음에 실행 (여러 번 실행해도 안전).

alter table public.orders add column if not exists info_retention_consent boolean not null default false;
alter table public.orders add column if not exists info_purged_at timestamptz;
comment on column public.orders.info_retention_consent is '손님이 주문 때 고른 (선택) 이름·연락처·주소·주문 내역 1년 보관 동의';
comment on column public.orders.info_purged_at is '보관 기간이 끝나 개인정보를 지운 시각. 거래 기록(번호·금액·일시)은 남음';

-- 손님이 '이미 지움'으로 넣어 자동 파기를 피하지 못하게 합니다.
create or replace function public.copybox_reset_info_purged()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.info_purged_at := null;
  return new;
end;
$$;
drop trigger if exists orders_reset_info_purged on public.orders;
create trigger orders_reset_info_purged before insert on public.orders
  for each row execute function public.copybox_reset_info_purged();

-- 1) 매일 새벽 Worker 가 서비스 키로 부릅니다. 지운 주문 수를 돌려줍니다. -------------------
create or replace function public.copybox_purge_due_personal_info()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_orders uuid[];
  v_customers uuid[];
begin
  -- 그 사이 새 주문이 들어온 손님을 지우지 않게 손님부터 잠급니다.
  perform 1 from public.customers c
    where c.deleted_at is null
      and exists (select 1 from public.orders o where o.customer_id = c.id and o.info_purged_at is null)
    order by c.id for update;

  select coalesce(array_agg(o.id), '{}'), coalesce(array_agg(distinct o.customer_id), '{}')
    into v_orders, v_customers
    from public.orders o
    join public.customers c on c.id = o.customer_id
   where o.info_purged_at is null
     and c.deleted_at is null
     and (
       (o.status in ('shipped', 'delivered') and o.pdf_purge_at <= now())
       or (o.status = 'canceled' and o.updated_at <= now() - interval '14 days')
       or (o.status = 'received' and o.payment_status <> 'confirmed' and o.updated_at <= now() - interval '30 days')
     )
     and (
       not o.info_retention_consent
       or (select max(x.created_at) from public.orders x where x.customer_id = o.customer_id) <= now() - interval '1 year'
     );

  -- 문의 글은 분쟁 처리 기록이라 3년 두고 지웁니다.
  update public.order_messages set body = '(보관 기간이 끝나 삭제됨)'
    where created_at <= now() - interval '3 years' and body <> '(보관 기간이 끝나 삭제됨)';

  if cardinality(v_orders) = 0 then return 0; end if;

  update public.orders
    set address = null, customer_request = null, card_text = null, card_info = null,
        pdf_purge_at = least(coalesce(pdf_purge_at, now()), now()),
        info_purged_at = now()
    where id = any (v_orders);
  update public.business_cards set card_text = null where order_id = any (v_orders);
  -- 손님이 재주문용 보관에 따로 동의해 [보관] 체크한 파일·시안은 남깁니다.
  update public.order_files set file_name = '(보관 기간이 끝나 삭제됨)' where order_id = any (v_orders) and not retain;
  delete from public.pickup_photos where order_id = any (v_orders);
  update public.card_proof_logs
    set proof_url = case when retain then proof_url end,
        proof_file_name = case when retain then proof_file_name end,
        body = case when kind in ('note', 'revision') then '(보관 기간이 끝나 삭제됨)' else body end
    where order_id = any (v_orders);
  update public.ai_proof_jobs set note = null where order_id = any (v_orders);

  -- 남은 주문이 없는 손님은 이름·연락처도 지웁니다. 같은 기기로 다시 오면 새 손님으로 시작합니다.
  update public.customers c
    set name = '보관 기간이 끝난 고객', phone = '00000000000', email = null, auth_user_id = null,
        deleted_at = now(), updated_at = now()
    where c.id = any (v_customers)
      and not exists (select 1 from public.orders o where o.customer_id = c.id and o.info_purged_at is null);

  return cardinality(v_orders);
end;
$$;
revoke all on function public.copybox_purge_due_personal_info() from public, anon, authenticated;
grant execute on function public.copybox_purge_due_personal_info() to service_role;
revoke all on function public.copybox_reset_info_purged() from public, anon, authenticated;

-- 2) 시안 그림 정리 — 개인정보를 지운 주문의 확정 시안도 R2에서 지웁니다 (나머지 규칙은 9차와 같음) ----
create or replace function public.copybox_purge_due_proof_images()
returns table (log_id uuid, image_key text, back_key text)
language sql
security definer
set search_path = public
as $$
  select l.id, l.image_key, l.back_key
  from public.card_proof_logs l
  join public.customers c on c.id = l.customer_id
  join public.orders o on o.id = l.order_id
  where l.image_key is not null
    and l.image_purged_at is null
    and not l.retain                                -- [보관] 체크한 시안은 지우지 않음
    and (
      c.deleted_at is not null                      -- 탈퇴: [보관] 빼고 모두
      or o.info_purged_at is not null               -- 보관 기간이 끝난 주문
      or (
        l.kind = 'proof'
        -- 고른 시안(확정한 것)은 남김 — 다시 주문 원본
        and not exists (
          select 1 from public.card_proof_logs k
          where k.order_id = l.order_id and k.kind = 'confirm'
            and k.version = l.version and coalesce(k.variant, 1) = coalesce(l.variant, 1)
        )
        -- 그 주문의 마지막 시안 활동(시안·확인·다시 받기·확정) 14일 뒤
        and (select max(a.created_at) from public.card_proof_logs a where a.order_id = l.order_id)
            < now() - interval '14 days'
      )
    )
  limit 500;
$$;
revoke all on function public.copybox_purge_due_proof_images() from public, anon, authenticated;
grant execute on function public.copybox_purge_due_proof_images() to service_role;
