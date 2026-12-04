-- 카피박스 4차(1~10번) DB 마이그레이션 (Supabase 운영 모드용)
--
--   · 잉크 방식 혼합 견적 — 컬러/흑백 쪽수 저장, color_mode 'mixed' 허용
--   · 명함 시안 상태 확장 (design_requested · pending_review) + 시안 로그 kind (request · approve)
--   · 고객은 사장님 [확인] 후(requested/revision_requested)에만 시안을 확정할 수 있습니다.
--
-- 적용: Supabase SQL 편집기에서 이 파일을 한 번 실행합니다. (여러 번 실행해도 안전)

-- 1) 잉크 방식 혼합 쪽수 ------------------------------------------------------
alter table public.orders add column if not exists color_pages integer;
alter table public.orders add column if not exists mono_pages integer;

alter table public.orders drop constraint if exists orders_color_mode_check;
alter table public.orders
  add constraint orders_color_mode_check check (color_mode in ('mono', 'color', 'mixed'));

alter table public.orders drop constraint if exists orders_color_pages_check;
alter table public.orders
  add constraint orders_color_pages_check
  check (
    coalesce(color_pages, 0) >= 0 and coalesce(mono_pages, 0) >= 0
    and (color_mode <> 'mixed' or coalesce(color_pages, 0) + coalesce(mono_pages, 0) >= 1)
  );

-- 접수 시점 페이지 단가 검증 — 컬러·흑백·혼합(쪽수 합산) 단가를 허용합니다.
alter table public.orders drop constraint if exists orders_page_price_matches_options;
alter table public.orders
  add constraint orders_page_price_matches_options
  check (
    (color_mode = 'mono' and page_unit_price in (0, case sides when 'single' then 50 else 40 end))
    or (color_mode = 'color' and page_unit_price in (0, case sides when 'single' then 100 else 90 end))
    or (color_mode = 'mixed' and page_unit_price = 0)
  );

comment on column public.orders.color_pages is '잉크 방식 혼합 주문의 컬러 쪽수 (1부 기준)';
comment on column public.orders.mono_pages is '잉크 방식 혼합 주문의 흑백 쪽수 (1부 기준)';

-- 2) 명함 시안 상태·로그 종류 확장 -------------------------------------------
alter table public.orders drop constraint if exists orders_proof_status_check;
alter table public.orders
  add constraint orders_proof_status_check
  check (proof_status in ('not_requested', 'design_requested', 'pending_review', 'requested', 'revision_requested', 'confirmed'));

comment on column public.orders.proof_status is
  '명함 시안 상태 — 준비중/시안 제작 요청/사장님 확인중/고객 확인요청/수정요청/확정';

alter table public.card_proof_logs drop constraint if exists card_proof_logs_kind_check;
alter table public.card_proof_logs
  add constraint card_proof_logs_kind_check
  check (kind in ('note', 'request', 'proof', 'approve', 'revision', 'confirm'));

-- 3) 수정 요청 — 사장님 확인 전(pending_review, design_requested)에는 막습니다.
create or replace function public.copybox_request_card_revision(p_order_id uuid, p_body text)
returns public.card_proof_logs
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_owner uuid;
  v_log   public.card_proof_logs%rowtype;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception '주문을 찾을 수 없습니다.'; end if;
  select auth_user_id into v_owner from public.customers where id = v_order.customer_id;
  if v_owner is distinct from auth.uid() then raise exception '본인 주문의 시안만 수정 요청할 수 있습니다.'; end if;
  if v_order.product <> 'card' then raise exception '명함 주문에서만 시안 수정을 요청할 수 있습니다.'; end if;
  if v_order.proof_status = 'confirmed' then raise exception '이미 시안을 확정한 주문입니다.'; end if;
  if v_order.proof_status in ('not_requested', 'design_requested', 'pending_review') then
    raise exception '아직 사장님이 시안을 확인해 보내 드리지 않았습니다.';
  end if;
  if v_order.proof_revision_count >= 2 then raise exception '시안 수정은 최대 2회까지만 가능합니다.'; end if;

  insert into public.card_proof_logs (order_id, customer_id, kind, body, actor)
  values (p_order_id, v_order.customer_id, 'revision', left(p_body, 1000), 'customer')
  returning * into v_log;

  update public.orders
     set proof_revision_count = proof_revision_count + 1,
         proof_status = 'revision_requested'
   where id = p_order_id;

  return v_log;
end;
$$;

-- 4) 고객 확정 — 사장님이 링크를 연 뒤(requested/revision_requested)에만 허용.
create or replace function public.copybox_confirm_card_proof(p_order_id uuid)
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

  select * into v_proof from public.card_proof_logs
   where order_id = p_order_id and kind = 'proof'
   order by version desc nulls last, created_at desc limit 1;
  if not found then raise exception '아직 확인하실 시안이 없습니다.'; end if;

  insert into public.card_proof_logs
    (order_id, customer_id, kind, version, body, proof_url, proof_file_name, proof_file_type, confirmed_proof_version, actor)
  values
    (p_order_id, v_order.customer_id, 'confirm', v_proof.version,
     '고객 시안 확정 (v' || coalesce(v_proof.version, 1) || ')',
     v_proof.proof_url, v_proof.proof_file_name, v_proof.proof_file_type,
     v_proof.version, 'customer')
  returning * into v_log;

  update public.orders
     set proof_status = 'confirmed',
         proof_confirmed_at = now(),
         proof_confirmed_version = v_proof.version,
         due_ship_date = (now() + interval '3 days')::date
   where id = p_order_id;

  return v_log;
end;
$$;

-- 5) 사장님 [확인] RPC — 시안 등록 후 고객 링크를 여는 단계 (staff 전용)
create or replace function public.copybox_approve_card_proof(p_order_id uuid)
returns public.card_proof_logs
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order  public.orders%rowtype;
  v_proof  public.card_proof_logs%rowtype;
  v_log    public.card_proof_logs%rowtype;
begin
  if not public.is_copybox_staff() then raise exception '사장님만 시안을 확인할 수 있습니다.'; end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception '주문을 찾을 수 없습니다.'; end if;
  if v_order.product <> 'card' then raise exception '명함 주문에서만 시안을 확인할 수 있습니다.'; end if;
  if v_order.proof_status = 'confirmed' then raise exception '이미 고객이 시안을 확정한 주문입니다.'; end if;

  select * into v_proof from public.card_proof_logs
   where order_id = p_order_id and kind = 'proof'
   order by version desc nulls last, created_at desc limit 1;
  if not found then raise exception '올린 시안이 없습니다.'; end if;

  insert into public.card_proof_logs (order_id, customer_id, kind, version, body, actor)
  values (p_order_id, v_order.customer_id, 'approve', v_proof.version,
          '시안 v' || coalesce(v_proof.version, 1) || ' 확인 · 고객 시안 확인 링크 활성화', 'admin')
  returning * into v_log;

  update public.orders set proof_status = 'requested' where id = p_order_id;
  return v_log;
end;
$$;

revoke all on function public.copybox_approve_card_proof(uuid) from public;
grant execute on function public.copybox_approve_card_proof(uuid) to authenticated;
