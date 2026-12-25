-- 카피박스 37차 — 3060이 만들어 둔 것도 지우라고 알리기 (2026-12-25)
--
-- 36차의 delete 는 손님이 올린 주문 파일만 알립니다. 시안 작업을 넘긴 주문은 3060·NAS에 로고·시안·확정 인쇄 파일과
-- 손님 이름·전화가 따로 남으므로, 처리방침의 기간이 끝나면 세 가지를 더 알리고 지웠다는 답을 받아 적습니다.
--   · purge_drafts    고르지 않은 시안 — 그 주문의 마지막 시안 작업 14일 뒤
--   · purge_orders    그 주문으로 만든 것 모두 — 개인정보를 지운 주문, 탈퇴, 파일 보관 기간이 끝난 주문
--   · purge_customers 손님 폴더와 이름·전화 — 탈퇴했거나 모든 주문의 보관 기간이 끝난 손님
-- 3060에 작업을 한 번이라도 넘긴 것(claimed_at)만 나옵니다. 파일 없는 주문·결제하지 않은 주문도 들어갑니다.
--
-- schema_batch36.sql 다음에 실행 (여러 번 실행해도 안전). Worker 배포보다 먼저 실행합니다.
-- 9차·21차·33차·36차를 다시 실행하면 이 파일도 다시 실행합니다.

create table if not exists public.pc_purges (
  kind    text not null check (kind in ('drafts', 'orders', 'customers')),
  ref     uuid not null,
  done_at timestamptz not null default now(),
  primary key (kind, ref)
);
comment on table public.pc_purges is '3060·NAS에서 다 지웠다는 답 장부. ref 는 주문 id(drafts·orders) 또는 손님 id. 그 뒤에 새 작업을 넘기면 다시 알립니다';
alter table public.pc_purges enable row level security;
revoke all on public.pc_purges from public, anon, authenticated;

-- 1) 파일 보관 기간이 끝난 주문 — 정보만 보관하기로 한 주문도 파일·시안은 4개월 뒤 지웁니다 (config/consents.ts) ----
create or replace function public.copybox_order_files_ended(p_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(o.pdf_purge_at <= now(), false)
     and not exists (select 1 from public.order_files f where f.order_id = o.id and f.retain)
     and not exists (select 1 from public.card_proof_logs l where l.order_id = o.id and l.retain)
    from public.orders o where o.id = p_order_id;
$$;
revoke all on function public.copybox_order_files_ended(uuid) from public, anon, authenticated;

-- R2의 시안 그림도 같은 날 지웁니다 — 21차와 같고, 파일 보관 기간이 끝난 주문 한 줄을 더함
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
    and not l.retain
    and (
      c.deleted_at is not null
      or o.info_purged_at is not null
      or public.copybox_order_files_ended(o.id)
      or (
        l.kind = 'proof'
        and not exists (
          select 1 from public.card_proof_logs k
          where k.order_id = l.order_id and k.kind = 'confirm'
            and k.version = l.version and coalesce(k.variant, 1) = coalesce(l.variant, 1)
        )
        and (select max(a.created_at) from public.card_proof_logs a where a.order_id = l.order_id)
            < now() - interval '14 days'
      )
    )
  limit 500;
$$;
revoke all on function public.copybox_purge_due_proof_images() from public, anon, authenticated;
grant execute on function public.copybox_purge_due_proof_images() to service_role;

-- 2) 지금 3060·NAS에서 지워야 하는데 아직 답이 없는 것 -------------------------------------------
create or replace function public.copybox_vault_purges()
returns table (kind text, ref uuid, order_number text, since timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  with handed as (
    select o.id, o.order_number, o.customer_id, c.deleted_at, j.last_at, j.drafts_at, j.busy, j.running,
           coalesce(least(c.deleted_at, o.info_purged_at),
                    case when public.copybox_order_files_ended(o.id) then o.pdf_purge_at end) as ended_at
      from (
        select a.order_id, max(a.claimed_at) as last_at,
               max(a.claimed_at) filter (where a.kind = 'make_previews') as drafts_at,
               bool_or(a.status in ('queued', 'claimed')) as busy,
               -- 3060이 지금 만드는 중. 탈퇴하면 작업은 바로 canceled 가 되지만 3060은 아직 만들고 있을 수 있어,
               -- 가져간 지 15분(작업 시간 제한)이 지나야 지우라고 합니다. 먼저 지우면 뒤늦게 저장한 결과가 남습니다.
               bool_or(a.status in ('claimed', 'canceled') and a.claimed_at > now() - interval '15 minutes') as running
          from public.ai_proof_jobs a group by a.order_id having max(a.claimed_at) is not null
      ) j
      join public.orders o on o.id = j.order_id
      join public.customers c on c.id = o.customer_id
  ), due as (
    select 'customers' as kind, h.customer_id as ref, null::text as order_number, min(h.deleted_at) as since, max(h.last_at) as changed_at
      from handed h where h.deleted_at is not null group by h.customer_id having not bool_or(h.running)
    union all
    select 'orders', h.id, h.order_number, h.ended_at, h.last_at
      from handed h where h.ended_at is not null and not h.running
    union all
    -- 기다리는 작업이 있으면 아직 알리지 않습니다: 확정한 시안을 3060이 모르는 채로 지울 수 있습니다.
    select 'drafts', h.id, h.order_number, t.at + interval '14 days', t.at
      from handed h
      cross join lateral (
        select greatest(h.drafts_at, max(l.created_at)) as at from public.card_proof_logs l where l.order_id = h.id
      ) t
     where h.ended_at is null and h.drafts_at is not null and not h.busy and t.at < now() - interval '14 days'
  )
  select d.kind, d.ref, d.order_number, d.since
    from due d
    left join public.pc_purges p on p.kind = d.kind and p.ref = d.ref
   where p.done_at is null or p.done_at < d.changed_at;
$$;

create or replace function public.copybox_vault_purge_next(p_limit integer default 100)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with due as (
    select d.kind, coalesce(d.order_number, d.ref::text) as name, row_number() over (partition by d.kind order by d.since, d.ref) as no
      from public.copybox_vault_purges() d
  )
  select jsonb_build_object(
    'purge_drafts', coalesce(jsonb_agg(name order by no) filter (where kind = 'drafts'), '[]'),
    'purge_orders', coalesce(jsonb_agg(name order by no) filter (where kind = 'orders'), '[]'),
    'purge_customers', coalesce(jsonb_agg(name order by no) filter (where kind = 'customers'), '[]')
  ) from due where no <= greatest(1, least(coalesce(p_limit, 100), 100));
$$;

-- 3) 다 지웠다는 답 {"drafts":[주문번호],"orders":[주문번호],"customers":[손님 id]} — 지금 지울 것만 적습니다 -------
create or replace function public.copybox_vault_purged(p_done jsonb)
returns integer
language sql
security definer
set search_path = public
as $$
  with done as (
    insert into public.pc_purges (kind, ref)
    select d.kind, d.ref from public.copybox_vault_purges() d
     where coalesce(p_done -> d.kind, '[]') ? coalesce(d.order_number, d.ref::text)
    on conflict (kind, ref) do update set done_at = now()
    returning 1
  )
  select count(*)::integer from done;
$$;

-- 4) 사장님 화면·밀림 알림 — 36차와 같고, '지울 것'에 위 세 가지를 더함 ------------------------------
create or replace function public.copybox_vault_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_copybox_staff() then
    raise exception '사장님만 볼 수 있습니다.';
  end if;
  return (
    select jsonb_build_object(
      'kept', count(*) filter (where v.pc_at is not null and v.nas_at is not null and f.purged_at is null),
      'last_at', max(greatest(v.pc_at, v.nas_at)),
      'waiting', count(*) filter (where w.waiting),
      'waiting_since', min(f.created_at) filter (where w.waiting),
      'deleting', count(*) filter (where v.file_id is not null and f.purged_at is not null and v.copies_deleted_at is null)
                  + (select count(*) from public.copybox_vault_purges()),
      'deleting_since', least(min(f.purged_at) filter (where v.file_id is not null and v.copies_deleted_at is null),
                              (select min(p.since) from public.copybox_vault_purges() p)),
      'failed', count(*) filter (where v.failed_at is not null and f.purged_at is null)
    )
    from public.order_files f
    join public.orders o on o.id = f.order_id
    left join public.file_vault v on v.file_id = f.id
    cross join lateral (
      select f.storage_path is not null and f.purged_at is null and not f.in_vault
         and o.payment_status = 'confirmed' and (v.pc_at is null or v.nas_at is null) as waiting
    ) w
  );
end;
$$;

-- 5) 취소·탈퇴·개인정보를 지운 주문의 작업은 3060에 새로 내주지 않습니다 ------------------------------
-- 내주면 지우라고 한 뒤에 시안과 손님 이름이 3060에 다시 생깁니다. 작업은 줄에 그대로 두어, 취소를 되돌리면 이어집니다.
create or replace function public.copybox_job_order_open(p_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select o.status <> 'canceled' and o.info_purged_at is null and c.deleted_at is null
    from public.orders o join public.customers c on c.id = o.customer_id where o.id = p_order_id;
$$;
revoke all on function public.copybox_job_order_open(uuid) from public, anon, authenticated;

do $$
declare
  v_def  text := pg_get_functiondef('public.copybox_pc_claim_job(text, boolean)'::regprocedure);
  v_line text := 'where status = ''queued''';
begin
  if position('copybox_job_order_open' in v_def) > 0 then return; end if;
  -- 있는지 세기·미리 보기·가져가기 세 곳
  if (length(v_def) - length(replace(v_def, v_line, ''))) / length(v_line) <> 3 then
    raise exception 'copybox_pc_claim_job 의 줄 고르는 곳을 찾지 못했어요.';
  end if;
  execute replace(v_def, v_line, v_line || ' and public.copybox_job_order_open(order_id)');
end;
$$;

revoke all on function public.copybox_vault_purges() from public, anon, authenticated;
revoke all on function public.copybox_vault_purge_next(integer) from public, anon, authenticated;
revoke all on function public.copybox_vault_purged(jsonb) from public, anon, authenticated;
revoke all on function public.copybox_vault_status() from public, anon;
grant execute on function public.copybox_vault_purge_next(integer) to service_role;
grant execute on function public.copybox_vault_purged(jsonb) to service_role;
grant execute on function public.copybox_vault_status() to service_role, authenticated;
