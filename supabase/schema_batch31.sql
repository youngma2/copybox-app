-- 카피박스 31차 — [찾으러 오세요] 문자 보낸 기록 (NHN Cloud, 영민님 2026-12-25)
--
--   사장님이 [문자 보내기]를 누를 때만 한 줄 생깁니다. 손님에게 저절로 나가는 문자는 없습니다.
--   문구(캐비닛 비밀번호·주문 링크)와 받는 번호는 저장하지 않습니다. 시각·결과·NHN 접수 번호만 남깁니다.
--   status — sending 보내는 중(2분 넘으면 확인 안 됨) / accepted NHN 접수 / delivered 손님 폰에 도착 / failed 실패 / unknown 확인 안 됨
-- 적용 순서: 번호 순서대로(24차의 ready_notice_at 이 필요합니다). 여러 번 실행해도 안전합니다.

create table if not exists public.ready_sms_logs (
  id          uuid primary key,
  order_id    uuid not null references public.orders (id) on delete cascade,
  status      text not null default 'sending' check (status in ('sending', 'accepted', 'delivered', 'failed', 'unknown')),
  nhn_id      text,
  detail      text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists ready_sms_logs_order_idx on public.ready_sms_logs (order_id, created_at desc);
comment on table public.ready_sms_logs is '[찾으러 오세요] 문자 기록 — id 는 화면이 만든 요청 번호(같은 요청은 한 번만), 문구·전화번호는 저장하지 않음';
alter table public.ready_sms_logs enable row level security;
drop policy if exists "ready sms staff select" on public.ready_sms_logs;
create policy "ready sms staff select" on public.ready_sms_logs for select to authenticated using (public.is_copybox_staff());
revoke all on public.ready_sms_logs from anon, authenticated;
grant select on public.ready_sms_logs to authenticated;
grant all on public.ready_sms_logs to service_role;

-- 보내기 직전 — 사장님·완료된 방문 수령 주문·화면에 보인 번호가 맞을 때만 자리를 잡고 받는 번호를 돌려줍니다.
-- 주문 줄을 잠그므로 두 창에서 같이 눌러도 하나만 통과합니다.
create or replace function public.copybox_ready_sms_begin(p_order_id uuid, p_request_id uuid, p_phone text, p_again boolean)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_phone text;
begin
  if not public.is_copybox_staff() then raise exception '사장님만 문자를 보낼 수 있어요.'; end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception '주문을 찾을 수 없어요.'; end if;
  if v_order.pickup <> 'store' then raise exception '방문 수령 주문에만 보낼 수 있어요.'; end if;
  if v_order.status not in ('done', 'shipped', 'delivered') then raise exception '완료로 바꾼 주문만 알릴 수 있어요.'; end if;

  select regexp_replace(phone, '\D', '', 'g') into v_phone from public.customers where id = v_order.customer_id;
  if v_phone is null or v_phone !~ '^01[016789]\d{7,8}$' then raise exception '문자를 받을 수 있는 휴대폰 번호가 아니에요.'; end if;
  if v_phone is distinct from regexp_replace(coalesce(p_phone, ''), '\D', '', 'g') then
    raise exception '손님 번호가 바뀌었어요. 새로고침한 뒤 다시 확인해 주세요.';
  end if;

  if exists (select 1 from public.ready_sms_logs where id = p_request_id) then
    raise exception '이미 보낸 요청이에요. 새로고침해서 결과를 확인해 주세요.';
  end if;
  if exists (select 1 from public.ready_sms_logs where order_id = p_order_id and status = 'sending' and created_at > now() - interval '2 minutes') then
    raise exception '문자를 보내는 중이에요. 잠시 뒤 결과를 확인해 주세요.';
  end if;
  if not coalesce(p_again, false) and exists (select 1 from public.ready_sms_logs where order_id = p_order_id and status <> 'failed') then
    raise exception '이미 문자를 보낸 주문이에요. 새로고침해서 결과를 확인해 주세요.';
  end if;

  insert into public.ready_sms_logs (id, order_id) values (p_request_id, p_order_id);
  return v_phone;
end;
$$;
revoke all on function public.copybox_ready_sms_begin(uuid, uuid, text, boolean) from public, anon;
grant execute on function public.copybox_ready_sms_begin(uuid, uuid, text, boolean) to authenticated;

-- 보낸 뒤 결과 — Worker(서비스 키)만. NHN 이 접수하면 [알리기] 시각도 같이 남깁니다.
create or replace function public.copybox_ready_sms_finish(p_request_id uuid, p_status text, p_nhn_id text, p_detail text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order uuid;
begin
  update public.ready_sms_logs
    set status = p_status, nhn_id = nullif(p_nhn_id, ''), detail = left(coalesce(p_detail, ''), 300), updated_at = now()
    where id = p_request_id and status in ('sending', 'accepted')
    returning order_id into v_order;
  if v_order is not null and p_status = 'accepted' then
    update public.orders set ready_notice_at = now(), updated_at = now() where id = v_order;
  end if;
end;
$$;
revoke all on function public.copybox_ready_sms_finish(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.copybox_ready_sms_finish(uuid, text, text, text) to service_role;

-- 도착했는지 확인할 문자 — 첫 한 시간은 1분마다, 그 뒤 사흘까지는 한 시간에 한 번
create or replace function public.copybox_ready_sms_waiting()
returns table (id uuid, nhn_id text)
language sql
security definer
set search_path = public
as $$
  select l.id, l.nhn_id from public.ready_sms_logs l
  where l.status = 'accepted' and l.nhn_id is not null
    and (l.created_at > now() - interval '1 hour'
      or (l.created_at > now() - interval '3 days' and extract(minute from now()) = 0))
  order by l.created_at desc limit 20;
$$;
revoke all on function public.copybox_ready_sms_waiting() from public, anon, authenticated;
grant execute on function public.copybox_ready_sms_waiting() to service_role;
