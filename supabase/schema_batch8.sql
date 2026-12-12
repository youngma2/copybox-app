-- 카피박스 8차 DB 마이그레이션 — 매장 PC(로컬 AI) 시안 연동 (Supabase 운영 모드용)
--
--   영민님 결정(2026-12-10):
--   · 명함 시안은 고객이 [직접 만들기] / [자동 시안] 중에 고릅니다 (orders.card_info.proofSource = 'ai', aiMode).
--   · 시안은 주문 하나에 총 3회(크레딧). 직접이든 자동이든 한 번 받을 때마다 1회 차감, 첫 시안도 1회.
--     AI 시안 주문은 기존 '수정 2회' 대신 이 횟수를 씁니다. 사장님 [다시 만들기]는 차감하지 않습니다.
--   · 매장 PC는 포트를 열지 않고 Worker(/pc/jobs/*)에 1~2분마다 새 작업을 물어 가져갑니다.
--     PC 전용 함수는 서비스 키(service_role)로만 부를 수 있습니다.
--   · PC가 올린 흐린 시안은 '사장님 확인 중'(pending_review) → 사장님 [확인·고객에게 보내기] 후에만 고객에게 보입니다.
--   · 고객이 시안 한 장을 골라 확정하면 PC에 인쇄 PDF 작업이 쌓이고, 결과(시안용 design + 인쇄용 print 2개)는 order_files로
--     사장님에게만 보입니다 (고객에게는 인쇄 파일을 주지 않음).
--
-- 적용 순서: schema.sql → batch4 → batch5 → batch6 → batch7 → 이 파일. 여러 번 실행해도 안전합니다.
-- ⚠ 시안 횟수(3)는 앱 src/config/ai-proof.ts 의 AI_PROOF.credits 와 아래 copybox_ai_credits() 를 같이 고칩니다.

create or replace function public.copybox_ai_credits()
returns integer language sql immutable as $$ select 3 $$;

-- 1) 컬럼 ----------------------------------------------------------------------
alter table public.orders add column if not exists ai_credits_used integer not null default 0;
alter table public.orders drop constraint if exists orders_ai_credits_used_check;
alter table public.orders add constraint orders_ai_credits_used_check check (ai_credits_used between 0 and 20);
comment on column public.orders.ai_credits_used is 'AI 시안 — 고객이 쓴 시안 횟수 (총 copybox_ai_credits() 회)';

alter table public.card_proof_logs add column if not exists variant integer;
alter table public.card_proof_logs drop constraint if exists card_proof_logs_variant_check;
alter table public.card_proof_logs add constraint card_proof_logs_variant_check check (variant is null or variant between 1 and 12);
comment on column public.card_proof_logs.variant is 'AI 시안 — 같은 버전 안의 몇 번째 시안 (1~4). 사람 시안은 null';

alter table public.order_files drop constraint if exists order_files_role_check;
alter table public.order_files add constraint order_files_role_check
  check (role in ('body', 'cover', 'logo', 'sample', 'print', 'design'));
comment on column public.order_files.role is
  '본문(body) / 표지(cover) / AI 시안용 로고(logo)·기존 명함 사진(sample) / PC가 만든 확정 파일(사장님만): 인쇄용 PDF(print, 글자 전부 아웃라인) · 시안용 PDF(design, 글꼴 살아 있음)';

create or replace function public.copybox_is_ai_order(p_card_info jsonb)
returns boolean language sql immutable as $$ select coalesce(p_card_info ->> 'proofSource', '') = 'ai' $$;

-- 2) 파일 권한 — 인쇄 PDF는 사장님만, 손님은 인쇄 PDF를 올리지도 보지도 못함 --------------
drop policy if exists "order_files select own" on public.order_files;
create policy "order_files select own"
  on public.order_files for select
  to authenticated
  using (
    order_files.role not in ('print', 'design')
    and exists (
      select 1
      from public.orders o
      join public.customers c on c.id = o.customer_id
      where o.id = order_files.order_id
        and o.customer_id = order_files.customer_id
        and c.auth_user_id = auth.uid()
    )
  );

drop policy if exists "order_files insert own" on public.order_files;
create policy "order_files insert own"
  on public.order_files for insert
  to authenticated
  with check (
    order_files.role in ('body', 'cover', 'logo', 'sample')
    and exists (
      select 1
      from public.orders o
      join public.customers c on c.id = o.customer_id
      where o.id = order_files.order_id
        and o.customer_id = order_files.customer_id
        and c.auth_user_id = auth.uid()
    )
  );

-- 3) 시안 권한 — 사장님이 확인해 보낸 회차(1차·2차·3차…)만 손님에게 보이게 ----------------
--    (사람 시안·AI 시안 모두: [확인] 기록이 있는 버전만 공개, 지난 회차도 다시 볼 수 있음)
drop function if exists public.copybox_customer_visible_proof_version(uuid);
create or replace function public.copybox_proof_version_sent(p_order_id uuid, p_version integer)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.card_proof_logs where order_id = p_order_id and kind = 'approve' and version = p_version)
$$;
revoke all on function public.copybox_proof_version_sent(uuid, integer) from public, anon;
grant execute on function public.copybox_proof_version_sent(uuid, integer) to authenticated;

drop policy if exists "card proof logs select own" on public.card_proof_logs;
create policy "card proof logs select own"
  on public.card_proof_logs for select
  to authenticated
  using (
    public.is_copybox_staff()
    or (
      exists (
        select 1 from public.orders o
        join public.customers c on c.id = o.customer_id
        where o.id = card_proof_logs.order_id and c.auth_user_id = auth.uid()
      )
      and (
        card_proof_logs.kind <> 'proof'
        or public.copybox_proof_version_sent(card_proof_logs.order_id, card_proof_logs.version)
      )
    )
  );

-- 4) PC 작업 표 -------------------------------------------------------------------
create table if not exists public.ai_proof_jobs (
  id              uuid primary key default gen_random_uuid(),
  order_id        uuid not null references public.orders (id) on delete cascade,
  kind            text not null check (kind in ('make_previews', 'make_print_pdf')),
  status          text not null default 'queued' check (status in ('queued', 'claimed', 'done', 'failed', 'canceled')),
  mode            text check (mode is null or mode in ('manual', 'auto')),
  charged         boolean not null default false,
  note            text,
  chosen_version  integer,
  chosen_variant  integer,
  attempts        integer not null default 0,
  error           text,
  claimed_at      timestamptz,
  finished_at     timestamptz,
  created_at      timestamptz not null default now()
);
comment on table public.ai_proof_jobs is '매장 PC(로컬 AI)에 맡긴 작업 — 시안 만들기 / 인쇄 PDF 만들기';
create index if not exists ai_proof_jobs_queue_idx on public.ai_proof_jobs (status, created_at);
create index if not exists ai_proof_jobs_order_idx on public.ai_proof_jobs (order_id, created_at);

alter table public.ai_proof_jobs enable row level security;
drop policy if exists "ai jobs staff select" on public.ai_proof_jobs;
create policy "ai jobs staff select" on public.ai_proof_jobs for select to authenticated using (public.is_copybox_staff());
-- 쓰기는 아래 함수(security definer)만 합니다.
revoke insert, update, delete on public.ai_proof_jobs from anon, authenticated;

create table if not exists public.pc_status (
  id            integer primary key default 1 check (id = 1),
  last_seen_at  timestamptz,
  agent         text
);
insert into public.pc_status (id) values (1) on conflict (id) do nothing;
alter table public.pc_status enable row level security;
drop policy if exists "pc status staff select" on public.pc_status;
create policy "pc status staff select" on public.pc_status for select to authenticated using (public.is_copybox_staff());
revoke insert, update, delete on public.pc_status from anon, authenticated;

-- 5) 작업 쌓기 (내부용 — 손님·사장님 RPC와 트리거가 부릅니다) -------------------------
create or replace function public.copybox_queue_ai_job(
  p_order_id uuid, p_kind text, p_mode text, p_charged boolean, p_note text,
  p_chosen_version integer default null, p_chosen_variant integer default null
)
returns public.ai_proof_jobs
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_job   public.ai_proof_jobs%rowtype;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception '주문을 찾을 수 없습니다.'; end if;
  if not public.copybox_is_ai_order(v_order.card_info) then raise exception 'AI 시안 주문이 아닙니다.'; end if;
  if p_charged then
    if v_order.ai_credits_used >= public.copybox_ai_credits() then
      raise exception '시안은 주문 하나에 %번까지 받을 수 있어요. 남은 횟수가 없어요.', public.copybox_ai_credits();
    end if;
    update public.orders set ai_credits_used = ai_credits_used + 1 where id = p_order_id;
  end if;
  -- 같은 종류의 대기 작업은 새 작업으로 바꿉니다 (중복 생성 방지)
  update public.ai_proof_jobs set status = 'canceled', finished_at = now()
   where order_id = p_order_id and kind = p_kind and status = 'queued';
  insert into public.ai_proof_jobs (order_id, kind, mode, charged, note, chosen_version, chosen_variant)
  values (p_order_id, p_kind, p_mode, p_charged, nullif(left(trim(coalesce(p_note, '')), 500), ''), p_chosen_version, p_chosen_variant)
  returning * into v_job;
  return v_job;
end;
$$;
revoke all on function public.copybox_queue_ai_job(uuid, text, text, boolean, text, integer, integer) from public, anon, authenticated;

-- 새 주문: 시안 횟수는 0에서 시작 (손님이 정할 수 없음) → AI 주문이면 첫 시안 작업(1회)을 쌓습니다.
create or replace function public.copybox_ai_order_reset()
returns trigger language plpgsql as $$
begin
  new.ai_credits_used := 0;
  if new.product <> 'card' and new.card_info is not null then
    new.card_info := null;
  end if;
  return new;
end;
$$;
drop trigger if exists orders_ai_reset on public.orders;
create trigger orders_ai_reset before insert on public.orders
  for each row execute function public.copybox_ai_order_reset();

create or replace function public.copybox_ai_order_first_job()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.product = 'card' and public.copybox_is_ai_order(new.card_info) then
    perform public.copybox_queue_ai_job(
      new.id, 'make_previews',
      case when new.card_info ->> 'aiMode' = 'manual' then 'manual' else 'auto' end,
      true,
      case when new.card_info ->> 'aiMode' = 'manual' then new.card_info ->> 'manualRequest' else null end
    );
  end if;
  return null;
end;
$$;
drop trigger if exists orders_ai_first_job on public.orders;
create trigger orders_ai_first_job after insert on public.orders
  for each row execute function public.copybox_ai_order_first_job();

-- AI 주문은 '수정 2회' 대신 시안 횟수(3회)로 막으므로, 수정 요청 2회 제한에서 뺍니다.
create or replace function public.copybox_limit_card_revisions()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.kind = 'revision'
     and not exists (select 1 from public.orders o where o.id = new.order_id and public.copybox_is_ai_order(o.card_info))
     and (select count(*) from public.card_proof_logs
          where order_id = new.order_id and kind = 'revision') >= 2 then
    raise exception '시안 수정은 최대 2회까지 가능합니다 (2회 초과 수정 불가).';
  end if;
  return new;
end;
$$;

-- 6) 손님 [시안 다시 받기] — 직접/자동 골라 1회 차감 -----------------------------------
create or replace function public.copybox_request_ai_round(p_order_id uuid, p_mode text, p_note text)
returns public.ai_proof_jobs
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_owner uuid;
  v_job   public.ai_proof_jobs%rowtype;
  v_ver   integer;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception '주문을 찾을 수 없습니다.'; end if;
  select auth_user_id into v_owner from public.customers where id = v_order.customer_id;
  if v_owner is distinct from auth.uid() then raise exception '본인 주문만 다시 받을 수 있어요.'; end if;
  if not public.copybox_is_ai_order(v_order.card_info) then raise exception 'AI 시안 주문이 아니에요.'; end if;
  if v_order.proof_status = 'confirmed' then raise exception '이미 시안을 확정한 주문입니다.'; end if;
  if v_order.proof_status <> 'requested' then raise exception '지금 받은 시안을 확인한 뒤에 다시 받을 수 있어요.'; end if;
  if p_mode not in ('manual', 'auto') then raise exception '직접 만들기·자동 시안 중 하나를 골라 주세요.'; end if;
  if p_mode = 'manual' and coalesce(trim(p_note), '') = '' then
    raise exception '직접 만들기는 원하는 배경·색·배치를 적어 주세요.';
  end if;

  v_job := public.copybox_queue_ai_job(p_order_id, 'make_previews', p_mode, true, p_note);
  select coalesce(max(version), 0) into v_ver from public.card_proof_logs where order_id = p_order_id and kind = 'proof';
  insert into public.card_proof_logs (order_id, customer_id, kind, version, body, actor)
  values (p_order_id, v_order.customer_id, 'revision', nullif(v_ver, 0),
          '[' || case p_mode when 'manual' then '직접 만들기' else '자동 시안' end || '] '
            || coalesce(nullif(left(trim(p_note), 500), ''), '다른 시안으로 다시 받기'),
          'customer');
  update public.orders set proof_status = 'revision_requested' where id = p_order_id;
  return v_job;
end;
$$;
revoke all on function public.copybox_request_ai_round(uuid, text, text) from public, anon;
grant execute on function public.copybox_request_ai_round(uuid, text, text) to authenticated;

-- 7) 사장님 [다시 만들기 요청] — 고객 횟수 차감 없음 ------------------------------------
create or replace function public.copybox_request_ai_redo(p_order_id uuid, p_note text)
returns public.ai_proof_jobs
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_mode  text;
  v_job   public.ai_proof_jobs%rowtype;
begin
  if not public.is_copybox_staff() then raise exception '사장님만 다시 만들기를 요청할 수 있어요.'; end if;
  select * into v_order from public.orders where id = p_order_id;
  if not found then raise exception '주문을 찾을 수 없습니다.'; end if;
  if v_order.proof_status = 'confirmed' then raise exception '고객이 이미 시안을 확정한 주문이에요.'; end if;
  select mode into v_mode from public.ai_proof_jobs
   where order_id = p_order_id and kind = 'make_previews' order by created_at desc limit 1;
  v_job := public.copybox_queue_ai_job(p_order_id, 'make_previews', coalesce(v_mode, 'auto'), false,
                                       coalesce(nullif(trim(p_note), ''), '사장님 다시 만들기'));
  insert into public.card_proof_logs (order_id, customer_id, kind, body, actor)
  values (p_order_id, v_order.customer_id, 'request',
          '사장님 [다시 만들기 요청]' || coalesce(' · ' || nullif(trim(p_note), ''), ''), 'admin');
  return v_job;
end;
$$;
revoke all on function public.copybox_request_ai_redo(uuid, text) from public, anon;
grant execute on function public.copybox_request_ai_redo(uuid, text) to authenticated;

-- 8) 고객 확정 — AI 시안은 고른 한 장(variant)으로 확정하고 인쇄 PDF 작업을 쌓습니다 -------
drop function if exists public.copybox_confirm_card_proof(uuid);
drop function if exists public.copybox_confirm_card_proof(uuid, integer);
-- p_version: 고객이 고른 회차의 버전 (지난 회차에서 골라도 됨, 사장님이 보낸 회차만). 없으면 마지막으로 보낸 회차.
create or replace function public.copybox_confirm_card_proof(p_order_id uuid, p_variant integer default null, p_version integer default null)
returns public.card_proof_logs
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order  public.orders%rowtype;
  v_owner  uuid;
  v_proof  public.card_proof_logs%rowtype;
  v_log    public.card_proof_logs%rowtype;
  v_ver    integer;
  v_count  integer;
  v_ai     boolean;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception '주문을 찾을 수 없습니다.'; end if;
  select auth_user_id into v_owner from public.customers where id = v_order.customer_id;
  if v_owner is distinct from auth.uid() and not public.is_copybox_staff() then
    raise exception '본인 주문의 시안만 확정할 수 있습니다.';
  end if;
  if v_order.product <> 'card' then raise exception '명함 주문에서만 시안을 확정할 수 있습니다.'; end if;
  if v_order.proof_status = 'confirmed' then raise exception '이미 시안을 확정한 주문입니다.'; end if;
  if v_order.proof_status not in ('requested', 'revision_requested') then
    raise exception '사장님이 시안을 확인해 링크를 보낸 뒤에 확정할 수 있습니다.';
  end if;
  v_ai := public.copybox_is_ai_order(v_order.card_info);

  -- 고객이 고른 회차 (사장님이 보낸 회차만) — 안 정했으면 마지막으로 보낸 회차
  if p_version is not null then
    if not public.copybox_proof_version_sent(p_order_id, p_version) then
      raise exception '사장님이 보내 드린 시안 중에서 골라 주세요.';
    end if;
    v_ver := p_version;
  else
    select coalesce(max(version), 0) into v_ver from public.card_proof_logs where order_id = p_order_id and kind = 'approve';
    if v_ver = 0 then
      select coalesce(max(version), 0) into v_ver from public.card_proof_logs where order_id = p_order_id and kind = 'proof';
    end if;
  end if;
  select count(*) into v_count from public.card_proof_logs where order_id = p_order_id and kind = 'proof' and version = v_ver;
  if v_count = 0 then raise exception '아직 확인하실 시안이 없습니다.'; end if;
  if v_ai and v_count > 1 and p_variant is null then raise exception '마음에 드는 시안을 한 장 골라 주세요.'; end if;

  select * into v_proof from public.card_proof_logs
   where order_id = p_order_id and kind = 'proof' and version = v_ver
     and (p_variant is null or variant = p_variant)
   order by variant nulls first, created_at desc limit 1;
  if not found then raise exception '고른 시안을 찾지 못했어요. 새로고침 후 다시 골라 주세요.'; end if;

  insert into public.card_proof_logs
    (order_id, customer_id, kind, version, variant, body, proof_url, proof_file_name, proof_file_type, confirmed_proof_version, actor)
  values
    (p_order_id, v_order.customer_id, 'confirm', v_proof.version, v_proof.variant,
     '고객 시안 확정 (v' || coalesce(v_proof.version, 1) || coalesce(' · ' || v_proof.variant || '번', '') || ')',
     v_proof.proof_url, v_proof.proof_file_name, v_proof.proof_file_type,
     v_proof.version, 'customer')
  returning * into v_log;

  update public.orders
     set proof_status = 'confirmed',
         proof_confirmed_at = now(),
         proof_confirmed_version = v_proof.version,
         due_ship_date = (now() + interval '3 days')::date
   where id = p_order_id;

  if v_ai then
    -- 확정했으니 남은 시안 만들기 작업은 취소합니다.
    update public.ai_proof_jobs set status = 'canceled', finished_at = now()
     where order_id = p_order_id and kind = 'make_previews' and status in ('queued', 'claimed');
    perform public.copybox_queue_ai_job(p_order_id, 'make_print_pdf', null, false, null, v_proof.version, v_proof.variant);
  end if;
  return v_log;
end;
$$;
revoke all on function public.copybox_confirm_card_proof(uuid, integer, integer) from public, anon;
grant execute on function public.copybox_confirm_card_proof(uuid, integer, integer) to authenticated;

-- 9) 매장 PC 전용 (Worker가 서비스 키로만 부름) --------------------------------------
-- 새 작업 하나 가져가기 — 두 PC가 같은 작업을 가져가지 않게 잠그고, 오래 안 끝난 작업은 다시 내줍니다.
create or replace function public.copybox_pc_claim_job(p_agent text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_job   public.ai_proof_jobs%rowtype;
  v_order public.orders%rowtype;
  v_files jsonb;
  v_proof jsonb;
begin
  update public.pc_status set last_seen_at = now(), agent = left(coalesce(p_agent, ''), 80) where id = 1;

  -- 15분 넘게 안 끝난 작업은 다시 대기로 (3번 실패하면 실패 처리)
  update public.ai_proof_jobs
     set status = case when attempts >= 3 then 'failed' else 'queued' end,
         error = case when attempts >= 3 then 'PC 작업 시간 초과 3회' else error end,
         finished_at = case when attempts >= 3 then now() else finished_at end
   where status = 'claimed' and claimed_at < now() - interval '15 minutes';

  select * into v_job from public.ai_proof_jobs
   where status = 'queued'
   order by created_at
   for update skip locked
   limit 1;
  if not found then return null; end if;

  update public.ai_proof_jobs
     set status = 'claimed', claimed_at = now(), attempts = attempts + 1
   where id = v_job.id
   returning * into v_job;

  select * into v_order from public.orders where id = v_job.order_id;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', f.id, 'role', f.role, 'name', f.file_name, 'storage_path', f.storage_path
         ) order by f.role, f.sort_order), '[]'::jsonb)
    into v_files
    from public.order_files f
   where f.order_id = v_order.id and f.role in ('logo', 'sample') and f.storage_path is not null;

  if v_job.kind = 'make_print_pdf' then
    select jsonb_build_object('version', l.version, 'variant', l.variant, 'image', l.proof_url)
      into v_proof
      from public.card_proof_logs l
     where l.order_id = v_order.id and l.kind = 'proof'
       and l.version = v_job.chosen_version
       and (v_job.chosen_variant is null or l.variant = v_job.chosen_variant)
     limit 1;
  end if;

  -- 명함에 찍을 글자·판형·종이만 보냅니다 (주문자 이름·연락처·주소·결제 정보는 보내지 않음).
  return jsonb_build_object(
    'job_id', v_job.id,
    'type', v_job.kind,
    'mode', v_job.mode,
    'note', v_job.note,
    'attempt', v_job.attempts,
    'order', jsonb_build_object(
      'order_id', v_order.id,
      'order_number', v_order.order_number,
      'customer_id', v_order.customer_id,
      'product', v_order.product,
      'card_size', v_order.card_size,
      'card_paper', v_order.card_paper,
      'card_print', v_order.card_print,
      'card_qty', v_order.card_qty,
      'card_text', v_order.card_text,
      'card_info', v_order.card_info - 'proofSource'
    ),
    'files', v_files,
    'chosen', v_proof,
    -- 시안·인쇄 파일 공용 기준 (성원애드피아 접수 기준 · 로컬 AI 시안 공장과 같음)
    'print_spec', case when v_job.kind = 'make_print_pdf' then jsonb_build_object(
      'bleed_mm', 1,
      'icc', 'Japan Color 2001 Coated',
      'max_ink_percent', 240,
      'min_dpi', 300,
      'black_text', 'K100',
      'overprint', false,
      'outputs', jsonb_build_array(
        jsonb_build_object('variant', 'design', 'suffix', '_시안용.pdf', 'fonts', 'embedded'),
        jsonb_build_object('variant', 'print',  'suffix', '_인쇄용.pdf', 'fonts', 'outlined')
      )
    ) end
  );
end;
$$;

-- 흐린 시안 여러 장 올리기 → 새 버전(v1, v2 …)의 1번~N번, '사장님 확인 중'
create or replace function public.copybox_pc_add_previews(p_job_id uuid, p_previews jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_job   public.ai_proof_jobs%rowtype;
  v_order public.orders%rowtype;
  v_ver   integer;
  v_item  jsonb;
  v_n     integer := 0;
begin
  select * into v_job from public.ai_proof_jobs where id = p_job_id for update;
  if not found or v_job.status <> 'claimed' or v_job.kind <> 'make_previews' then
    raise exception '가져간 시안 작업이 아닙니다.';
  end if;
  if jsonb_typeof(p_previews) <> 'array' or jsonb_array_length(p_previews) not between 1 and 12 then
    raise exception '시안은 1~12장만 올릴 수 있어요.';
  end if;
  select * into v_order from public.orders where id = v_job.order_id for update;
  if v_order.proof_status = 'confirmed' then
    update public.ai_proof_jobs set status = 'canceled', finished_at = now() where id = p_job_id;
    return 0;
  end if;
  select coalesce(max(version), 0) + 1 into v_ver from public.card_proof_logs where order_id = v_order.id and kind = 'proof';

  for v_item in select * from jsonb_array_elements(p_previews) loop
    v_n := v_n + 1;
    if coalesce(v_item ->> 'image', '') !~ '^data:image/(png|jpeg|webp);base64,' then
      raise exception '시안 그림 형식이 맞지 않아요 (PNG·JPG·WEBP data URL).';
    end if;
    if length(v_item ->> 'image') > 600000 then raise exception '시안 그림이 너무 커요 (흐린 미리 보기만 올려 주세요).'; end if;
    insert into public.card_proof_logs
      (order_id, customer_id, kind, version, variant, body, proof_url, proof_file_name, proof_file_type, actor)
    values
      (v_order.id, v_order.customer_id, 'proof', v_ver, v_n,
       'PC 시안 v' || v_ver || '-' || v_n || ' (' || case v_job.mode when 'manual' then '직접 만들기' else '자동 시안' end || ' · 사장님 확인 대기)',
       v_item ->> 'image', left(coalesce(v_item ->> 'name', 'AI시안_v' || v_ver || '-' || v_n), 120), 'image', 'system');
  end loop;

  update public.orders set proof_status = 'pending_review' where id = v_order.id;
  update public.ai_proof_jobs set status = 'done', finished_at = now(), error = null where id = p_job_id;
  return v_n;
end;
$$;

-- 확정 파일 2개 기록 (파일은 Worker가 R2에 올린 뒤) — 사장님만 보이는 role = 'design'(시안용) · 'print'(인쇄용)
--   공용 기준: 확정하면 파일 2개를 늘 함께. 둘 다 와야 작업 완료. 인쇄용은 글자 전부 아웃라인(PC가 검사 후 outlined = true).
drop function if exists public.copybox_pc_add_print_file(uuid, text, text, bigint, integer);
create or replace function public.copybox_pc_add_print_files(p_job_id uuid, p_files jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_job    public.ai_proof_jobs%rowtype;
  v_order  public.orders%rowtype;
  v_item   jsonb;
  v_role   text;
  v_path   text;
  v_sort   integer;
  v_n      integer := 0;
begin
  select * into v_job from public.ai_proof_jobs where id = p_job_id for update;
  if not found or v_job.status <> 'claimed' or v_job.kind <> 'make_print_pdf' then
    raise exception '가져간 인쇄 PDF 작업이 아닙니다.';
  end if;
  if jsonb_typeof(p_files) <> 'array' or jsonb_array_length(p_files) <> 2
     or (select count(distinct x ->> 'variant') from jsonb_array_elements(p_files) x where x ->> 'variant' in ('design', 'print')) <> 2 then
    raise exception '시안용·인쇄용 파일 2개를 함께 올려 주세요.';
  end if;
  select * into v_order from public.orders where id = v_job.order_id;

  for v_item in select * from jsonb_array_elements(p_files) loop
    v_role := case v_item ->> 'variant' when 'print' then 'print' else 'design' end;
    v_path := v_item ->> 'storage_path';
    if v_path is null or v_path not like 'orders/' || v_order.customer_id || '/' || v_order.order_number || '/%' then
      raise exception '이 주문의 파일 경로가 아닙니다.';
    end if;
    if v_role = 'print' and coalesce((v_item ->> 'outlined')::boolean, false) is not true then
      raise exception '인쇄용 PDF는 글자를 전부 아웃라인으로 바꿔야 합니다.';
    end if;
    select coalesce(max(sort_order), 0) + 1 into v_sort from public.order_files where order_id = v_order.id and role = v_role;
    insert into public.order_files (order_id, customer_id, file_name, file_size, page_count, role, sort_order, storage_path)
    values (v_order.id, v_order.customer_id, left(v_item ->> 'file_name', 255), nullif(v_item ->> 'file_size', '')::bigint,
            nullif(coalesce(v_item ->> 'pages', '0')::integer, 0), v_role, v_sort, v_path);
    v_n := v_n + 1;
  end loop;

  update public.ai_proof_jobs set status = 'done', finished_at = now(), error = null where id = p_job_id;
  return v_n;
end;
$$;

create or replace function public.copybox_pc_fail_job(p_job_id uuid, p_error text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.ai_proof_jobs
     set status = case when attempts >= 3 then 'failed' else 'queued' end,
         error = left(coalesce(p_error, '알 수 없는 오류'), 500),
         finished_at = case when attempts >= 3 then now() else null end
   where id = p_job_id and status = 'claimed';
end;
$$;

-- PC 전용 함수는 서비스 키로만
revoke all on function public.copybox_pc_claim_job(text) from public, anon, authenticated;
revoke all on function public.copybox_pc_add_previews(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.copybox_pc_add_print_files(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.copybox_pc_fail_job(uuid, text) from public, anon, authenticated;
grant execute on function public.copybox_pc_claim_job(text) to service_role;
grant execute on function public.copybox_pc_add_previews(uuid, jsonb) to service_role;
grant execute on function public.copybox_pc_add_print_files(uuid, jsonb) to service_role;
grant execute on function public.copybox_pc_fail_job(uuid, text) to service_role;

-- 10) 시안 알림 메일 기록 (사장님 [고객에게 보내기] 때 Worker가 보낸 뒤 남김) -------------
create table if not exists public.notification_logs (
  id          uuid primary key default gen_random_uuid(),
  order_id    uuid not null references public.orders (id) on delete cascade,
  channel     text not null check (channel in ('email', 'alimtalk')),
  kind        text not null default 'proof_ready',
  ok          boolean not null,
  detail      text,
  created_at  timestamptz not null default now()
);
comment on table public.notification_logs is '고객 알림 기록 — 처음엔 메일, 나중에 카카오 알림톡. 사장님이 누를 때만 보냄(자동 발송 없음)';
alter table public.notification_logs enable row level security;
drop policy if exists "notification logs staff select" on public.notification_logs;
create policy "notification logs staff select" on public.notification_logs for select to authenticated using (public.is_copybox_staff());
revoke insert, update, delete on public.notification_logs from anon, authenticated;
