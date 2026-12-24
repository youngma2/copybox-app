-- 카피박스 22차 — 1년 보관이 끝나기 30일 전 손님께 메일로 미리 알리기 (영민님 2026-12-24)
--
-- 보관에 동의한 손님에게 한 번만 보냅니다. 다시 주문하면 1년이 새로 시작되고, 그때 다시 한 번 알립니다.
-- 메일을 적지 않은 손님은 내 주문 화면의 날짜로만 알 수 있습니다. 메일을 못 보내도 보관 기간은 늘어나지 않습니다.
-- 기간을 바꾸면 src/config/retention.ts 와 schema_batch21.sql 도 같이 고칩니다. schema_batch21.sql 다음에 실행 (여러 번 실행해도 안전).

create table if not exists public.info_notices (
  customer_id uuid primary key references public.customers (id) on delete cascade,
  sent_at     timestamptz not null default now()
);
comment on table public.info_notices is '보관 기간이 끝난다고 메일로 알린 시각. Worker(service_role)만 읽고 씀. 이름·메일 주소는 담지 않음';
alter table public.info_notices enable row level security;
revoke all on public.info_notices from anon, authenticated;

create or replace function public.copybox_info_notices_due(p_limit integer default 50)
returns table (customer_id uuid, customer_name text, customer_email text, keep_until timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select c.id, c.name, c.email, l.last_order + interval '1 year'
    from public.customers c
    join lateral (
      select max(o.created_at) as last_order,
             bool_or(o.info_retention_consent and o.info_purged_at is null) as keeping
        from public.orders o where o.customer_id = c.id
    ) l on l.keeping
    left join public.info_notices n on n.customer_id = c.id
   where c.deleted_at is null
     and btrim(coalesce(c.email, '')) <> ''
     and l.last_order + interval '1 year' > now()
     and l.last_order + interval '1 year' <= now() + interval '30 days'
     and (n.sent_at is null or n.sent_at < l.last_order)
   order by l.last_order
   limit greatest(1, least(p_limit, 200));
$$;

create or replace function public.copybox_mark_info_notice(p_customer_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.info_notices (customer_id) values (p_customer_id)
  on conflict (customer_id) do update set sent_at = now();
$$;

revoke all on function public.copybox_info_notices_due(integer) from public, anon, authenticated;
revoke all on function public.copybox_mark_info_notice(uuid) from public, anon, authenticated;
grant execute on function public.copybox_info_notices_due(integer) to service_role;
grant execute on function public.copybox_mark_info_notice(uuid) to service_role;
