-- 카피박스 43차 DB 마이그레이션 — 손님이 시안을 기다릴 때 보는 진행 상태 (Supabase 운영 모드용)
--
--   · 3060이 시안을 만드는 동안 단계와 숫자만 보냅니다(POST /pc/jobs/progress). 이름·글자·그림은 오지 않습니다.
--   · 작업마다 마지막 것 하나만 남깁니다. 끝난 작업에 늦게 온 것과 번호(seq)가 작은 것은 버립니다.
--   · 확정한 시안이 고른 용지와 안 맞으면 손님이 다시 고르게 합니다(맨 아래).
--   · 앞에 기다리는 손님 수는 여기서 셉니다. 손님에게는 숫자만 나갑니다.
--
-- 적용 순서: … → 41차 → 42차 → 이 파일. 여러 번 실행해도 안전합니다.
-- 37차(copybox_job_order_open) 뒤라면 42차보다 먼저 실행해도 됩니다. Worker·홈페이지보다 먼저 실행합니다.

alter table public.ai_proof_jobs
  add column if not exists progress_seq   bigint,
  add column if not exists progress_step  text,
  add column if not exists progress_n     integer,
  add column if not exists progress_total integer,
  add column if not exists progress_eta   integer,
  add column if not exists progress_at    timestamptz;
alter table public.ai_proof_jobs drop constraint if exists ai_proof_jobs_progress_step_check;
alter table public.ai_proof_jobs add constraint ai_proof_jobs_progress_step_check
  check (progress_step is null or progress_step in ('received', 'wait', 'plan', 'draw', 'finish'));

-- 작업을 새로 가져가면 지난번 진행 상태를 비웁니다 (3060이 번호를 1부터 다시 세도 받게).
create or replace function public.copybox_reset_job_progress()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.progress_seq := null;
  new.progress_step := null;
  new.progress_n := null;
  new.progress_total := null;
  new.progress_eta := null;
  new.progress_at := null;
  return new;
end;
$$;
revoke all on function public.copybox_reset_job_progress() from public, anon, authenticated;
drop trigger if exists ai_proof_jobs_reset_progress on public.ai_proof_jobs;
create trigger ai_proof_jobs_reset_progress before update of status on public.ai_proof_jobs
  for each row when (old.status is distinct from new.status) execute function public.copybox_reset_job_progress();

-- 3060 → 진행 상태 (Worker가 서비스 키로만 부릅니다). 저장했으면 true, 버렸으면 false
create or replace function public.copybox_pc_set_progress(
  p_job_id uuid, p_order_number text, p_seq bigint, p_step text, p_n integer, p_total integer, p_eta integer
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  -- 시안을 만드는 동안에는 새 작업을 물으러 오지 않으므로, 이 소식으로 PC가 켜져 있는 것을 압니다.
  update public.pc_status set last_seen_at = now() where id = 1;
  update public.ai_proof_jobs j
     set progress_seq = p_seq, progress_step = p_step, progress_n = p_n,
         progress_total = p_total, progress_eta = p_eta, progress_at = now()
    from public.orders o
   where j.id = p_job_id and o.id = j.order_id and o.order_number = p_order_number
     and j.kind = 'make_previews' and j.status = 'claimed'
     and (j.progress_seq is null or j.progress_seq < p_seq);
  return found;
end;
$$;
revoke all on function public.copybox_pc_set_progress(uuid, text, bigint, text, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.copybox_pc_set_progress(uuid, text, bigint, text, integer, integer, integer) to service_role;

-- 손님 → 내 주문의 마지막 시안 작업이 어디까지 됐는지 (비회원 조회로 연 주문도). 볼 수 없는 주문이면 null
create or replace function public.copybox_proof_progress(p_order_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_job      public.ai_proof_jobs%rowtype;
  v_customer uuid;
  v_ahead    integer := 0;
begin
  select o.customer_id into v_customer
    from public.orders o
    join public.customers c on c.id = o.customer_id
   where o.id = p_order_id
     and (
       c.auth_user_id = auth.uid()
       or public.is_copybox_staff()
       or exists (select 1 from public.order_guest_access g
                   where g.order_id = o.id and g.auth_user_id = auth.uid() and g.expires_at > now())
     );
  if not found then return null; end if;

  select * into v_job from public.ai_proof_jobs
   where order_id = p_order_id and kind = 'make_previews'
   order by created_at desc limit 1;
  if not found then return null; end if;

  if v_job.status = 'queued' then
    -- 3060이 가져가는 차례(만든 순서)와 같게, 내 앞의 다른 손님만
    select count(distinct o.customer_id) into v_ahead
      from public.ai_proof_jobs j
      join public.orders o on o.id = j.order_id
     where o.customer_id <> v_customer
       and (j.status = 'claimed'
            or (j.status = 'queued' and j.created_at < v_job.created_at and public.copybox_job_order_open(j.order_id)));
  end if;

  return jsonb_build_object(
    'job_id', v_job.id,
    'status', v_job.status,
    'step', v_job.progress_step,
    'n', v_job.progress_n,
    'total', v_job.progress_total,
    'eta_sec', v_job.progress_eta,
    -- 손님 기기의 시계가 틀려도 맞게, 지난 시간은 서버가 셉니다.
    'age_sec', floor(extract(epoch from now() - coalesce(v_job.progress_at, v_job.claimed_at, v_job.created_at)))::integer,
    'ahead', v_ahead
  );
end;
$$;
revoke all on function public.copybox_proof_progress(uuid) from public, anon;
grant execute on function public.copybox_proof_progress(uuid) to authenticated;

-- 용지와 시안이 안 맞으면 손님이 다시 고르게 --------------------------------------------------
--   3060이 확정 파일을 만들다가 고른 용지에 맞지 않는 시안이면(넓은 색 면 등) 이유와 함께 돌려보냅니다.
--   같은 시안으로 다시 해도 똑같으므로 세 번 되풀이하지 않고, 확정을 풀어 손님이 다른 시안을 고르게 합니다.
--   손님 잘못이 아니므로 시안 횟수를 한 번 돌려줍니다.
alter table public.card_proof_logs drop constraint if exists card_proof_logs_kind_check;
alter table public.card_proof_logs
  add constraint card_proof_logs_kind_check
  check (kind in ('note', 'request', 'proof', 'approve', 'revision', 'confirm', 'final', 'repick'));

-- 확정을 풀었으면 true. 시안 만들기 작업이거나 이미 인쇄를 시작한 주문이면 아무것도 안 하고 false
create or replace function public.copybox_pc_paper_mismatch(p_job_id uuid, p_error text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_job   public.ai_proof_jobs%rowtype;
begin
  -- 다른 함수와 같은 차례(주문 → 작업)로 잠급니다.
  select o.* into v_order from public.orders o
    join public.ai_proof_jobs j on j.order_id = o.id
   where j.id = p_job_id for update of o;
  if not found then return false; end if;
  select * into v_job from public.ai_proof_jobs
   where id = p_job_id and kind = 'make_print_pdf' and status = 'claimed' for update;
  if not found or v_order.proof_status <> 'confirmed'
     or v_order.status in ('printing', 'done', 'shipped', 'delivered', 'canceled') then
    return false;
  end if;

  update public.ai_proof_jobs
     set status = 'failed', finished_at = now(), error = left(coalesce(nullif(trim(p_error), ''), '용지와 시안이 안 맞음'), 500)
   where id = p_job_id;
  update public.orders
     set proof_status = 'requested', proof_confirmed_at = null, proof_confirmed_version = null, due_ship_date = null,
         ai_credits_used = greatest(ai_credits_used - 1, 0)
   where id = v_order.id;
  -- 3060이 보낸 이유는 손님에게 보이지 않습니다. version·variant 는 다시 못 고르게 할 시안
  insert into public.card_proof_logs (order_id, customer_id, kind, version, variant, body, actor)
  values (v_order.id, v_order.customer_id, 'repick', v_job.chosen_version, v_job.chosen_variant,
          '고른 용지에 맞지 않아 시안을 다시 고름', 'system');
  return true;
end;
$$;
revoke all on function public.copybox_pc_paper_mismatch(uuid, text) from public, anon, authenticated;
grant execute on function public.copybox_pc_paper_mismatch(uuid, text) to service_role;

-- 3060이 모르는 용지 — 다시 해도, 다른 시안을 골라도 풀리지 않으므로 바로 멈추고 관리 화면에 이유를 보입니다.
create or replace function public.copybox_pc_stop_job(p_job_id uuid, p_error text)
returns void
language sql
security definer
set search_path = public
as $$
  update public.ai_proof_jobs
     set status = 'failed', finished_at = now(), error = left(coalesce(nullif(trim(p_error), ''), '알 수 없는 용지'), 500)
   where id = p_job_id and status = 'claimed';
$$;
revoke all on function public.copybox_pc_stop_job(uuid, text) from public, anon, authenticated;
grant execute on function public.copybox_pc_stop_job(uuid, text) to service_role;

-- 용지와 안 맞아 풀린 시안은 다시 확정하지 못합니다 (화면을 거치지 않아도). 되풀이해 시안 횟수를 돌려받는 것도 막습니다.
create or replace function public.copybox_block_mismatch_confirm()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from public.card_proof_logs
              where order_id = new.order_id and kind = 'repick'
                and version is not distinct from new.version and variant is not distinct from new.variant) then
    raise exception '고르신 용지에 맞지 않는 시안이에요. 다른 시안을 골라 주세요.';
  end if;
  return new;
end;
$$;
revoke all on function public.copybox_block_mismatch_confirm() from public, anon, authenticated;
drop trigger if exists card_proof_logs_block_mismatch on public.card_proof_logs;
create trigger card_proof_logs_block_mismatch before insert on public.card_proof_logs
  for each row when (new.kind = 'confirm') execute function public.copybox_block_mismatch_confirm();
