-- 카피박스 25차 — 재주문용으로 보관한 파일·시안도 1년 뒤 지우기 (영민님 2026-12-25)
--
-- 손님이 (선택) 파일 보관에 동의하고 사장님이 [보관]에 체크한 파일·시안은 마지막 주문일부터 1년까지 두고,
-- 이름·연락처를 지우는 날(copybox_purge_due_personal_info) 함께 지웁니다. 탈퇴하면 바로 지웁니다.
-- 예전(6·21차)에는 [보관]한 파일이 끝없이 남아, 주인을 알 수 없는 파일이 될 수 있었습니다.
-- 그래서 파일 보관은 정보 보관에도 동의한 주문만 받습니다.
--
-- schema_batch24.sql 다음에 실행 (여러 번 실행해도 안전). 6·21차를 다시 실행하면 이 파일도 다시 실행합니다.
-- 기간을 바꾸면 src/config/retention.ts 도 같이 고칩니다.

-- 1) 파일 보관 동의는 정보 보관 동의가 있어야 남습니다 --------------------------------
create or replace function public.copybox_file_consent_needs_info()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.file_retention_consent := coalesce(new.file_retention_consent, false) and coalesce(new.info_retention_consent, false);
  return new;
end;
$$;
drop trigger if exists orders_file_consent_needs_info on public.orders;
create trigger orders_file_consent_needs_info before insert on public.orders
  for each row execute function public.copybox_file_consent_needs_info();
revoke all on function public.copybox_file_consent_needs_info() from public, anon, authenticated;

comment on column public.order_files.retain is '사장님이 [보관] 체크 — 14일 파기에서 제외. 마지막 주문 1년 뒤·탈퇴 때 지움';
comment on column public.card_proof_logs.retain is '사장님이 [보관] 체크한 시안 — 마지막 주문 1년 뒤·탈퇴 때 지움';
comment on column public.orders.file_retention_consent is '손님이 주문 때 고른 (선택) 파일·시안 1년 보관 동의 — 정보 보관에도 동의했을 때만';

-- 2) 매일 새벽 파기 — 21차와 같고, [보관]한 파일·시안도 지웁니다 ------------------------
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
  -- 재주문용으로 [보관]한 파일·시안도 같이 지웁니다. 원본은 같은 새벽 Worker 가 이어서 지웁니다.
  update public.order_files set file_name = '(보관 기간이 끝나 삭제됨)', retain = false, retain_set_at = null where order_id = any (v_orders);
  delete from public.pickup_photos where order_id = any (v_orders);
  update public.card_proof_logs
    set proof_url = null, proof_file_name = null, retain = false,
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

-- 3) 탈퇴 — 6차와 같고, [보관]한 파일·시안도 지웁니다 --------------------------------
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
  -- 재주문용으로 [보관]한 파일도 주인을 알 수 없게 되므로 같이 지웁니다.
  update public.order_files set file_name = '(탈퇴로 삭제됨)', retain = false, retain_set_at = null where customer_id = p_customer_id;
  delete from public.pickup_photos where customer_id = p_customer_id;
  update public.order_messages set body = '(탈퇴로 삭제됨)' where customer_id = p_customer_id;
  update public.reviews set body = '탈퇴한 고객의 리뷰입니다.', photo_url = null where customer_id = p_customer_id;

  update public.card_proof_logs
    set proof_url = null, proof_file_name = null, retain = false,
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
