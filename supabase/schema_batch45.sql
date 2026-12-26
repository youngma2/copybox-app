-- 카피박스 45차 — 토스 결제 승인·취소 (2026-12-26)
--
--   · 새 온라인 주문은 '미결제'로 시작합니다. 서버(Worker)가 토스에서 승인을 받아야 '결제 완료'가 됩니다.
--     미결제 주문은 사장님 목록·접수 메일·월 건수·첫 주문 자리·3060 작업에 들어가지 않습니다.
--   · 결제 기록(order_payments)은 서버만 쓰고 사장님만 봅니다. 카드 번호는 받지도 저장하지도 않습니다.
--   · 취소하면 주문부터 멈추고(취소) 토스 결제를 취소합니다. 토스가 답하지 않으면 1분 예약이 다시 합니다.
--
-- schema_batch44.sql(취소할 수 있는 때) 다음에 실행 (여러 번 실행해도 안전). Worker·홈페이지 배포보다 먼저 실행합니다.

-- 1) 결제 기록 ---------------------------------------------------------------------------
create table if not exists public.order_payments (
  id            uuid primary key default gen_random_uuid(),
  order_id      uuid not null references public.orders (id) on delete restrict,
  payment_key   text not null unique check (char_length(payment_key) between 1 and 200),
  toss_order_id text not null check (toss_order_id ~ '^[A-Za-z0-9_=-]{6,64}$'),
  amount        integer not null check (amount > 0),
  -- confirming: 승인 중(답을 아직 모름) · done: 결제됨 · failed: 승인 안 됨 · canceling: 환불 중 · canceled: 환불됨
  status        text not null default 'confirming' check (status in ('confirming', 'done', 'failed', 'canceling', 'canceled')),
  method        text,
  receipt_url   text,
  approved_at   timestamptz,
  canceled_at   timestamptz,
  cancel_reason text,
  attempts      integer not null default 0,
  next_try_at   timestamptz not null default now(),
  last_error    text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
comment on table public.order_payments is '토스 결제 기록 — 서버만 씀. 거래 기록이라 5년 보관';
create index if not exists order_payments_order_idx on public.order_payments (order_id, created_at);
create index if not exists order_payments_open_idx on public.order_payments (next_try_at) where status in ('confirming', 'canceling');
-- 한 주문에 살아 있는 결제는 하나만 (두 번 결제 방지)
create unique index if not exists order_payments_one_live_idx on public.order_payments (order_id) where status in ('confirming', 'done');

alter table public.order_payments enable row level security;
revoke all on public.order_payments from public, anon, authenticated;
grant select on public.order_payments to authenticated, service_role;
drop policy if exists "order payments staff select" on public.order_payments;
create policy "order payments staff select" on public.order_payments for select to authenticated using (public.is_copybox_staff());

drop trigger if exists order_payments_touch_updated_at on public.order_payments;
create trigger order_payments_touch_updated_at before update on public.order_payments
  for each row execute function public.copybox_touch_updated_at();

-- 2) 새 온라인 주문은 미결제로 시작 ------------------------------------------------------------
-- 이름이 zz 라 금액 검사(orders_validate_*)가 상태를 정한 뒤에 돕니다.
create or replace function public.copybox_start_unpaid()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.payment_method in ('card', 'easy_pay') then
    new.payment_status := 'unpaid';
    new.payment_confirmed_at := null;
  end if;
  return new;
end;
$$;
revoke all on function public.copybox_start_unpaid() from public, anon, authenticated;
drop trigger if exists orders_zz_start_unpaid on public.orders;
create trigger orders_zz_start_unpaid before insert on public.orders
  for each row execute function public.copybox_start_unpaid();

-- 3060은 결제된 주문만 만듭니다 (37차 함수에 결제 조건만 더함)
create or replace function public.copybox_job_order_open(p_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select o.status <> 'canceled' and o.payment_status = 'confirmed' and o.info_purged_at is null and c.deleted_at is null
    from public.orders o join public.customers c on c.id = o.customer_id where o.id = p_order_id;
$$;
revoke all on function public.copybox_job_order_open(uuid) from public, anon, authenticated;

-- 3) 첫 주문 할인 — 결제한 주문만 자리를 차지합니다. 결제 직전에 한 번 더 확인합니다. ---------------------
create or replace function public.copybox_first_order_left()
returns boolean
language sql
volatile
security definer
set search_path = public
as $$
  select coalesce((select enabled from public.first_order_promo), false)
     and (select count(*) from public.orders where first_order_discount and status <> 'canceled' and payment_status <> 'unpaid')
         < (select max_families from public.copybox_first_order_basis());
$$;
revoke all on function public.copybox_first_order_left() from public, anon, authenticated;

-- 이 손님(같은 연락처·같은 주소 포함)이 이미 주문한 적이 있는지. p_except 는 지금 결제하는 주문.
create or replace function public.copybox_family_ordered(p_customer uuid, p_phone text, p_address_key text, p_except uuid default null)
returns boolean
language sql
volatile
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.orders o join public.customers c on c.id = o.customer_id
     where o.id is distinct from p_except
       and o.status <> 'canceled'
       and (o.payment_status <> 'unpaid'
            or exists (select 1 from public.order_payments p where p.order_id = o.id and p.status = 'confirming'))
       and (o.customer_id = p_customer
            or c.phone = p_phone
            or (o.pickup = 'delivery' and public.copybox_address_key(o.address) = p_address_key)));
$$;
revoke all on function public.copybox_family_ordered(uuid, text, text, uuid) from public, anon, authenticated;

create or replace function public.copybox_check_first_order()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_phone text;
begin
  if not new.first_order_discount then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtext('copybox_first_order'));
  select phone into v_phone from public.customers where id = new.customer_id and deleted_at is null;
  if v_phone is null
     or not public.copybox_first_order_left()
     or public.copybox_family_ordered(new.customer_id, v_phone,
          case when new.pickup = 'delivery' then public.copybox_address_key(new.address) end)
  then
    raise exception '첫 주문 할인을 받을 수 없는 주문이에요. 이미 주문하신 적이 있거나 할인이 끝났어요. 할인을 뺀 금액을 확인하고 다시 눌러 주세요.';
  end if;
  return new;
end;
$$;
revoke all on function public.copybox_check_first_order() from public, anon, authenticated;

create or replace function public.copybox_first_order_open()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.copybox_first_order_left()
     and not exists (
       select 1 from public.orders o join public.customers c on c.id = o.customer_id
        where c.auth_user_id = auth.uid() and o.status <> 'canceled' and o.payment_status <> 'unpaid');
$$;
revoke all on function public.copybox_first_order_open() from public;
grant execute on function public.copybox_first_order_open() to anon, authenticated;

-- 4) 승인 — 서버가 토스에 승인을 부탁하기 전(begin)과 답을 받은 뒤(finish) -------------------------------
create or replace function public.copybox_payment_begin(p_toss_order_id text, p_payment_key text, p_amount integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_pay   public.order_payments%rowtype;
  v_phone text;
begin
  -- 앱이 만든 결제번호는 '접수번호-시도'입니다.
  select * into v_order from public.orders
   where order_number = regexp_replace(p_toss_order_id, '-[0-9a-z]+$', '') for update;
  if not found then return jsonb_build_object('state', 'refused', 'message', '주문을 찾지 못했어요.'); end if;

  select * into v_pay from public.order_payments where payment_key = p_payment_key;
  if found then
    -- 새로고침 등으로 같은 결제가 다시 온 것
    if v_pay.order_id <> v_order.id then return jsonb_build_object('state', 'refused', 'message', '주문과 결제가 맞지 않아요.'); end if;
    return jsonb_build_object('state', case v_pay.status when 'confirming' then 'go' else v_pay.status end,
                              'id', v_pay.id, 'amount', v_pay.amount, 'toss_order_id', v_pay.toss_order_id, 'message', v_pay.last_error);
  end if;

  if v_order.status = 'canceled' then return jsonb_build_object('state', 'refused', 'message', '취소된 주문이에요.'); end if;
  if v_order.payment_status = 'confirmed' then return jsonb_build_object('state', 'refused', 'message', '이미 결제한 주문이에요.'); end if;
  if v_order.info_purged_at is not null or not exists (select 1 from public.customers where id = v_order.customer_id and deleted_at is null) then
    return jsonb_build_object('state', 'refused', 'message', '보관 기간이 지난 주문이에요. 새로 주문해 주세요.');
  end if;
  if p_amount is distinct from v_order.total_price then
    return jsonb_build_object('state', 'refused', 'message', '결제 금액이 주문 금액과 달라 결제를 받지 않았어요.');
  end if;
  if exists (select 1 from public.order_payments where order_id = v_order.id and status in ('confirming', 'done')) then
    return jsonb_build_object('state', 'refused', 'message', '앞서 하신 결제를 확인하는 중이에요. 잠시 뒤 내 주문에서 확인해 주세요.');
  end if;

  if v_order.first_order_discount then
    perform pg_advisory_xact_lock(hashtext('copybox_first_order'));
    select phone into v_phone from public.customers where id = v_order.customer_id;
    if not public.copybox_first_order_left()
       or public.copybox_family_ordered(v_order.customer_id, v_phone,
            case when v_order.pickup = 'delivery' then public.copybox_address_key(v_order.address) end, v_order.id)
    then
      return jsonb_build_object('state', 'refused', 'message', '첫 주문 할인이 끝났거나 이미 받으셨어요. 할인을 빼고 새로 주문해 주세요.');
    end if;
  end if;

  insert into public.order_payments (order_id, payment_key, toss_order_id, amount, next_try_at)
  values (v_order.id, p_payment_key, p_toss_order_id, p_amount, now() + interval '1 minute')
  returning * into v_pay;
  return jsonb_build_object('state', 'go', 'id', v_pay.id, 'amount', v_pay.amount, 'toss_order_id', v_pay.toss_order_id);
end;
$$;

-- p_ok true: 토스가 결제했다고 답함 / false: 결제되지 않음. 돌려주는 값은 결제 기록의 상태.
create or replace function public.copybox_payment_finish(
  p_id uuid, p_ok boolean, p_total integer default null, p_method text default null,
  p_receipt_url text default null, p_approved_at timestamptz default null, p_error text default null)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order  public.orders%rowtype;
  v_pay    public.order_payments%rowtype;
  v_status text;
begin
  -- 늘 주문 → 결제 순서로 잠급니다 (취소와 엇갈려 멈추지 않게).
  select o.* into v_order from public.orders o join public.order_payments p on p.order_id = o.id where p.id = p_id for update of o;
  if not found then raise exception '결제 기록이 없어요.'; end if;
  select * into v_pay from public.order_payments where id = p_id for update;
  if v_pay.status <> 'confirming' then return v_pay.status; end if;

  if not p_ok then
    update public.order_payments set status = 'failed', last_error = left(p_error, 300) where id = p_id;
    return 'failed';
  end if;

  -- 그 사이 취소됐거나 금액이 다르면 받지 않고 바로 돌려드립니다.
  v_status := case when v_order.status = 'canceled' or p_total is distinct from v_order.total_price then 'canceling' else 'done' end;
  update public.order_payments
     set status = v_status, method = left(p_method, 40), receipt_url = left(p_receipt_url, 500), approved_at = coalesce(p_approved_at, now()),
         last_error = null, attempts = 0, next_try_at = now(),
         cancel_reason = case when v_status = 'canceling' then case when v_order.status = 'canceled' then '취소된 주문' else '결제 금액이 주문과 다름' end end
   where id = p_id;
  if v_status = 'done' then
    update public.orders set payment_status = 'confirmed', payment_confirmed_at = coalesce(p_approved_at, now()) where id = v_order.id;
  end if;
  return v_status;
end;
$$;

-- 5) 취소 ------------------------------------------------------------------------------
-- 취소할 수 있는 때는 44차 copybox_cancel_block() 과 트리거가 정합니다.
-- 손님 본인(비회원 조회로 연 손님 포함) 또는 사장님이 부릅니다. 주문을 먼저 취소로 바꾸고, 결제한 주문이면 환불할 기록을 돌려줍니다.
-- p_reason 값과 [접수] 뒤에 통과하는 값은 44차가 정합니다. 손님은 늘 change_mind(단순 변심).
create or replace function public.copybox_cancel_order(p_order_id uuid, p_reason text default 'change_mind')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order  public.orders%rowtype;
  v_staff  boolean := public.is_copybox_staff();
  v_block  text;
  v_reason text := case when v_staff then coalesce(p_reason, 'change_mind') else 'change_mind' end;
  v_id     uuid;
begin
  select o.* into v_order from public.orders o join public.customers c on c.id = o.customer_id
   where o.id = p_order_id and (v_staff or (public.copybox_can_open_order(o.id) and c.deleted_at is null)) for update of o;
  if not found then raise exception '본인 주문만 취소할 수 있어요.'; end if;

  if v_order.status <> 'canceled' then
    v_block := public.copybox_cancel_block(p_order_id);
    if v_block is not null and v_reason = 'change_mind' then raise exception '%', v_block; end if;
    update public.orders set status = 'canceled', cancel_reason = v_reason where id = p_order_id;
    -- 3060이 더 만들지 않게
    update public.ai_proof_jobs set status = 'canceled', finished_at = now()
     where order_id = p_order_id and status in ('queued', 'claimed');
  end if;

  update public.order_payments
     set status = 'canceling', cancel_reason = case v_reason when 'fault' then '제작 문제로 환불' when 'rejected' then '제작 불가로 환불' else '고객 요청으로 취소' end,
         attempts = 0, next_try_at = now() + interval '1 minute', last_error = null
   where order_id = p_order_id and status = 'done'
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.order_payments where order_id = p_order_id and status = 'canceling' order by created_at desc limit 1;
  end if;
  -- waiting: 승인 답을 기다리던 결제. 결제된 것으로 나오면 finish 가 바로 환불로 돌립니다.
  return jsonb_build_object('payment_id', v_id,
    'waiting', exists (select 1 from public.order_payments where order_id = p_order_id and status = 'confirming'));
end;
$$;
revoke all on function public.copybox_cancel_order(uuid, text) from public, anon;
grant execute on function public.copybox_cancel_order(uuid, text) to authenticated;

create or replace function public.copybox_refund_done(p_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.order_payments set status = 'canceled', canceled_at = now(), last_error = null where id = p_id and status = 'canceling';
$$;

-- 취소한 주문은 되살리거나 접수하거나 시안을 확정하지 못합니다 (환불한 주문을 만들지 않게).
create or replace function public.copybox_keep_canceled()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.status = 'canceled' and (new.status <> 'canceled' or new.accepted_at is distinct from old.accepted_at
     or (new.proof_status = 'confirmed' and old.proof_status <> 'confirmed')) then
    raise exception '취소한 주문은 다시 진행할 수 없어요. 새로 주문해 주세요.';
  end if;
  -- 결제하지 않은 주문은 접수(인쇄 파일 받기)할 수 없습니다.
  if new.accepted_at is not null and old.accepted_at is null and new.payment_status = 'unpaid' then
    raise exception '아직 결제하지 않은 주문이에요.';
  end if;
  return new;
end;
$$;
revoke all on function public.copybox_keep_canceled() from public, anon, authenticated;
drop trigger if exists orders_keep_canceled on public.orders;
create trigger orders_keep_canceled before update of status, proof_status, accepted_at on public.orders
  for each row execute function public.copybox_keep_canceled();

-- 6) 다시 하기 — 1분 예약이 답을 못 받은 결제·환불을 가져갑니다. 실패할수록 뜸하게(최대 6시간) ----------------
create or replace function public.copybox_payment_due(p_limit integer default 10, p_id uuid default null)
returns setof public.order_payments
language sql
security definer
set search_path = public
as $$
  update public.order_payments p
     set attempts = p.attempts + 1,
         next_try_at = now() + least(interval '1 minute' * power(2, least(p.attempts, 9)), interval '6 hours')
   where p.id in (
     select id from public.order_payments
      where status in ('confirming', 'canceling')
        and (id = p_id or (p_id is null and next_try_at <= now()))
      order by next_try_at limit greatest(1, least(p_limit, 50)) for update skip locked)
  returning p.*;
$$;

create or replace function public.copybox_payment_error(p_id uuid, p_error text)
returns void
language sql
security definer
set search_path = public
as $$
  update public.order_payments set last_error = left(p_error, 300) where id = p_id and status in ('confirming', 'canceling');
$$;

revoke all on function public.copybox_payment_begin(text, text, integer) from public, anon, authenticated;
revoke all on function public.copybox_payment_finish(uuid, boolean, integer, text, text, timestamptz, text) from public, anon, authenticated;
revoke all on function public.copybox_refund_done(uuid) from public, anon, authenticated;
revoke all on function public.copybox_payment_due(integer, uuid) from public, anon, authenticated;
revoke all on function public.copybox_payment_error(uuid, text) from public, anon, authenticated;
grant execute on function public.copybox_payment_begin(text, text, integer) to service_role;
grant execute on function public.copybox_payment_finish(uuid, boolean, integer, text, text, timestamptz, text) to service_role;
grant execute on function public.copybox_refund_done(uuid) to service_role;
grant execute on function public.copybox_payment_due(integer, uuid) to service_role;
grant execute on function public.copybox_payment_error(uuid, text) to service_role;

-- 7) 주문 사본(13차)에 결제 기록도 넣기 ---------------------------------------------------------
create or replace function public.copybox_mirror_payment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  begin
    insert into public.order_mirror_queue (order_id, queued_at) values (new.order_id, clock_timestamp())
    on conflict (order_id) do update set queued_at = excluded.queued_at;
  exception when others then
    raise warning '주문 사본 목록에 적지 못함: %', sqlstate;
  end;
  return null;
end;
$$;
revoke all on function public.copybox_mirror_payment() from public, anon, authenticated;
drop trigger if exists order_payments_mirror_enqueue on public.order_payments;
create trigger order_payments_mirror_enqueue after insert or update on public.order_payments
  for each row execute function public.copybox_mirror_payment();

create or replace function public.copybox_mirror_payload(p_order_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'order', to_jsonb(o),
    'customer', to_jsonb(c),
    'files', coalesce((select jsonb_agg(to_jsonb(f) order by f.created_at, f.id) from public.order_files f where f.order_id = o.id), '[]'::jsonb),
    'history', coalesce((select jsonb_agg(to_jsonb(h) order by h.created_at, h.id) from public.order_status_history h where h.order_id = o.id), '[]'::jsonb),
    'payments', coalesce((select jsonb_agg(to_jsonb(p) order by p.created_at, p.id) from public.order_payments p where p.order_id = o.id), '[]'::jsonb)
  )
  from public.orders o join public.customers c on c.id = o.customer_id
  where o.id = p_order_id;
$$;
revoke all on function public.copybox_mirror_payload(uuid) from public, anon, authenticated;

do $$
declare
  v_upsert  text := pg_get_functiondef('public.copybox_mirror_upsert(text, jsonb)'::regprocedure);
  v_restore text := pg_get_functiondef('public.copybox_mirror_restore(jsonb)'::regprocedure);
  v_list    text := '''order_status_history'') then';
  v_off     text := 'alter table public.order_status_history disable trigger user;';
  v_on      text := 'alter table public.order_status_history enable trigger user;';
begin
  if position('order_payments' in v_restore) > 0 then return; end if;
  if position(v_list in v_upsert) = 0 or position(v_off in v_restore) = 0 or position(v_on in v_restore) = 0 then
    raise exception '되살리기 함수에서 고칠 곳을 찾지 못했어요.';
  end if;
  execute replace(v_upsert, v_list, '''order_status_history'', ''order_payments'') then');
  v_restore := replace(v_restore, v_off, v_off || E'\n  alter table public.order_payments disable trigger user;');
  v_restore := replace(v_restore, v_on,
    E'for v_row in select value from jsonb_array_elements(coalesce(p_payload -> ''payments'', ''[]''::jsonb)) loop\n'
    || E'    perform public.copybox_mirror_upsert(''order_payments'', v_row);\n  end loop;\n'
    || E'  alter table public.order_payments enable trigger user;\n  ' || v_on);
  execute v_restore;
end;
$$;
