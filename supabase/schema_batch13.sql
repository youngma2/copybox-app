-- 카피박스 13차 DB 마이그레이션 — 주문·결제 사본 (Supabase 운영 모드용)
--
--   영민님 지시(2026-12-23): 주문·결제가 들어오면 DB를 따로 하나 더 보관(미러링).
--   주문이 생기거나 바뀌면 '보낼 목록'에 적고, 파일 Worker가 1분마다 가져가 Cloudflare D1에 사본을 남깁니다.
--   Cloudflare가 멈춰도 주문은 그대로 접수되고, 목록에 남아 있다가 다시 보냅니다.
--   DB를 하루 전 백업으로 되살린 뒤에는 사본에서 빠진 주문을 찾아 넣습니다(관리자 [백업] 탭).
--
--   결제 정보는 orders 의 payment_* 칸이 같이 갑니다. 나중에 결제 표를 따로 만들면 copybox_mirror_payload 에 더해야 합니다.
--
-- 적용 순서: 앞 번호 파일을 모두 실행한 다음 이 파일. 여러 번 실행해도 안전합니다.

-- 1) 보낼 목록 — 주문마다 한 줄. 보내는 사이 또 바뀌면 시각이 달라져 한 번 더 보냅니다. ---------------
create table if not exists public.order_mirror_queue (
  order_id   uuid primary key references public.orders (id) on delete cascade,
  queued_at  timestamptz not null
);
create index if not exists order_mirror_queue_queued_idx on public.order_mirror_queue (queued_at);
comment on table public.order_mirror_queue is 'Cloudflare 사본으로 아직 안 보낸 주문. 손님 정보 없음, 사장님은 밀렸는지만 읽기';

alter table public.order_mirror_queue enable row level security;
drop policy if exists "mirror queue staff select" on public.order_mirror_queue;
create policy "mirror queue staff select" on public.order_mirror_queue
  for select to authenticated using (public.is_copybox_staff());
revoke all on public.order_mirror_queue from anon, authenticated;
grant select on public.order_mirror_queue to authenticated;

-- 2) 주문·파일·손님이 바뀌면 목록에 적기. 여기서 무슨 오류가 나도 주문은 막지 않습니다. ----------------
create or replace function public.copybox_mirror_enqueue()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  begin
    if tg_table_name = 'orders' then
      insert into public.order_mirror_queue (order_id, queued_at) values (new.id, clock_timestamp())
      on conflict (order_id) do update set queued_at = excluded.queued_at;
    elsif tg_table_name = 'order_files' then
      insert into public.order_mirror_queue (order_id, queued_at)
      values (case when tg_op = 'DELETE' then old.order_id else new.order_id end, clock_timestamp())
      on conflict (order_id) do update set queued_at = excluded.queued_at;
    else
      insert into public.order_mirror_queue (order_id, queued_at)
      select id, clock_timestamp() from public.orders
       where customer_id = new.id and (new.deleted_at is not null or updated_at > now() - interval '7 days')
      on conflict (order_id) do update set queued_at = excluded.queued_at;
    end if;
  exception when others then
    raise warning '주문 사본 목록에 적지 못함: %', sqlstate;
  end;
  return null;
end;
$$;
revoke all on function public.copybox_mirror_enqueue() from public, anon, authenticated;

drop trigger if exists orders_mirror_enqueue on public.orders;
create trigger orders_mirror_enqueue after insert or update on public.orders
  for each row execute function public.copybox_mirror_enqueue();
drop trigger if exists order_files_mirror_enqueue on public.order_files;
create trigger order_files_mirror_enqueue after insert or update or delete on public.order_files
  for each row execute function public.copybox_mirror_enqueue();
drop trigger if exists customers_mirror_enqueue on public.customers;
create trigger customers_mirror_enqueue after update of name, phone, email, deleted_at on public.customers
  for each row execute function public.copybox_mirror_enqueue();

-- 3) Worker(service_role)가 부르는 함수 ------------------------------------------------------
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
    'history', coalesce((select jsonb_agg(to_jsonb(h) order by h.created_at, h.id) from public.order_status_history h where h.order_id = o.id), '[]'::jsonb)
  )
  from public.orders o join public.customers c on c.id = o.customer_id
  where o.id = p_order_id;
$$;

create or replace function public.copybox_mirror_take(p_limit integer default 20)
returns table (order_id uuid, changed_at text, payload jsonb)
language sql
stable
security definer
set search_path = public
as $$
  select q.order_id,
         to_char(q.queued_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
         public.copybox_mirror_payload(q.order_id)
    from (select * from public.order_mirror_queue order by queued_at limit greatest(1, least(p_limit, 50))) q
   order by q.queued_at;
$$;

-- 저장을 확인한 것만 목록에서 뺍니다. 그 사이 또 바뀐 주문은 시각이 달라 남습니다.
create or replace function public.copybox_mirror_ack(p_items jsonb)
returns integer
language sql
security definer
set search_path = public
as $$
  with gone as (
    delete from public.order_mirror_queue q
     using jsonb_to_recordset(p_items) as i(order_id uuid, changed_at timestamptz)
     where q.order_id = i.order_id and q.queued_at = i.changed_at
    returning 1)
  select count(*)::integer from gone;
$$;

-- 하루 한 번 — 혹시 목록에 못 적힌 것이 있어도 빠지지 않게 최근 이틀 주문을 다시 보냅니다.
create or replace function public.copybox_mirror_requeue_recent()
returns integer
language sql
security definer
set search_path = public
as $$
  with added as (
    insert into public.order_mirror_queue (order_id, queued_at)
    select id, clock_timestamp() from public.orders where updated_at > now() - interval '2 days'
    on conflict (order_id) do nothing
    returning 1)
  select count(*)::integer from added;
$$;

-- 사본과 견주어 DB에 없거나 옛 내용인 주문만 돌려줍니다.
create or replace function public.copybox_mirror_compare(p_items jsonb)
returns table (order_id uuid, reason text)
language sql
stable
security definer
set search_path = public
as $$
  select i.order_id, case when o.id is null then 'missing' else 'older' end
    from jsonb_to_recordset(p_items) as i(order_id uuid, updated_at timestamptz, files integer)
    left join public.orders o on o.id = i.order_id
   where o.id is null
      or o.updated_at < i.updated_at
      or (o.updated_at = i.updated_at and (select count(*) from public.order_files f where f.order_id = o.id) < i.files);
$$;

-- 4) 되살리기 ------------------------------------------------------------------------------
create or replace function public.copybox_mirror_upsert(p_table text, p_row jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cols text;
  v_sets text;
begin
  if p_table not in ('customers', 'orders', 'order_files', 'order_status_history') then
    raise exception '되살릴 수 없는 표입니다.';
  end if;
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position),
         string_agg(format('%1$I = excluded.%1$I', column_name), ', ' order by ordinal_position)
    into v_cols, v_sets
    from information_schema.columns
   where table_schema = 'public' and table_name = p_table and is_generated = 'NEVER' and p_row ? column_name;
  execute format('insert into public.%1$I (%2$s) select %2$s from jsonb_populate_record(null::public.%1$I, $1) on conflict (id) do update set %3$s',
                 p_table, v_cols, v_sets) using p_row;
end;
$$;

-- 새 주문 검사(금액 다시 계산·결제 상태 초기화)는 '새 주문'용이라 되살릴 때만 잠깐 끕니다. 표 사이 연결 검사는 그대로입니다.
create or replace function public.copybox_mirror_restore(p_payload jsonb)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order    jsonb := p_payload -> 'order';
  v_customer jsonb := p_payload -> 'customer';
  v_now      public.customers%rowtype;
  v_row      jsonb;
begin
  if v_order is null or v_customer is null or v_order ->> 'customer_id' is distinct from v_customer ->> 'id' then
    raise exception '사본 모양이 맞지 않습니다.';
  end if;
  if not exists (
    select 1 from public.copybox_mirror_compare(jsonb_build_array(jsonb_build_object(
      'order_id', v_order ->> 'id', 'updated_at', v_order ->> 'updated_at', 'files', jsonb_array_length(p_payload -> 'files'))))
  ) then
    return false; -- DB가 이미 같거나 더 새것
  end if;

  select * into v_now from public.customers where id = (v_customer ->> 'id')::uuid;
  if v_now.deleted_at is not null or v_customer ->> 'deleted_at' is not null then
    raise exception '탈퇴한 손님의 주문은 되살리지 않습니다.';
  end if;

  alter table public.customers disable trigger user;
  alter table public.orders disable trigger user;
  alter table public.order_files disable trigger user;
  alter table public.order_status_history disable trigger user;

  if v_now.id is null or v_now.updated_at < (v_customer ->> 'updated_at')::timestamptz then
    -- 백업 뒤에 만든 로그인 계정은 되살린 DB에 없습니다. 주문은 살리고 계정 연결만 비웁니다.
    if v_now.id is not null then
      v_customer := jsonb_set(v_customer, '{auth_user_id}', coalesce(to_jsonb(v_now.auth_user_id), 'null'::jsonb));
    elsif not exists (select 1 from auth.users where id = (v_customer ->> 'auth_user_id')::uuid)
       or exists (select 1 from public.customers where auth_user_id = (v_customer ->> 'auth_user_id')::uuid) then
      v_customer := jsonb_set(v_customer, '{auth_user_id}', 'null'::jsonb);
    end if;
    perform public.copybox_mirror_upsert('customers', v_customer);
  end if;

  if not exists (select 1 from public.orders where id = (v_order ->> 'reorder_of')::uuid) then
    v_order := jsonb_set(v_order, '{reorder_of}', 'null'::jsonb);
  end if;
  perform public.copybox_mirror_upsert('orders', v_order);

  for v_row in select value from jsonb_array_elements(p_payload -> 'files') loop
    perform public.copybox_mirror_upsert('order_files', v_row);
  end loop;
  for v_row in select value from jsonb_array_elements(p_payload -> 'history') loop
    if not exists (select 1 from auth.users where id = (v_row ->> 'changed_by')::uuid) then
      v_row := jsonb_set(v_row, '{changed_by}', 'null'::jsonb);
    end if;
    perform public.copybox_mirror_upsert('order_status_history', v_row);
  end loop;

  alter table public.order_status_history enable trigger user;
  alter table public.order_files enable trigger user;
  alter table public.orders enable trigger user;
  alter table public.customers enable trigger user;
  return true;
end;
$$;

revoke all on function public.copybox_mirror_payload(uuid) from public, anon, authenticated;
revoke all on function public.copybox_mirror_take(integer) from public, anon, authenticated;
revoke all on function public.copybox_mirror_ack(jsonb) from public, anon, authenticated;
revoke all on function public.copybox_mirror_requeue_recent() from public, anon, authenticated;
revoke all on function public.copybox_mirror_compare(jsonb) from public, anon, authenticated;
revoke all on function public.copybox_mirror_upsert(text, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.copybox_mirror_restore(jsonb) from public, anon, authenticated;
grant execute on function public.copybox_mirror_take(integer) to service_role;
grant execute on function public.copybox_mirror_ack(jsonb) to service_role;
grant execute on function public.copybox_mirror_requeue_recent() to service_role;
grant execute on function public.copybox_mirror_compare(jsonb) to service_role;
grant execute on function public.copybox_mirror_restore(jsonb) to service_role;
