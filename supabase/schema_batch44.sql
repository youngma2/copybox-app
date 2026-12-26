-- 카피박스 44차 — [접수]와 주문 취소 (2026-12-26 영민님)
--
-- 사장님이 [접수]를 눌러야(status received → printing) 인쇄 파일이 나옵니다.
--   · 접수 전: 손님이 바로 취소할 수 있습니다. 시안을 확정했어도 됩니다.
--   · 접수 뒤: 손님은 [취소 요청]만 보낼 수 있고, 사장님이 받아 줄지 거절할지 고릅니다.
--   · 카피박스 잘못(fault)과 제작 거절(rejected)은 접수 뒤에도 사장님이 취소할 수 있습니다.
-- 앱의 같은 규칙: src/lib/cancel.ts · 실제 취소와 환불은 Worker /orders/cancel 이 합니다.
--
-- schema_batch43.sql 다음에 실행 (여러 번 실행해도 안전). Worker·홈페이지 배포보다 먼저 실행합니다.
-- 8차·9차·37차·43차를 다시 실행하면 이 파일도 다시 실행합니다.

alter table public.orders add column if not exists accepted_at timestamptz;
alter table public.orders add column if not exists cancel_reason text;
alter table public.orders add column if not exists cancel_requested_at timestamptz;
alter table public.orders add column if not exists cancel_request text;
alter table public.orders add column if not exists cancel_refused_at timestamptz;
alter table public.orders add column if not exists cancel_refusal text;
alter table public.orders drop constraint if exists orders_cancel_reason_check;
alter table public.orders add constraint orders_cancel_reason_check
  check (cancel_reason in ('change_mind', 'requested', 'rejected', 'fault'));
comment on column public.orders.accepted_at is '사장님이 [접수]를 누른 시각 — 이때부터 인쇄 파일이 나오고 손님이 바로 취소할 수 없음';
comment on column public.orders.cancel_reason is '취소 이유 — change_mind 손님(접수 전) / requested 손님 요청을 받아 줌 / rejected 제작 거절 / fault 카피박스 잘못';
comment on column public.orders.cancel_requested_at is '접수 뒤 손님이 [취소 요청]을 보낸 시각 (주문마다 한 번)';
comment on column public.orders.cancel_refused_at is '사장님이 취소 요청을 거절한 시각';

-- 이미 인쇄를 시작한 주문
alter table public.orders disable trigger user;
update public.orders o
   set accepted_at = coalesce((select min(h.created_at) from public.order_status_history h
                                where h.order_id = o.id and h.to_status in ('printing', 'done', 'shipped', 'delivered')), o.updated_at)
 where o.accepted_at is null and o.status in ('printing', 'done', 'shipped', 'delivered');
alter table public.orders enable trigger user;

-- 1) 손님이 바로 취소할 수 있는지 — null 이면 됨, 아니면 손님에게 보일 이유. 규칙을 바꾸면 여기와 앱 cancelBlock 만 고칩니다.
create or replace function public.copybox_cancel_block(p_order_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when o.id is null then '주문을 찾을 수 없어요.'
    when o.status = 'canceled' then '이미 취소한 주문이에요.'
    when o.accepted_at is not null then '접수한 주문이라 바로 취소할 수 없어요. 취소 요청을 보내 주세요.'
  end
  from (select 1) one left join public.orders o on o.id = p_order_id;
$$;
revoke all on function public.copybox_cancel_block(uuid) from public, anon, authenticated;
grant execute on function public.copybox_cancel_block(uuid) to service_role;

-- 2) 접수·취소 규칙 --------------------------------------------------------------------------
create or replace function public.copybox_accept_reset()
returns trigger language plpgsql as $$
begin
  new.accepted_at := null;
  new.cancel_reason := null;
  new.cancel_requested_at := null;
  new.cancel_request := null;
  new.cancel_refused_at := null;
  new.cancel_refusal := null;
  return new;
end;
$$;
drop trigger if exists orders_accept_reset on public.orders;
create trigger orders_accept_reset before insert on public.orders
  for each row execute function public.copybox_accept_reset();

create or replace function public.copybox_accept_guard()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_accepts constant text[] := array['printing', 'done', 'shipped', 'delivered'];
begin
  -- 3060이 용지가 안 맞아 돌려보낸 주문만 접수 전으로 되돌립니다 (copybox_pc_paper_mismatch)
  if current_setting('copybox.unaccept', true) = new.id::text then
    new.accepted_at := null;
    new.cancel_requested_at := null;
    new.cancel_request := null;
    new.cancel_refused_at := null;
    new.cancel_refusal := null;
    return new;
  end if;

  new.accepted_at := old.accepted_at;
  if old.status = 'canceled' and new.status = any (v_accepts) then
    raise exception '취소한 주문은 접수할 수 없어요.';
  end if;
  if old.accepted_at is not null and new.status = 'received' then
    raise exception '접수한 주문은 접수 전으로 되돌릴 수 없어요.';
  end if;
  if old.accepted_at is null and new.status = any (v_accepts) then
    new.accepted_at := now();
  end if;

  if new.status = 'canceled' and old.status <> 'canceled' and old.accepted_at is not null then
    if coalesce(new.cancel_reason, '') not in ('requested', 'rejected', 'fault') then
      raise exception '접수한 주문이라 바로 취소할 수 없어요. 취소 요청을 보내 주세요.';
    end if;
    if new.cancel_reason = 'requested' and (old.cancel_requested_at is null or old.cancel_refused_at is not null) then
      raise exception '기다리는 취소 요청이 없어요.';
    end if;
  end if;

  if new.info_purged_at is not null then
    new.cancel_request := null;
    new.cancel_refusal := null;
  end if;
  return new;
end;
$$;
drop trigger if exists orders_accept_guard on public.orders;
create trigger orders_accept_guard before update on public.orders
  for each row execute function public.copybox_accept_guard();

-- 3) 3060 확정 작업(인쇄 파일 만들기)은 손님이 확정할 때가 아니라 [접수]할 때 맡깁니다 ------------------
do $$
declare
  v_def  text := pg_get_functiondef('public.copybox_confirm_card_proof(uuid, integer, integer)'::regprocedure);
  v_line text := 'perform public.copybox_queue_ai_job(p_order_id, ''make_print_pdf'', null, false, null, v_proof.version, v_proof.variant);';
begin
  if position('make_print_pdf' in v_def) = 0 then return; end if;
  if position(v_line in v_def) = 0 then raise exception 'copybox_confirm_card_proof 의 확정 작업 줄을 찾지 못했어요.'; end if;
  execute replace(v_def, v_line, '');
end;
$$;

create or replace function public.copybox_accept_queue_print()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_log public.card_proof_logs%rowtype;
begin
  select * into v_log from public.card_proof_logs
   where order_id = new.id and kind = 'confirm' order by created_at desc limit 1;
  if found then
    perform public.copybox_queue_ai_job(new.id, 'make_print_pdf', null, false, null, v_log.version, v_log.variant);
  end if;
  return null;
end;
$$;
drop trigger if exists orders_accept_queue_print on public.orders;
create trigger orders_accept_queue_print after update on public.orders
  for each row when (
    old.accepted_at is null and new.accepted_at is not null
    and new.product = 'card' and new.proof_status = 'confirmed' and public.copybox_is_ai_order(new.card_info)
  ) execute function public.copybox_accept_queue_print();

-- 용지와 시안이 안 맞으면 (43차와 같고, 접수한 뒤에 오므로 접수도 풉니다. 인쇄 파일은 아직 안 나왔습니다)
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
  if not found or v_order.proof_status <> 'confirmed' or v_order.status not in ('received', 'printing') then
    return false;
  end if;

  update public.ai_proof_jobs
     set status = 'failed', finished_at = now(), error = left(coalesce(nullif(trim(p_error), ''), '용지와 시안이 안 맞음'), 500)
   where id = p_job_id;
  perform set_config('copybox.unaccept', v_order.id::text, true);
  update public.orders
     set status = 'received', proof_status = 'requested', proof_confirmed_at = null, proof_confirmed_version = null, due_ship_date = null,
         ai_credits_used = greatest(ai_credits_used - 1, 0)
   where id = v_order.id;
  perform set_config('copybox.unaccept', '', true);
  -- 3060이 보낸 이유는 손님에게 보이지 않습니다. version·variant 는 다시 못 고르게 할 시안
  insert into public.card_proof_logs (order_id, customer_id, kind, version, variant, body, actor)
  values (v_order.id, v_order.customer_id, 'repick', v_job.chosen_version, v_job.chosen_variant,
          '고른 용지에 맞지 않아 시안을 다시 고름', 'system');
  return true;
end;
$$;
revoke all on function public.copybox_pc_paper_mismatch(uuid, text) from public, anon, authenticated;
grant execute on function public.copybox_pc_paper_mismatch(uuid, text) to service_role;

-- 4) 접수 뒤 취소 요청 — 손님은 주문마다 한 번, 사장님은 거절 (받아 주기는 Worker /orders/cancel, reason 'requested') ----
create or replace function public.copybox_request_cancel(p_order_id uuid, p_body text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
begin
  select * into v_order from public.orders where id = p_order_id and public.copybox_can_open_order(id) for update;
  if not found then raise exception '본인 주문만 취소를 요청할 수 있어요.'; end if;
  if v_order.status = 'canceled' then raise exception '이미 취소한 주문이에요.'; end if;
  if v_order.accepted_at is null then raise exception '아직 접수 전이라 바로 취소할 수 있어요.'; end if;
  if v_order.status not in ('printing', 'done') then raise exception '이미 보낸 주문이에요. 문의에 남겨 주세요.'; end if;
  if v_order.cancel_requested_at is not null then raise exception '취소 요청은 한 번만 보낼 수 있어요. 문의에 남겨 주세요.'; end if;
  if coalesce(trim(p_body), '') = '' then raise exception '취소하시려는 이유를 적어 주세요.'; end if;
  update public.orders set cancel_requested_at = now(), cancel_request = left(trim(p_body), 300) where id = p_order_id;
end;
$$;

create or replace function public.copybox_refuse_cancel(p_order_id uuid, p_body text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_copybox_staff() then raise exception '사장님만 답할 수 있어요.'; end if;
  update public.orders set cancel_refused_at = now(), cancel_refusal = nullif(left(trim(coalesce(p_body, '')), 300), '')
   where id = p_order_id and status <> 'canceled' and cancel_requested_at is not null and cancel_refused_at is null;
  if not found then raise exception '기다리는 취소 요청이 없어요.'; end if;
end;
$$;
revoke all on function public.copybox_request_cancel(uuid, text) from public, anon;
revoke all on function public.copybox_refuse_cancel(uuid, text) from public, anon;
revoke all on function public.copybox_accept_queue_print() from public, anon, authenticated;
grant execute on function public.copybox_request_cancel(uuid, text) to authenticated;
grant execute on function public.copybox_refuse_cancel(uuid, text) to authenticated;

-- 5) 탈퇴하면 취소 요청 글도 지웁니다 (보관 기간이 끝난 주문은 위 copybox_accept_guard 가 지움)
create or replace function public.copybox_cancel_notes_drop()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.orders set cancel_request = null, cancel_refusal = null
   where customer_id = new.id and (cancel_request is not null or cancel_refusal is not null);
  return null;
end;
$$;
revoke all on function public.copybox_cancel_notes_drop() from public, anon, authenticated;
drop trigger if exists customers_cancel_notes_drop on public.customers;
create trigger customers_cancel_notes_drop after update of deleted_at on public.customers
  for each row when (old.deleted_at is null and new.deleted_at is not null)
  execute function public.copybox_cancel_notes_drop();

-- 6) 확정한 주문의 시안은 인쇄 파일을 만들 때까지 지우지 않습니다 (3060·R2 둘 다) ----------------------------
-- 확정 작업이 접수 때 생기므로, 37차의 '기다리는 작업이 있으면 안 지움'만으로는 고른 시안이 먼저 지워질 수 있습니다.
-- 용지가 안 맞으면 다른 시안을 다시 골라야 해서 고르지 않은 시안도 같이 둡니다. 14일은 확정 작업부터 셉니다.
-- 취소한 주문은 기다리지 않습니다.
create or replace function public.copybox_drafts_needed(p_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select public.copybox_is_ai_order(o.card_info) and o.proof_status = 'confirmed' and o.status <> 'canceled'
       and (o.accepted_at is null
            or (exists (select 1 from public.ai_proof_jobs j where j.order_id = o.id and j.kind = 'make_print_pdf')
                and not exists (select 1 from public.ai_proof_jobs j
                                 where j.order_id = o.id and j.kind = 'make_print_pdf' and j.status = 'done')))
      from public.orders o where o.id = p_order_id), false);
$$;
revoke all on function public.copybox_drafts_needed(uuid) from public, anon, authenticated;

do $$
declare
  v_def  text := pg_get_functiondef('public.copybox_vault_purges()'::regprocedure);
  v_at   text := 'greatest(h.drafts_at, max(l.created_at))';
  v_line text := 'and not h.busy and t.at <';
  v_r2   text := pg_get_functiondef('public.copybox_purge_due_proof_images()'::regprocedure);
  v_kind text := 'l.kind = ''proof''';
begin
  if position('copybox_drafts_needed' in v_def) = 0 then
    if position(v_at in v_def) = 0 or position(v_line in v_def) = 0 then
      raise exception 'copybox_vault_purges 의 시안 줄을 찾지 못했어요.';
    end if;
    execute replace(replace(v_def, v_at, 'greatest(h.last_at, max(l.created_at))'),
                    v_line, 'and not h.busy and not public.copybox_drafts_needed(h.id) and t.at <');
  end if;
  if position('copybox_drafts_needed' in v_r2) = 0 then
    if position(v_kind in v_r2) = 0 then raise exception 'copybox_purge_due_proof_images 의 시안 줄을 찾지 못했어요.'; end if;
    execute replace(v_r2, v_kind, v_kind || ' and not public.copybox_drafts_needed(l.order_id)');
  end if;
end;
$$;
