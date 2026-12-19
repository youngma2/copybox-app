-- 카피박스 9차 DB 마이그레이션 — 3060(로컬 AI) 연결 형식 맞추기 (Supabase 운영 모드용)
--
--   영민님 승인(2026-12-18 23:47 "진행", 12-19 "실행") — work-log 06_카피박스/2026-12-18_3060연결_질문답변.md
--   3060 연결 형식: work-log 03_3060_로컬AI/카피박스_작업형식.md (3060 0.16.91)
--
--   ① 작업에 손님번호(customers.id)·주문자 이름·연락처를 같이 보냄 → 3060이 손님 폴더·장부를 손님번호로 맞춤
--   ② 확정 PDF(시안용·인쇄용)는 카피박스에 올리지 않음 (12-18 영민님: 확정 파일은 3060 안에만)
--      → 3060은 확정이 끝나면 확정 그림(워터마크) 한 장만 올리고(type 'ready'),
--        영민님이 3060에서 [접수함]을 누르면 상태만 보냄 (/pc/jobs/status → orders.pc_received_at)
--   ③ 시안 그림은 DB(data URL)가 아니라 R2에 두고 DB엔 주소(image_key)만 → DB 무료 500MB 아낌
--   ④ 14일 정리 — 3060(0.16.92)의 '안 고른 시안 14일 뒤 정리'와 같게:
--      손님이 고르지 않은 시안 그림은 그 주문의 마지막 시안 활동 14일 뒤 R2에서 지움.
--      고른 시안·확정 그림은 남김(다시 주문 원본). [보관] 체크한 시안은 지우지 않음. 탈퇴하면 [보관] 빼고 모두 지움.
--
-- 적용 순서: schema.sql → batch4 → … → batch8 → 이 파일. 여러 번 실행해도 안전합니다.

-- 1) 컬럼 ----------------------------------------------------------------------
alter table public.card_proof_logs add column if not exists image_key text;
alter table public.card_proof_logs add column if not exists back_key text;
alter table public.card_proof_logs add column if not exists meta jsonb;
alter table public.card_proof_logs add column if not exists image_purged_at timestamptz;
comment on column public.card_proof_logs.image_key is '3060 시안 그림(앞면) R2 경로 proofs/{손님 id}/{주문번호}/… — 화면은 Worker 서명 주소로 봄';
comment on column public.card_proof_logs.back_key is '3060 시안 그림(뒷면) R2 경로 (단면이면 null)';
comment on column public.card_proof_logs.meta is '3060 시안 정보 — draft(묶음:시안)·layout·marks(가짜 글자 자리)·fake·labels·sides·orient·w·h·round';
comment on column public.card_proof_logs.image_purged_at is 'R2 시안 그림을 지운 시각 (14일 정리·탈퇴)';

alter table public.card_proof_logs drop constraint if exists card_proof_logs_kind_check;
alter table public.card_proof_logs
  add constraint card_proof_logs_kind_check
  check (kind in ('note', 'request', 'proof', 'approve', 'revision', 'confirm', 'final'));
comment on column public.card_proof_logs.kind is
  'note 메모 / request 제작 요청 / proof 시안 / approve 사장님 확인 / revision 다시 받기 / confirm 고객 확정 / final 3060 확정 그림(진짜 정보, 워터마크)';

create index if not exists card_proof_logs_image_idx on public.card_proof_logs (order_id) where image_key is not null;

alter table public.orders add column if not exists pc_ready_at timestamptz;
alter table public.orders add column if not exists pc_received_at timestamptz;
comment on column public.orders.pc_ready_at is '3060이 확정 파일(시안용·인쇄소 접수용 PDF)을 3060 안에 다 만든 시각 — 파일은 카피박스에 없음';
comment on column public.orders.pc_received_at is '영민님이 3060에서 [접수함](인쇄소 접수)을 누른 시각';

-- 새 주문에서 손님이 3060 시각을 미리 넣지 못하게 비웁니다.
create or replace function public.copybox_reset_pc_times()
returns trigger language plpgsql as $$
begin
  new.pc_ready_at := null;
  new.pc_received_at := null;
  return new;
end;
$$;
drop trigger if exists orders_reset_pc_times on public.orders;
create trigger orders_reset_pc_times before insert on public.orders
  for each row execute function public.copybox_reset_pc_times();

-- 2) PC가 확정 PDF를 올리던 함수는 더 이상 쓰지 않음 ---------------------------------
drop function if exists public.copybox_pc_add_print_files(uuid, jsonb);
drop function if exists public.copybox_pc_add_print_file(uuid, text, text, bigint, integer);

-- 3) 새 작업 가져가기 — 손님번호·이름·연락처 + 고른 시안 정보 ----------------------------
--    모양을 3060 형식으로 바꾸는 일은 Worker(worker/src/pc-format.ts)가 합니다.
drop function if exists public.copybox_pc_claim_job(text);
create or replace function public.copybox_pc_claim_job(p_agent text, p_peek boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_job      public.ai_proof_jobs%rowtype;
  v_order    public.orders%rowtype;
  v_customer public.customers%rowtype;
  v_files    jsonb;
  v_chosen   jsonb;
  v_queued   integer;
begin
  update public.pc_status set last_seen_at = now(), agent = left(coalesce(p_agent, ''), 80) where id = 1;

  -- 연결 시험(peek): 작업을 가져가지 않고 있는지만 알려 줌
  if p_peek then
    select count(*) into v_queued from public.ai_proof_jobs where status = 'queued';
    select * into v_job from public.ai_proof_jobs where status = 'queued' order by created_at limit 1;
    if not found then return jsonb_build_object('peek', true, 'queued', 0); end if;
    select * into v_order from public.orders where id = v_job.order_id;
    return jsonb_build_object('peek', true, 'queued', v_queued,
                              'job_id', v_job.id, 'type', v_job.kind, 'order_number', v_order.order_number);
  end if;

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
  select * into v_customer from public.customers where id = v_order.customer_id;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', f.id, 'role', f.role, 'name', f.file_name, 'size', f.file_size, 'storage_path', f.storage_path
         ) order by f.role, f.sort_order), '[]'::jsonb)
    into v_files
    from public.order_files f
   where f.order_id = v_order.id and f.role in ('logo', 'sample') and f.storage_path is not null;

  if v_job.kind = 'make_print_pdf' then
    select jsonb_build_object('version', l.version, 'variant', l.variant, 'draft', l.meta ->> 'draft')
      into v_chosen
      from public.card_proof_logs l
     where l.order_id = v_order.id and l.kind = 'proof'
       and l.version = v_job.chosen_version
       and (v_job.chosen_variant is null or l.variant = v_job.chosen_variant)
     limit 1;
  end if;

  return jsonb_build_object(
    'job_id', v_job.id,
    'kind', v_job.kind,
    'mode', v_job.mode,
    'note', v_job.note,
    'attempt', v_job.attempts,
    'round', (select count(*) from public.ai_proof_jobs j
               where j.order_id = v_order.id and j.kind = 'make_previews' and j.created_at <= v_job.created_at
                 and j.status <> 'canceled'),
    -- ① 손님번호로 3060 폴더·장부를 맞춤 (12-18 영민님). 이름·연락처는 보기용.
    'customer', jsonb_build_object('id', v_customer.id, 'name', v_customer.name, 'phone', v_customer.phone),
    'order', jsonb_build_object(
      'order_id', v_order.id,
      'order_number', v_order.order_number,
      'card_size', v_order.card_size,
      'card_paper', v_order.card_paper,
      'card_print', v_order.card_print,
      'card_qty', v_order.card_qty,
      'card_text', v_order.card_text,
      'card_info', coalesce(v_order.card_info, '{}'::jsonb) - 'proofSource'
    ),
    'files', v_files,
    'chosen', v_chosen
  );
end;
$$;

-- 4) 시안 그림 기록 — 그림은 Worker가 R2에 올린 뒤 주소(image_key)만 받습니다 ----------------
drop function if exists public.copybox_pc_add_previews(uuid, jsonb);
create or replace function public.copybox_pc_add_previews(p_job_id uuid, p_drafts jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_job    public.ai_proof_jobs%rowtype;
  v_order  public.orders%rowtype;
  v_prefix text;
  v_ver    integer;
  v_item   jsonb;
  v_n      integer := 0;
begin
  select * into v_job from public.ai_proof_jobs where id = p_job_id for update;
  if not found or v_job.status <> 'claimed' or v_job.kind <> 'make_previews' then
    raise exception '가져간 시안 작업이 아닙니다.';
  end if;
  if jsonb_typeof(p_drafts) <> 'array' or jsonb_array_length(p_drafts) not between 1 and 12 then
    raise exception '시안은 1~12장만 올릴 수 있어요.';
  end if;
  select * into v_order from public.orders where id = v_job.order_id for update;
  if v_order.proof_status = 'confirmed' then
    update public.ai_proof_jobs set status = 'canceled', finished_at = now() where id = p_job_id;
    return 0;
  end if;
  v_prefix := 'proofs/' || v_order.customer_id || '/' || v_order.order_number || '/';
  select coalesce(max(version), 0) + 1 into v_ver from public.card_proof_logs where order_id = v_order.id and kind = 'proof';

  for v_item in select * from jsonb_array_elements(p_drafts) loop
    v_n := v_n + 1;
    if coalesce(v_item ->> 'image_key', '') not like v_prefix || '%' or (v_item ->> 'image_key') like '%..%' or coalesce(v_item ->> 'back_key', '') like '%..%'
       or (v_item ->> 'back_key' is not null and (v_item ->> 'back_key') not like v_prefix || '%') then
      raise exception '이 주문의 시안 그림 경로가 아닙니다.';
    end if;
    insert into public.card_proof_logs
      (order_id, customer_id, kind, version, variant, body, proof_url, proof_file_name, proof_file_type,
       image_key, back_key, meta, actor)
    values
      (v_order.id, v_order.customer_id, 'proof', v_ver, v_n,
       'PC 시안 v' || v_ver || '-' || v_n || ' (' || case v_job.mode when 'manual' then '직접 만들기' else '자동 시안' end || ' · 사장님 확인 대기)',
       null, left(coalesce(v_item ->> 'name', 'AI시안_v' || v_ver || '-' || v_n), 120), 'image',
       v_item ->> 'image_key', v_item ->> 'back_key', v_item -> 'meta', 'system');
  end loop;

  update public.orders set proof_status = 'pending_review' where id = v_order.id;
  update public.ai_proof_jobs set status = 'done', finished_at = now(), error = null where id = p_job_id;
  return v_n;
end;
$$;

-- 5) 확정 끝(type 'ready') — 3060 안에 PDF 2개가 생김. 카피박스엔 확정 그림 한 장만 -----------
create or replace function public.copybox_pc_add_ready(p_job_id uuid, p_item jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_job    public.ai_proof_jobs%rowtype;
  v_order  public.orders%rowtype;
  v_prefix text;
begin
  select * into v_job from public.ai_proof_jobs where id = p_job_id for update;
  if not found or v_job.status <> 'claimed' or v_job.kind <> 'make_print_pdf' then
    raise exception '가져간 확정 작업이 아닙니다.';
  end if;
  select * into v_order from public.orders where id = v_job.order_id for update;
  v_prefix := 'proofs/' || v_order.customer_id || '/' || v_order.order_number || '/';
  if coalesce(p_item ->> 'image_key', '') not like v_prefix || '%' or (p_item ->> 'image_key') like '%..%' or coalesce(p_item ->> 'back_key', '') like '%..%'
     or (p_item ->> 'back_key' is not null and (p_item ->> 'back_key') not like v_prefix || '%') then
    raise exception '이 주문의 시안 그림 경로가 아닙니다.';
  end if;
  insert into public.card_proof_logs
    (order_id, customer_id, kind, version, variant, body, proof_file_name, proof_file_type, image_key, back_key, meta, actor)
  values
    (v_order.id, v_order.customer_id, 'final', v_job.chosen_version, v_job.chosen_variant,
     '확정 시안 준비 끝',
     left(coalesce(p_item ->> 'name', '확정시안'), 120), 'image',
     p_item ->> 'image_key', p_item ->> 'back_key', p_item -> 'meta', 'system');
  update public.orders set pc_ready_at = now() where id = v_order.id;
  update public.ai_proof_jobs set status = 'done', finished_at = now(), error = null where id = p_job_id;
  return 1;
end;
$$;

-- 6) 3060 [접수함] — 상태만 받음 (파일은 받지 않음) -----------------------------------
create or replace function public.copybox_pc_set_status(p_order_number text, p_status text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
begin
  if p_status is distinct from 'received' then raise exception '지원하지 않는 상태예요 (received만).'; end if;
  select * into v_order from public.orders where order_number = p_order_number for update;
  if not found then raise exception '주문을 찾을 수 없습니다.'; end if;
  if v_order.proof_status is distinct from 'confirmed' then raise exception '고객이 시안을 확정한 주문만 접수할 수 있어요.'; end if;
  -- 여러 번 눌러도 처음 시각을 남김
  update public.orders set pc_received_at = coalesce(pc_received_at, now()) where id = v_order.id;
  return true;
end;
$$;

-- 6-1) 탈퇴하면 기다리던 3060 작업은 취소 (이름·번호 지운 손님 작업이 3060에 가지 않게)
create or replace function public.copybox_cancel_jobs_on_withdraw()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.deleted_at is not null and old.deleted_at is null then
    update public.ai_proof_jobs j set status = 'canceled', finished_at = now()
      from public.orders o
     where o.id = j.order_id and o.customer_id = new.id and j.status in ('queued', 'claimed');
  end if;
  return new;
end;
$$;
drop trigger if exists customers_cancel_jobs_on_withdraw on public.customers;
create trigger customers_cancel_jobs_on_withdraw after update of deleted_at on public.customers
  for each row execute function public.copybox_cancel_jobs_on_withdraw();
revoke all on function public.copybox_cancel_jobs_on_withdraw() from public, anon, authenticated;

-- 7) 14일 정리 — 3060과 같은 규칙 (Worker cron 이 서비스 키로만 부릅니다) -----------------
create or replace function public.copybox_purge_due_proof_images()
returns table (log_id uuid, image_key text, back_key text)
language sql
security definer
set search_path = public
as $$
  select l.id, l.image_key, l.back_key
  from public.card_proof_logs l
  join public.customers c on c.id = l.customer_id
  where l.image_key is not null
    and l.image_purged_at is null
    and not l.retain                                -- [보관] 체크한 시안은 지우지 않음
    and (
      c.deleted_at is not null                      -- 탈퇴: [보관] 빼고 모두
      or (
        l.kind = 'proof'
        -- 고른 시안(확정한 것)은 남김 — 다시 주문 원본
        and not exists (
          select 1 from public.card_proof_logs k
          where k.order_id = l.order_id and k.kind = 'confirm'
            and k.version = l.version and coalesce(k.variant, 1) = coalesce(l.variant, 1)
        )
        -- 그 주문의 마지막 시안 활동(시안·확인·다시 받기·확정) 14일 뒤
        and (select max(a.created_at) from public.card_proof_logs a where a.order_id = l.order_id)
            < now() - interval '14 days'
      )
    )
  limit 500;
$$;

create or replace function public.copybox_mark_proof_image_purged(p_log_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.card_proof_logs set image_key = null, back_key = null, image_purged_at = now() where id = p_log_id;
$$;

-- 8) 권한 — PC·정리 함수는 서비스 키로만 ------------------------------------------------
revoke all on function public.copybox_pc_claim_job(text, boolean) from public, anon, authenticated;
revoke all on function public.copybox_pc_add_previews(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.copybox_pc_add_ready(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.copybox_pc_set_status(text, text) from public, anon, authenticated;
revoke all on function public.copybox_purge_due_proof_images() from public, anon, authenticated;
revoke all on function public.copybox_mark_proof_image_purged(uuid) from public, anon, authenticated;
grant execute on function public.copybox_pc_claim_job(text, boolean) to service_role;
grant execute on function public.copybox_pc_add_previews(uuid, jsonb) to service_role;
grant execute on function public.copybox_pc_add_ready(uuid, jsonb) to service_role;
grant execute on function public.copybox_pc_set_status(text, text) to service_role;
grant execute on function public.copybox_purge_due_proof_images() to service_role;
grant execute on function public.copybox_mark_proof_image_purged(uuid) to service_role;
