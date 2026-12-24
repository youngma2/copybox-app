-- 카피박스 33차 — 보관 기간 바꾸기 (영민님 2026-12-25)
--
-- 1) 보관에 동의한 주문: 정보와 재주문용 파일·시안을 마지막 주문일부터 3년 (예전 1년).
--    파일 보관에 동의하면 사장님이 누르지 않아도 [보관]으로 시작합니다. 사장님은 [보관]을 끌 수 있습니다.
-- 2) 동의하지 않은 주문: 출고·배송 완료 4개월 뒤 지움 (예전 14일). 불량을 알릴 수 있는 3개월보다 길게 둡니다.
--    완료에서 멈춘 주문(방문 수령 뒤 [받았어요]를 안 누름)도 4개월 뒤 지웁니다.
--    취소한 주문 14일, 결제하지 않은 주문 30일은 그대로입니다.
-- 3) 거래 기록의 이름·연락처·주소는 다른 정보와 나눠 5년 (전자상거래법 제6조). 결제한 주문만 옮기고,
--    앱 어디에서도 읽지 않습니다. 확인할 일이 있으면 Supabase 대시보드에서만 봅니다.
--
-- 4) 명함: 손님이 [내 정보만 바꾸기]를 고른 주문은 올린 명함 파일도 매장 PC(3060) 작업에 넘깁니다.
--
-- 5) 안료 잉크(옛 이름 잉크 방식)는 일반 A4 용지와 컬러·혼합만 받습니다.
--
-- schema_batch32.sql 다음에 실행 (여러 번 실행해도 안전). 6·9·22·24·25·32차를 다시 실행하면 30차와 이 파일도 다시 실행합니다.
-- 기간을 바꾸면 src/config/retention.ts 도 같이 고칩니다.

comment on column public.order_files.retain is '재주문용 보관 — 손님이 동의하면 켜진 채 시작. 마지막 주문 3년 뒤·탈퇴 때 지움';
comment on column public.card_proof_logs.retain is '재주문용 보관 시안 — 마지막 주문 3년 뒤·탈퇴 때 지움';
comment on column public.orders.info_retention_consent is '손님이 주문 때 고른 (선택) 이름·연락처·주소·주문 내역 3년 보관 동의';
comment on column public.orders.file_retention_consent is '손님이 주문 때 고른 (선택) 파일·시안 3년 보관 동의 — 정보 보관에도 동의했을 때만';

-- 1) 재주문용 보관은 손님 동의대로 시작 ------------------------------------------------
-- 손님이 보낸 retain 값은 쓰지 않고, 그 주문의 동의만 봅니다.
create or replace function public.copybox_reset_retain_on_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.retain := false;
  if tg_table_name = 'order_files' then
    new.retain := coalesce((select o.file_retention_consent from public.orders o where o.id = new.order_id), false);
    new.retain_set_at := case when new.retain then now() end;
  end if;
  return new;
end;
$$;
revoke all on function public.copybox_reset_retain_on_insert() from public, anon, authenticated;

-- 시안은 손님이 확정한 것만 보관으로 켭니다.
create or replace function public.copybox_retain_confirmed_proof()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.card_proof_logs l set retain = true
    from public.orders o
   where o.id = new.order_id and o.file_retention_consent
     and l.order_id = new.order_id and l.kind = 'proof'
     and l.version = new.version and coalesce(l.variant, 1) = coalesce(new.variant, 1);
  return null;
end;
$$;
revoke all on function public.copybox_retain_confirmed_proof() from public, anon, authenticated;
drop trigger if exists card_proof_logs_retain_confirmed on public.card_proof_logs;
create trigger card_proof_logs_retain_confirmed after insert on public.card_proof_logs
  for each row when (new.kind = 'confirm') execute function public.copybox_retain_confirmed_proof();

-- 2) 거래 기록 5년 ---------------------------------------------------------------------
create table if not exists public.trade_records (
  order_id   uuid primary key references public.orders (id) on delete cascade,
  name       text not null,
  phone      text not null,
  address    text,
  keep_until timestamptz not null
);
comment on table public.trade_records is '법으로 남기는 거래 기록의 이름·연락처·주소. 개인정보를 지울 때 옮겨 5년 뒤 지움. 재주문·광고·조회에 쓰지 않음';
alter table public.trade_records enable row level security;
revoke all on public.trade_records from public, anon, authenticated;

create or replace function public.copybox_keep_trade_records(p_order_ids uuid[])
returns void
language sql
security definer
set search_path = public
as $$
  -- 5년은 그 주문의 마지막 상태(출고·배송 완료·취소)가 된 날부터 셉니다.
  insert into public.trade_records (order_id, name, phone, address, keep_until)
  select o.id, c.name, c.phone, o.address,
         greatest(o.created_at, (select max(h.created_at) from public.order_status_history h where h.order_id = o.id)) + interval '5 years'
    from public.orders o
    join public.customers c on c.id = o.customer_id
   where o.id = any (p_order_ids)
     and o.payment_status = 'confirmed'
     and o.info_purged_at is null
     and c.deleted_at is null
  on conflict (order_id) do nothing;
$$;
revoke all on function public.copybox_keep_trade_records(uuid[]) from public, anon, authenticated;

-- 3) 매일 새벽 파기 — 25차와 같고, 1년 → 3년 · 거래 기록 옮기기 --------------------------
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
       -- 방문 수령 손님이 [받았어요]를 누르지 않아 완료에 멈춘 주문
       or (o.status = 'done' and o.updated_at <= now() - interval '4 months')
       or (o.status = 'canceled' and o.updated_at <= now() - interval '14 days')
       or (o.status = 'received' and o.payment_status <> 'confirmed' and o.updated_at <= now() - interval '30 days')
     )
     and (
       not o.info_retention_consent
       or (select max(x.created_at) from public.orders x where x.customer_id = o.customer_id) <= now() - interval '3 years'
     );

  -- 문의 글은 분쟁 처리 기록이라 3년 두고 지웁니다.
  update public.order_messages set body = '(보관 기간이 끝나 삭제됨)'
    where created_at <= now() - interval '3 years' and body <> '(보관 기간이 끝나 삭제됨)';

  delete from public.trade_records where keep_until <= now();

  if cardinality(v_orders) = 0 then return 0; end if;

  -- 지우기 전에, 법으로 남겨야 하는 이름·연락처·주소만 따로 옮깁니다.
  perform public.copybox_keep_trade_records(v_orders);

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

-- 4) 탈퇴 — 25차와 같고, 거래 기록 옮기기 -------------------------------------------------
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

  -- 지우기 전에, 법으로 남겨야 하는 이름·연락처·주소만 따로 옮깁니다.
  perform public.copybox_keep_trade_records(array(select id from public.orders where customer_id = p_customer_id));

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

-- 5) 지우기 30일 전 안내 — 22차와 같고, 1년 → 3년 ------------------------------------------
create or replace function public.copybox_info_notices_due(p_limit integer default 50)
returns table (customer_id uuid, customer_name text, customer_email text, keep_until timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select c.id, c.name, c.email, l.last_order + interval '3 years'
    from public.customers c
    join lateral (
      select max(o.created_at) as last_order,
             bool_or(o.info_retention_consent and o.info_purged_at is null) as keeping
        from public.orders o where o.customer_id = c.id
    ) l on l.keeping
    left join public.info_notices n on n.customer_id = c.id
   where c.deleted_at is null
     and btrim(coalesce(c.email, '')) <> ''
     and l.last_order + interval '3 years' > now()
     and l.last_order + interval '3 years' <= now() + interval '30 days'
     and (n.sent_at is null or n.sent_at < l.last_order)
   order by l.last_order
   limit greatest(1, least(p_limit, 200));
$$;
revoke all on function public.copybox_info_notices_due(integer) from public, anon, authenticated;
grant execute on function public.copybox_info_notices_due(integer) to service_role;

-- 6) [받았어요] 로 배송 완료가 될 때의 파기 예정일 14일 → 4개월 ------------------------------
-- 30차가 고친 본인 확인을 되돌리지 않게 기간만 바꿉니다.
do $$
declare
  v_def text := pg_get_functiondef('public.copybox_confirm_pickup(uuid)'::regprocedure);
begin
  if position('interval ''4 months''' in v_def) = 0 then
    if position('interval ''14 days''' in v_def) = 0 then raise exception 'copybox_confirm_pickup 의 파기 기간을 찾지 못했어요.'; end if;
    execute replace(v_def, 'interval ''14 days''', 'interval ''4 months''');
  end if;
end;
$$;

-- 7) 매장 PC 작업에 올린 명함 파일 넘기기 -----------------------------------------------------
-- 9차 함수의 파일 고르는 줄만 바꿉니다. 명함 주문의 body 는 손님이 올린 완성된 명함 파일입니다.
do $$
declare
  v_oid oid;
  v_def text;
begin
  select p.oid into strict v_oid from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'copybox_pc_claim_job';
  v_def := pg_get_functiondef(v_oid);
  if position('fileUse' in v_def) = 0 then
    if position('f.role in (''logo'', ''sample'')' in v_def) = 0 then raise exception 'copybox_pc_claim_job 의 파일 줄을 찾지 못했어요.'; end if;
    execute replace(v_def, 'f.role in (''logo'', ''sample'')',
      '(f.role in (''logo'', ''sample'') or (f.role = ''body'' and v_order.card_info ->> ''fileUse'' = ''edit''))');
  end if;
end;
$$;

-- 8) 안료 잉크(product = 'ink')는 일반 A4 용지만 — 프린터가 잉크젯이라 미색·두꺼운 종이를 못 씁니다 -----------
-- 흑백만 있는 문서도 받지 않습니다 (A4 흑백 레이저로 안내). 금액 검사 함수에는 세 줄만 끼웁니다 (32차의 제주·섬 줄이 빠지지 않게). 24차를 다시 실행했으면 32·33차도 다시 실행하세요.
do $$
declare
  v_def   text := pg_get_functiondef('public.copybox_validate_new_order()'::regprocedure);
  v_body  text := 'v_ivory := new.body_paper = ''ivory80'';';
  v_cover text := 'new.cover_sides := coalesce(new.cover_sides, ''single'');';
begin
  if position('일반 A4 용지만' in v_def) > 0 then return; end if;
  if position(v_body in v_def) = 0 or position(v_cover in v_def) = 0 then
    raise exception 'copybox_validate_new_order 의 용지 줄을 찾지 못했어요. 24차를 먼저 실행해 주세요.';
  end if;
  v_def := replace(v_def, v_body, v_body || chr(10) ||
    '  if new.product = ''ink'' and v_ivory then raise exception ''안료 잉크는 일반 A4 용지만 쓸 수 있습니다.''; end if;' || chr(10) ||
    '  if new.product = ''ink'' and (new.color_mode = ''mono'' or (new.color_mode = ''mixed'' and coalesce(new.color_pages, 0) = 0)) then raise exception ''모두 흑백인 파일은 A4 흑백으로 주문해 주세요.''; end if;');
  v_def := replace(v_def, v_cover, 'if new.product = ''ink'' and new.cover_paper <> ''plain80'' then raise exception ''안료 잉크 표지는 일반 A4 용지만 쓸 수 있습니다.''; end if;' || chr(10) || '    ' || v_cover);
  execute replace(v_def, '잉크 방식', '안료 잉크');
end;
$$;
