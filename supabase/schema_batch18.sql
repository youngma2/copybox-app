-- 카피박스 18차 DB 마이그레이션 — 주문별 1:1 문의 알림 · 주문 메일 (Supabase 운영 모드용)
--
--   영민님 지시(2026-12-23): 전화 응대 없이 주문마다 글로 문의를 받고, 새 글은 메일로 알리기.
--   ① 문의 글은 이미 있는 order_messages 에 그대로 쌓고, 사장님이 [확인함]을 누른 시각만 더합니다.
--   ② 보낼 메일은 mail_outbox 에 적어 두고 파일 Worker 가 1분마다 보냅니다.
--      손님이 창을 닫아도 가고, 메일이 막혀도 주문과 글은 그대로 저장됩니다.
--   mail_outbox 에는 주문 id·종류·시각만 둡니다. 손님 이름·메일 주소·문의 내용은 담지 않습니다.
--
-- 적용 순서: 앞 번호 파일을 모두 실행한 다음 이 파일. 여러 번 실행해도 안전합니다.

-- 1) [답변 대기] -----------------------------------------------------------------------------
alter table public.order_messages add column if not exists checked_at timestamptz;
comment on column public.order_messages.checked_at is '손님 글: 사장님이 답글 없이 [확인함]을 누른 시각';

-- 시각은 DB가 정합니다. 손님이 글을 넣으면서 '확인함'이나 옛 시각으로 꾸밀 수 없습니다.
create or replace function public.copybox_message_defaults()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.created_at := clock_timestamp();
  new.checked_at := null;
  return new;
end;
$$;
drop trigger if exists order_messages_defaults on public.order_messages;
create trigger order_messages_defaults before insert on public.order_messages
  for each row execute function public.copybox_message_defaults();

-- 앱의 needsReply(src/lib/order.ts)와 같은 기준: 확인하지 않은 손님 글 뒤에 사장님 답글이 없음
create or replace function public.copybox_needs_reply(p_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.order_messages q
     where q.order_id = p_order_id and q.author = 'customer' and q.checked_at is null
       and not exists (
         select 1 from public.order_messages a
          where a.order_id = q.order_id and a.author = 'admin' and a.created_at >= q.created_at)
  );
$$;
revoke all on function public.copybox_needs_reply(uuid) from public, anon, authenticated;

-- 사장님 [확인함] — 화면에서 본 마지막 글까지만. 그 사이 새로 온 글은 [답변 대기]로 남습니다.
create or replace function public.copybox_check_question(p_order_id uuid, p_until timestamptz)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_copybox_staff() then raise exception '사장님 계정만 할 수 있어요.'; end if;
  update public.order_messages set checked_at = now()
   where order_id = p_order_id and author = 'customer' and checked_at is null and created_at <= p_until;
end;
$$;
revoke all on function public.copybox_check_question(uuid, timestamptz) from public, anon;
grant execute on function public.copybox_check_question(uuid, timestamptz) to authenticated;

-- 2) 보낼 메일 목록 ---------------------------------------------------------------------------
create table if not exists public.mail_outbox (
  id          uuid primary key default gen_random_uuid(),
  order_id    uuid not null references public.orders (id) on delete cascade,
  kind        text not null check (kind in ('order_owner', 'order_customer', 'question_owner', 'reply_customer')),
  created_at  timestamptz not null default now(),
  send_after  timestamptz not null default now(),
  attempts    integer not null default 0,
  finished_at timestamptz,
  result      text
);
comment on table public.mail_outbox is '보낼 메일 목록 — 주문·문의가 생기면 DB가 적고 파일 Worker(service_role)가 보냄. 손님 정보는 담지 않음';
-- 같은 주문·같은 종류는 기다리는 메일이 하나뿐이라, 연달아 쓴 글이 한 통으로 묶입니다.
create unique index if not exists mail_outbox_waiting_idx on public.mail_outbox (order_id, kind) where finished_at is null;
create index if not exists mail_outbox_order_idx on public.mail_outbox (order_id, kind, finished_at desc);

alter table public.mail_outbox enable row level security;
revoke all on public.mail_outbox from anon, authenticated;

-- 결제가 확인되면(confirmed) 사장님·손님 메일을 한 통씩. 결제창을 닫고 떠난 주문에는 '접수됐어요'를 보내지 않습니다.
-- 온라인 결제 승인을 붙일 때 승인된 주문의 payment_status 를 confirmed 로 바꾸면 그때 바로 나갑니다.
create or replace function public.copybox_mail_on_order()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.payment_status <> 'confirmed' or new.status = 'canceled' then return null; end if;
  if tg_op = 'UPDATE' and old.payment_status = 'confirmed' then return null; end if;
  if exists (select 1 from public.mail_outbox where order_id = new.id and kind = 'order_owner') then return null; end if;
  insert into public.mail_outbox (order_id, kind) values (new.id, 'order_owner'), (new.id, 'order_customer')
  on conflict do nothing;
  return null;
exception when others then
  raise warning '주문 메일을 목록에 적지 못함: %', sqlerrm; -- 메일 때문에 주문이 막히면 안 됩니다.
  return null;
end;
$$;
drop trigger if exists orders_mail_enqueue on public.orders;
create trigger orders_mail_enqueue after insert or update of payment_status on public.orders
  for each row execute function public.copybox_mail_on_order();

-- 글을 이어 쓰는 동안(2분) 기다렸다 보내고, 같은 주문은 10분에 한 통까지만 보냅니다.
create or replace function public.copybox_mail_on_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind text := case new.author when 'customer' then 'question_owner' else 'reply_customer' end;
  v_last timestamptz;
begin
  select max(finished_at) into v_last from public.mail_outbox
   where order_id = new.order_id and kind = v_kind and result = 'sent';
  insert into public.mail_outbox (order_id, kind, send_after)
  values (new.order_id, v_kind, greatest(now() + interval '2 minutes', v_last + interval '10 minutes'))
  on conflict (order_id, kind) where finished_at is null do update set created_at = now();
  return null;
exception when others then
  raise warning '문의 메일을 목록에 적지 못함: %', sqlerrm; -- 메일 때문에 글이 막히면 안 됩니다.
  return null;
end;
$$;
drop trigger if exists order_messages_mail_enqueue on public.order_messages;
create trigger order_messages_mail_enqueue after insert on public.order_messages
  for each row execute function public.copybox_mail_on_message();

-- 3) Worker(service_role)가 부르는 함수 ---------------------------------------------------------
-- 보낼 차례인 메일을 가져갑니다. 가져가는 순간 다음 시도 시각을 미뤄, 겹쳐 돌아도 두 번 보내지 않습니다.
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
         to_jsonb(o) - array['address', 'customer_request', 'card_text', 'card_info'],
         c.name, c.email
    from taken t
    join public.orders o on o.id = t.order_id
    join public.customers c on c.id = o.customer_id;
end;
$$;

-- p_result: sent 보냄 / no_email 받을 주소 없음 / retry 실패(다음에 다시, 5번까지)
create or replace function public.copybox_mail_done(p_id uuid, p_result text)
returns void
language sql
security definer
set search_path = public
as $$
  update public.mail_outbox
     set finished_at = case when p_result = 'retry' and attempts < 5 then null else now() end,
         result = case when p_result = 'retry' and attempts >= 5 then 'failed' else p_result end
   where id = p_id and finished_at is null;
$$;

revoke all on function public.copybox_mail_take(integer) from public, anon, authenticated;
revoke all on function public.copybox_mail_done(uuid, text) from public, anon, authenticated;
grant execute on function public.copybox_mail_take(integer) to service_role;
grant execute on function public.copybox_mail_done(uuid, text) to service_role;
