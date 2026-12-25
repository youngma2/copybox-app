-- 카피박스 36차 — 주문 파일은 3060(매장 PC)과 NAS에 보관 (영민님 2026-12-25)
--
-- "주문 파일은 3060으로 넣으면 되잖아 / 하루에 한 번씩 백업을 하면 되지. 백업한 건 지우고 / 3060도 있고 나스도 있고"
--
--   · 3060이 하루 한 번 새 주문 파일을 받아 3060과 NAS에 한 벌씩 둡니다.
--   · 두 곳 모두 원본과 똑같다고 확인된 파일만, 인쇄가 끝난 주문이면 다음 새벽 R2에서 지웁니다.
--     작업 중인 주문은 화면·시안 작업이 파일을 바로 써야 하므로 끝날 때까지 R2에도 둡니다.
--   · 지난 파일을 열면 3060이 R2에 잠깐(하루) 다시 올려 줍니다. order_files.storage_path 는 계속 같은 경로입니다.
--   · 보관 기간이 끝나거나 탈퇴하면 3060·NAS에도 지우라고 알리고, 지웠다는 답을 받아 적습니다.
--
-- 시안 그림(card_proof_logs)은 작고 손님 화면이 바로 보여 줘야 해서 그대로 R2에 둡니다.
-- schema_batch35.sql 다음에 실행 (여러 번 실행해도 안전). Worker 배포보다 먼저 실행합니다.

alter table public.order_files add column if not exists in_vault boolean not null default false;
comment on column public.order_files.in_vault is '원본이 R2에는 없고 3060·NAS에만 있음 (열면 3060이 R2에 잠깐 다시 올림)';

create table if not exists public.file_vault (
  file_id        uuid primary key references public.order_files (id) on delete cascade,
  handed_at      timestamptz not null default now(),
  md5            text check (md5 ~ '^[0-9a-f]{32}$'),
  pc_at          timestamptz,
  nas_at         timestamptz,
  r2_removed_at  timestamptz,
  requested_at   timestamptz,
  restored_at    timestamptz,
  failed_at      timestamptz,
  fail_reason    text,
  copies_deleted_at timestamptz
);
comment on table public.file_vault is '주문 파일의 3060·NAS 사본 장부. handed_at 은 3060에 받기 주소를 처음 준 때 — 이때부터 지울 사본이 있다고 봅니다';
create index if not exists file_vault_requested_idx on public.file_vault (requested_at) where requested_at is not null;
alter table public.file_vault enable row level security;
revoke all on public.file_vault from public, anon, authenticated;
grant select on public.file_vault to service_role;

-- 손님이 in_vault 를 직접 켜서 넣지 못하게
create or replace function public.copybox_reset_in_vault()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.in_vault := false;
  return new;
end;
$$;
revoke all on function public.copybox_reset_in_vault() from public, anon, authenticated;
drop trigger if exists order_files_reset_in_vault on public.order_files;
create trigger order_files_reset_in_vault before insert on public.order_files
  for each row execute function public.copybox_reset_in_vault();

-- 1) 3060이 할 일 --------------------------------------------------------------------
-- p_store 가 true 면(하루 한 번) 아직 사본이 덜 된 파일도 줍니다. 결제가 확인된 주문만 옮깁니다.
create or replace function public.copybox_vault_next(p_agent text, p_store boolean default false, p_limit integer default 50)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 50), 100));
  v_store jsonb := '[]';
begin
  update public.pc_status set last_seen_at = now(), agent = left(coalesce(p_agent, ''), 80) where id = 1;

  if p_store then
    with due as (
      select f.id
        from public.order_files f
        join public.orders o on o.id = f.order_id
        left join public.file_vault v on v.file_id = f.id
       where f.storage_path is not null and f.purged_at is null and not f.in_vault
         and o.payment_status = 'confirmed'
         and (o.pdf_purge_at is null or o.pdf_purge_at > now() or f.retain)
         and (v.pc_at is null or v.nas_at is null)
         -- 방금 실패한 파일이 앞을 막지 않게 하루 쉬었다 다시
         and (v.failed_at is null or v.failed_at < now() - interval '20 hours')
       order by f.created_at
       limit v_limit
       for update of f
    ), handed as (
      insert into public.file_vault (file_id) select id from due
      on conflict (file_id) do update set copies_deleted_at = null
      returning file_id, pc_at, nas_at
    )
    select coalesce(jsonb_agg(jsonb_build_object(
             'file_id', f.id, 'order_number', o.order_number, 'role', f.role, 'sort_order', f.sort_order,
             'name', f.file_name, 'size', f.file_size, 'created_at', f.created_at, 'storage_path', f.storage_path,
             'pc', h.pc_at is not null, 'nas', h.nas_at is not null
           ) order by f.created_at), '[]')
      into v_store
      from handed h
      join public.order_files f on f.id = h.file_id
      join public.orders o on o.id = f.order_id;
  end if;

  return jsonb_build_object(
    'store', v_store,
    'restore', (
      select coalesce(jsonb_agg(x.job), '[]') from (
        select jsonb_build_object('file_id', f.id, 'order_number', o.order_number, 'size', f.file_size, 'md5', v.md5, 'storage_path', f.storage_path) as job
          from public.file_vault v
          join public.order_files f on f.id = v.file_id
          join public.orders o on o.id = f.order_id
         where v.requested_at is not null and f.in_vault and f.storage_path is not null
         order by v.requested_at limit v_limit
      ) x
    ),
    'delete', (
      select coalesce(jsonb_agg(x.job), '[]') from (
        select jsonb_build_object('file_id', f.id, 'order_number', o.order_number) as job
          from public.file_vault v
          join public.order_files f on f.id = v.file_id
          join public.orders o on o.id = f.order_id
         where f.purged_at is not null and v.copies_deleted_at is null
         order by f.purged_at limit v_limit
      ) x
    )
  );
end;
$$;

-- 2) 사본 확인됨 — 크기·md5 는 Worker 가 R2 원본과 맞춰 본 뒤에만 부릅니다 -----------------------
create or replace function public.copybox_vault_stored(p_files jsonb)
returns void
language sql
security definer
set search_path = public
as $$
  update public.file_vault v
     set md5 = x.md5,
         pc_at = case when x.pc then coalesce(v.pc_at, now()) else v.pc_at end,
         nas_at = case when x.nas then coalesce(v.nas_at, now()) else v.nas_at end,
         failed_at = null, fail_reason = null
    from jsonb_to_recordset(p_files) as x(file_id uuid, md5 text, pc boolean, nas boolean)
   where v.file_id = x.file_id;
$$;

-- 3) 매일 새벽 — R2에서 지울 파일. 먼저 in_vault 로 바꾸고 경로를 돌려주며, 지운 뒤 removed 로 적습니다. ---------
-- 중간에 끊긴 것(in_vault 인데 r2_removed_at 없음)은 다음 날 다시 돌려줍니다.
-- 사본을 만든 지 하루가 지나야 지웁니다: DB를 전날 백업으로 되살려도 이 장부가 남아 있게.
create or replace function public.copybox_vault_release(p_limit integer default 500)
returns table (file_id uuid, storage_path text)
language sql
security definer
set search_path = public
as $$
  update public.order_files f
     set in_vault = true
    from public.file_vault v, public.orders o
   where v.file_id = f.id and o.id = f.order_id
     and f.id in (
       select f2.id
         from public.order_files f2
         join public.file_vault v2 on v2.file_id = f2.id
         join public.orders o2 on o2.id = f2.order_id
        where f2.storage_path is not null and f2.purged_at is null
          and v2.r2_removed_at is null and v2.requested_at is null
          and (f2.in_vault or (
            o2.status in ('done', 'shipped', 'delivered', 'canceled')
            and v2.pc_at < now() - interval '1 day' and v2.nas_at < now() - interval '1 day'
            and (v2.restored_at is null or v2.restored_at < now() - interval '1 day')
          ))
        order by f2.created_at
        limit greatest(1, least(p_limit, 1000))
     )
  returning f.id, f.storage_path;
$$;

create or replace function public.copybox_vault_removed(p_file_ids uuid[])
returns void
language sql
security definer
set search_path = public
as $$
  update public.file_vault v set r2_removed_at = now()
    from public.order_files f
   where f.id = v.file_id and f.in_vault and v.file_id = any (p_file_ids);
$$;

-- 4) 지난 파일 열기 — 권한은 Worker 가 손님·사장님 로그인으로 먼저 확인합니다 ------------------------
-- ready: R2에 있음 · waiting: 3060이 올리는 중 · failed: 3060이 못 찾음(10분 뒤 다시 부탁할 수 있음) · missing: 사본 없음
create or replace function public.copybox_vault_request(p_file_id uuid, p_r2_missing boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_vault public.file_vault%rowtype;
  v_in    boolean;
begin
  select in_vault into v_in from public.order_files where id = p_file_id and storage_path is not null for update;
  if not found then return jsonb_build_object('state', 'missing'); end if;
  if not v_in and not p_r2_missing then return jsonb_build_object('state', 'ready'); end if;

  select * into v_vault from public.file_vault where file_id = p_file_id for update;
  if not found or (v_vault.pc_at is null and v_vault.nas_at is null) then
    return jsonb_build_object('state', 'missing');
  end if;
  if v_vault.failed_at > now() - interval '10 minutes' then
    return jsonb_build_object('state', 'failed');
  end if;
  -- DB를 되살린 뒤처럼 장부와 R2가 어긋난 파일도 3060 사본으로 되돌립니다.
  if not v_in then update public.order_files set in_vault = true where id = p_file_id; end if;
  update public.file_vault
     set requested_at = coalesce(requested_at, now()), failed_at = null, fail_reason = null
   where file_id = p_file_id;
  return jsonb_build_object('state', 'waiting', 'pc_online',
    coalesce((select last_seen_at > now() - interval '3 minutes' from public.pc_status where id = 1), false));
end;
$$;

create or replace function public.copybox_vault_restored(p_file_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.order_files set in_vault = false where id = p_file_id;
  update public.file_vault
     set requested_at = null, restored_at = now(), r2_removed_at = null, failed_at = null, fail_reason = null
   where file_id = p_file_id;
end;
$$;

create or replace function public.copybox_vault_failed(p_file_id uuid, p_reason text)
returns void
language sql
security definer
set search_path = public
as $$
  update public.file_vault set requested_at = null, failed_at = now(), fail_reason = left(p_reason, 200) where file_id = p_file_id;
$$;

-- 5) 3060·NAS 에서도 지웠다는 답 — 파기된 파일만 -------------------------------------------------
create or replace function public.copybox_vault_deleted(p_file_ids uuid[])
returns integer
language sql
security definer
set search_path = public
as $$
  with done as (
    update public.file_vault v set copies_deleted_at = now(), md5 = null, requested_at = null, failed_at = null, fail_reason = null
      from public.order_files f
     where f.id = v.file_id and f.purged_at is not null and v.file_id = any (p_file_ids)
    returning 1
  )
  select count(*)::integer from done;
$$;

-- 6) 끝난 주문을 다시 작업 중으로 돌리면 파일을 미리 꺼내 달라고 합니다 (다시 뽑기) ----------------------
create or replace function public.copybox_vault_reopen()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.copybox_vault_request(f.id) from public.order_files f where f.order_id = new.id and f.in_vault;
  return null;
end;
$$;
drop trigger if exists orders_vault_reopen on public.orders;
create trigger orders_vault_reopen after update of status on public.orders
  for each row when (
    old.status in ('done', 'shipped', 'delivered', 'canceled') and new.status not in ('done', 'shipped', 'delivered', 'canceled')
  ) execute function public.copybox_vault_reopen();

-- 7) 사장님 화면·밀림 알림 ----------------------------------------------------------------------
create or replace function public.copybox_vault_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  -- Worker(service_role)는 로그인한 사람이 없습니다. anon 은 이 함수를 부를 권한이 없습니다.
  if auth.uid() is not null and not public.is_copybox_staff() then
    raise exception '사장님만 볼 수 있습니다.';
  end if;
  return (
    select jsonb_build_object(
      'kept', count(*) filter (where v.pc_at is not null and v.nas_at is not null and f.purged_at is null),
      'last_at', max(greatest(v.pc_at, v.nas_at)),
      'waiting', count(*) filter (where w.waiting),
      'waiting_since', min(f.created_at) filter (where w.waiting),
      'deleting', count(*) filter (where v.file_id is not null and f.purged_at is not null and v.copies_deleted_at is null),
      'deleting_since', min(f.purged_at) filter (where v.file_id is not null and v.copies_deleted_at is null),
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

do $$
declare
  v_name text;
begin
  for v_name in
    select p.oid::regprocedure::text from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.proname like 'copybox\_vault\_%'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', v_name);
    execute format('grant execute on function %s to service_role', v_name);
  end loop;
end;
$$;
grant execute on function public.copybox_vault_status() to authenticated;
