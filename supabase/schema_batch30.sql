-- 카피박스 30차 DB 마이그레이션 — 비회원 주문 조회 (Supabase 운영 모드용)
--
--   영민님 지시(2026-12-25): 로그인하지 않은 손님도 다른 기기에서 자기 주문을 볼 수 있게.
--   ① 주문번호 + 연락처가 모두 맞거나, 메일로 보낸 주문 링크(짐작할 수 없는 열쇠)로 들어오면
--      그 브라우저에 그 주문 하나만 하루 동안 열어 줍니다. 손님의 다른 주문은 열리지 않습니다.
--   ② 여러 번 틀리면 15분 잠급니다. 맞는 번호인지, 잠긴 까닭이 무엇인지는 알려 주지 않습니다.
--   ③ 주문번호를 잊으면 주문 때 적은 메일로만 다시 보냅니다. 주문이 있는지 없는지는 화면에 드러내지 않습니다.
--   올린 파일 원본은 주문한 브라우저에서만 받을 수 있습니다(order_files 는 열어 주지 않음).
--
-- 적용 순서: 앞 번호 파일을 모두 실행한 다음 이 파일. 여러 번 실행해도 안전합니다.
-- 4차·8차·15차·18차·24차를 다시 실행했다면 이 파일도 다시 실행하세요.

-- 1) 표 -----------------------------------------------------------------------------------
create table if not exists public.order_guest_access (
  order_id     uuid not null references public.orders (id) on delete cascade,
  auth_user_id uuid not null references auth.users (id) on delete cascade,
  expires_at   timestamptz not null,
  primary key (order_id, auth_user_id)
);
comment on table public.order_guest_access is '비회원 조회로 연 주문 — 이 브라우저 계정에 이 주문 하나만, expires_at 까지';
create index if not exists order_guest_access_user_idx on public.order_guest_access (auth_user_id);
alter table public.order_guest_access enable row level security;
revoke all on public.order_guest_access from anon, authenticated;
grant select on public.order_guest_access to authenticated;
drop policy if exists "guest access select own" on public.order_guest_access;
create policy "guest access select own"
  on public.order_guest_access for select
  to authenticated
  using (auth_user_id = auth.uid());

create table if not exists public.order_links (
  order_id   uuid primary key references public.orders (id) on delete cascade,
  -- 무작위 22자(120비트쯤). 문자에 넣을 수 있게 짧고, 끝 기호가 링크에서 잘리지 않게 글자와 숫자만 씁니다.
  key        text not null unique default translate(rtrim(encode(decode(replace(gen_random_uuid()::text, '-', ''), 'hex'), 'base64'), '='), '+/', 'xy'),
  created_at timestamptz not null default now()
);
comment on table public.order_links is '메일·알림에 넣는 주문 링크의 열쇠 — 손님 화면에서는 읽을 수 없음';
alter table public.order_links enable row level security;
revoke all on public.order_links from anon, authenticated;

create table if not exists public.order_lookup_fails (
  id           bigint generated always as identity primary key,
  order_number text not null,
  phone_hash   text not null,
  auth_user_id uuid not null,
  created_at   timestamptz not null default now()
);
comment on table public.order_lookup_fails is '비회원 조회에서 틀린 기록 — 잠그는 데만 쓰고 하루 뒤 지움. 연락처는 그대로 남기지 않음';
create index if not exists order_lookup_fails_at_idx on public.order_lookup_fails (created_at);
alter table public.order_lookup_fails enable row level security;
revoke all on public.order_lookup_fails from anon, authenticated;

create index if not exists customers_email_idx on public.customers (lower(email)) where deleted_at is null;

-- 2) 주문 열기 ------------------------------------------------------------------------------
create or replace function public.copybox_grant_order(p_order_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.order_guest_access where expires_at <= now();
  insert into public.order_guest_access (order_id, auth_user_id, expires_at)
  values (p_order_id, auth.uid(), now() + interval '1 day')
  on conflict (order_id, auth_user_id) do update set expires_at = excluded.expires_at;
$$;
revoke all on function public.copybox_grant_order(uuid) from public, anon, authenticated;

-- 주문번호 + 연락처. 틀린 기록이 남아야 하므로 오류를 내지 않고 결과를 돌려줍니다.
--   {"order_id": …} 열림 / {"error": "mismatch"} 틀림 / {"error": "locked"} 잠김
create or replace function public.copybox_lookup_order(p_order_number text, p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user  uuid := auth.uid();
  v_no    text := left(trim(coalesce(p_order_number, '')), 40);
  v_phone text := left(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g'), 20);
  v_hash  text;
  v_id    uuid;
begin
  if v_user is null then raise exception '로그인 세션이 없습니다.'; end if;
  v_hash := encode(sha256(convert_to(v_phone, 'UTF8')), 'hex');
  -- 동시에 여러 번 보내 횟수를 넘기지 못하게 한 줄로 세웁니다.
  perform pg_advisory_xact_lock(hashtext('copybox_lookup_order'));
  delete from public.order_lookup_fails where created_at < now() - interval '1 day';
  if (select count(*) filter (where order_number = v_no) >= 5
          or count(*) filter (where phone_hash = v_hash) >= 5
          or count(*) filter (where auth_user_id = v_user) >= 5
        from public.order_lookup_fails where created_at > now() - interval '15 minutes') then
    return jsonb_build_object('error', 'locked');
  end if;

  select o.id into v_id
    from public.orders o
    join public.customers c on c.id = o.customer_id
   where o.order_number = v_no and c.phone = v_phone and v_phone <> ''
     and c.deleted_at is null and o.info_purged_at is null;
  if v_id is null then
    insert into public.order_lookup_fails (order_number, phone_hash, auth_user_id) values (v_no, v_hash, v_user);
    return jsonb_build_object('error', 'mismatch');
  end if;
  perform public.copybox_grant_order(v_id);
  return jsonb_build_object('order_id', v_id);
end;
$$;
revoke all on function public.copybox_lookup_order(text, text) from public, anon;
grant execute on function public.copybox_lookup_order(text, text) to authenticated;

-- 메일·문자 링크 (#/o?k=열쇠). 열쇠를 짐작할 수 없어 따로 잠그지 않습니다.
create or replace function public.copybox_open_order_link(p_key text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then raise exception '로그인 세션이 없습니다.'; end if;
  select o.id into v_id
    from public.orders o
    join public.customers c on c.id = o.customer_id
    join public.order_links l on l.order_id = o.id
   where l.key = p_key
     and c.deleted_at is null and o.info_purged_at is null;
  if v_id is null then return jsonb_build_object('error', 'mismatch'); end if;
  perform public.copybox_grant_order(v_id);
  return jsonb_build_object('order_id', v_id);
end;
$$;
revoke all on function public.copybox_open_order_link(text) from public, anon;
grant execute on function public.copybox_open_order_link(text) to authenticated;

-- [조회 닫기]
create or replace function public.copybox_close_guest_orders()
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.order_guest_access where auth_user_id = auth.uid();
$$;
revoke all on function public.copybox_close_guest_orders() from public, anon;
grant execute on function public.copybox_close_guest_orders() to authenticated;

-- 3) 링크 열쇠 — 메일 Worker(service_role)와 사장님만 ------------------------------------------
create or replace function public.copybox_order_key(p_order_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_key text;
begin
  insert into public.order_links (order_id) values (p_order_id) on conflict do nothing;
  select key into v_key from public.order_links where order_id = p_order_id;
  return v_key;
end;
$$;
revoke all on function public.copybox_order_key(uuid) from public, anon, authenticated;
grant execute on function public.copybox_order_key(uuid) to service_role;

create or replace function public.copybox_staff_order_key(p_order_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_copybox_staff() then raise exception '사장님 계정만 할 수 있어요.'; end if;
  return public.copybox_order_key(p_order_id);
end;
$$;
revoke all on function public.copybox_staff_order_key(uuid) from public, anon;
grant execute on function public.copybox_staff_order_key(uuid) to authenticated;

-- 4) 연 주문에서 볼 수 있는 것 -------------------------------------------------------------------
drop policy if exists "orders select guest" on public.orders;
create policy "orders select guest"
  on public.orders for select
  to authenticated
  using (id in (select g.order_id from public.order_guest_access g where g.auth_user_id = auth.uid() and g.expires_at > now()));

drop policy if exists "pickup photos select guest" on public.pickup_photos;
create policy "pickup photos select guest"
  on public.pickup_photos for select
  to authenticated
  using (order_id in (select g.order_id from public.order_guest_access g where g.auth_user_id = auth.uid() and g.expires_at > now()));

drop policy if exists "messages select guest" on public.order_messages;
create policy "messages select guest"
  on public.order_messages for select
  to authenticated
  using (order_id in (select g.order_id from public.order_guest_access g where g.auth_user_id = auth.uid() and g.expires_at > now()));

drop policy if exists "messages insert guest" on public.order_messages;
create policy "messages insert guest"
  on public.order_messages for insert
  to authenticated
  with check (
    author = 'customer'
    and order_id in (select g.order_id from public.order_guest_access g where g.auth_user_id = auth.uid() and g.expires_at > now())
    and exists (select 1 from public.orders o where o.id = order_messages.order_id and o.customer_id = order_messages.customer_id)
  );

-- 사장님이 보내기 전 시안은 주문한 손님과 똑같이 안 보입니다.
drop policy if exists "card proof logs select guest" on public.card_proof_logs;
create policy "card proof logs select guest"
  on public.card_proof_logs for select
  to authenticated
  using (
    order_id in (select g.order_id from public.order_guest_access g where g.auth_user_id = auth.uid() and g.expires_at > now())
    and (kind <> 'proof' or public.copybox_proof_version_sent(order_id, version))
  );

-- 5) 연 주문에서 할 수 있는 것 — 시안 고르기·다시 받기·수정 요청, [받았어요] ----------------------------
create or replace function public.copybox_can_open_order(p_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
      select 1 from public.orders o join public.customers c on c.id = o.customer_id
       where o.id = p_order_id and c.auth_user_id = auth.uid())
    or exists (
      select 1 from public.order_guest_access g
       where g.order_id = p_order_id and g.auth_user_id = auth.uid() and g.expires_at > now());
$$;
revoke all on function public.copybox_can_open_order(uuid) from public, anon;
grant execute on function public.copybox_can_open_order(uuid) to authenticated;

-- 이미 있는 함수들의 본인 확인 한 줄만 바꿉니다. 함수 내용을 여기에 또 적으면 앞 파일의 수정을 되돌릴 수 있어서입니다.
do $$
declare
  v_name text;
  v_oid  oid;
  v_def  text;
begin
  foreach v_name in array array['copybox_confirm_pickup', 'copybox_request_card_revision', 'copybox_request_ai_round', 'copybox_confirm_card_proof'] loop
    select p.oid into strict v_oid from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = v_name;
    v_def := pg_get_functiondef(v_oid);
    if position('copybox_can_open_order' in v_def) > 0 then continue; end if;
    if position('v_owner is distinct from auth.uid()' in v_def) = 0 then
      raise exception '% 의 본인 확인 줄을 찾지 못했어요.', v_name;
    end if;
    execute replace(v_def, 'v_owner is distinct from auth.uid()', 'not public.copybox_can_open_order(p_order_id)');
  end loop;
end;
$$;

-- 6) 손님 정보를 지우면(탈퇴·보관 기간 끝) 링크와 열어 둔 조회도 없앱니다 ---------------------------------
create or replace function public.copybox_drop_order_links()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ids uuid[];
begin
  if tg_table_name = 'orders' then
    v_ids := array[new.id];
  else
    select coalesce(array_agg(id), '{}') into v_ids from public.orders where customer_id = new.id;
  end if;
  delete from public.order_links where order_id = any (v_ids);
  delete from public.order_guest_access where order_id = any (v_ids);
  return null;
end;
$$;
drop trigger if exists orders_drop_links on public.orders;
create trigger orders_drop_links after update of info_purged_at on public.orders
  for each row when (new.info_purged_at is not null) execute function public.copybox_drop_order_links();
drop trigger if exists customers_drop_links on public.customers;
create trigger customers_drop_links after update of deleted_at on public.customers
  for each row when (new.deleted_at is not null) execute function public.copybox_drop_order_links();

-- 7) 주문번호 다시 받기 --------------------------------------------------------------------------
alter table public.mail_outbox drop constraint if exists mail_outbox_kind_check;
alter table public.mail_outbox add constraint mail_outbox_kind_check
  check (kind in ('order_owner', 'order_customer', 'question_owner', 'reply_customer', 'find_orders'));

-- 늘 아무것도 돌려주지 않습니다. 같은 메일 주소로는 10분에 한 통, 하루 세 통까지만 보냅니다.
create or replace function public.copybox_request_order_numbers(p_email text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_id    uuid;
  v_count integer;
  v_last  timestamptz;
begin
  if v_email = '' or length(v_email) > 254 then return; end if;
  perform pg_advisory_xact_lock(hashtext('copybox_find_orders'), hashtext(v_email));
  select o.id into v_id
    from public.orders o join public.customers c on c.id = o.customer_id
   where lower(c.email) = v_email and c.deleted_at is null and o.info_purged_at is null
   order by o.created_at desc limit 1;
  select count(*), max(m.created_at) into v_count, v_last
    from public.mail_outbox m
    join public.orders o on o.id = m.order_id
    join public.customers c on c.id = o.customer_id
   where m.kind = 'find_orders' and lower(c.email) = v_email and m.created_at > now() - interval '1 day';
  if v_id is null or v_count >= 3 or v_last > now() - interval '10 minutes' then return; end if;
  insert into public.mail_outbox (order_id, kind) values (v_id, 'find_orders') on conflict do nothing;
exception when others then
  raise warning '주문번호 메일을 목록에 적지 못함: %', sqlerrm; -- 오류가 나면 주문이 있다는 것이 드러납니다.
end;
$$;
revoke all on function public.copybox_request_order_numbers(text) from public;
grant execute on function public.copybox_request_order_numbers(text) to anon, authenticated;

-- 18차 함수에 손님 메일용 링크 열쇠(order_key)와 주문번호 목록(found)만 더했습니다.
create or replace function public.copybox_mail_take(p_limit integer default 20)
returns table (id uuid, kind text, order_row jsonb, customer_name text, customer_email text)
language plpgsql
security definer
set search_path = public
as $$
begin
  -- 하루 넘게 못 보낸 것은 버립니다. 메일을 꺼 두었다가 켤 때 옛 알림이 쏟아지지 않습니다.
  update public.mail_outbox m set finished_at = now(), result = 'expired'
   where m.finished_at is null and m.created_at < now() - interval '1 day';
  update public.mail_outbox m set finished_at = now(), result = 'failed'
   where m.finished_at is null and m.attempts >= 5 and m.send_after <= now();
  -- 메일이 나가기 전에 답했거나 [확인함]을 누른 문의는 알릴 필요가 없습니다.
  update public.mail_outbox m set finished_at = now(), result = 'answered'
   where m.finished_at is null and m.kind = 'question_owner' and m.send_after <= now()
     and not public.copybox_needs_reply(m.order_id);

  return query
  with due as (
    select m.id from public.mail_outbox m
     where m.finished_at is null and m.send_after <= now()
     order by m.send_after
     limit greatest(1, least(p_limit, 50))
     for update skip locked
  ), taken as (
    update public.mail_outbox m
       set attempts = m.attempts + 1, send_after = now() + interval '5 minutes' * (m.attempts + 1)
      from due where m.id = due.id
    returning m.id, m.kind, m.order_id
  )
  select t.id, t.kind,
         (to_jsonb(o) - array['address', 'customer_request', 'card_text', 'card_info'])
           || case when t.kind in ('order_customer', 'reply_customer')
                   then jsonb_build_object('order_key', public.copybox_order_key(o.id)) else '{}'::jsonb end
           || case when t.kind = 'find_orders' then jsonb_build_object('found', (
                select coalesce(jsonb_agg(jsonb_build_object(
                         'order_number', r.order_number, 'created_at', r.created_at, 'order_key', public.copybox_order_key(r.id))
                         order by r.created_at desc), '[]'::jsonb)
                  from (select x.id, x.order_number, x.created_at
                          from public.orders x join public.customers k on k.id = x.customer_id
                         where lower(k.email) = lower(c.email) and k.deleted_at is null and x.info_purged_at is null
                         order by x.created_at desc limit 10) r)) else '{}'::jsonb end,
         c.name, c.email
    from taken t
    join public.orders o on o.id = t.order_id
    join public.customers c on c.id = o.customer_id;
end;
$$;
revoke all on function public.copybox_mail_take(integer) from public, anon, authenticated;
grant execute on function public.copybox_mail_take(integer) to service_role;
