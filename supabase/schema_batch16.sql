-- 카피박스 16차 DB 마이그레이션 — 택배 예측 맞추기: 실제 무게·상자·택배비 기록 (Supabase 운영 모드용)
--
--   영민님 지시(2026-12-23): "무게·상자 예측 오류를 줄여 가는 게 핵심."
--   부칠 때 사장님이 관리 화면에서 실제 무게·상자 수·낸 택배비를 적으면, 적을 때의 어림과 나란히 남깁니다.
--   관리 화면은 이 기록으로 기준값(copybox_parcel_basis)을 얼마로 고치면 좋을지 '제안'만 합니다.
--   기준값은 손님 요금이 바뀌는 일이라 자동으로 바뀌지 않습니다(영민님 확인 뒤 PR로).
--   적용 순서: schema.sql → batch4 … → batch15 → 이 파일. 여러 번 실행해도 됩니다.

alter table public.orders add column if not exists parcel_actual_boxes integer;
alter table public.orders add column if not exists parcel_actual_grams integer;
alter table public.orders add column if not exists parcel_actual_fee integer;
alter table public.orders add column if not exists parcel_estimate jsonb;
alter table public.orders add column if not exists parcel_recorded_at timestamptz;
comment on column public.orders.parcel_actual_grams is '부칠 때 잰 실제 무게(g, 상자 모두 더함)';
comment on column public.orders.parcel_estimate is '적을 때의 어림 {boxes, perBoxGrams, grams, envelope, fee} — 그때 기준값으로 계산';

alter table public.orders drop constraint if exists orders_parcel_actual_check;
alter table public.orders add constraint orders_parcel_actual_check check (
  parcel_recorded_at is null
  or (parcel_actual_boxes between 1 and 50
      and parcel_actual_grams between 1 and 1500000
      and parcel_actual_fee between 0 and 1000000
      and jsonb_typeof(parcel_estimate) = 'object')
);

-- 사장님만 — 택배로 보내는 A4·잉크 주문에 실제 값 적기 (다시 적으면 바꿈)
create or replace function public.copybox_record_parcel(
  p_order_id uuid, p_actual_boxes integer, p_actual_grams integer, p_actual_fee integer, p_estimate jsonb)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
begin
  if not public.is_copybox_staff() then raise exception '사장님만 택배 기록을 적을 수 있어요.'; end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception '주문을 찾을 수 없어요.'; end if;
  if v_order.product = 'card' or v_order.pickup = 'store' then
    raise exception '택배로 보내는 A4·잉크 주문만 적을 수 있어요.';
  end if;
  if coalesce(p_actual_boxes, 0) not between 1 and 50 then raise exception '상자·봉투 수는 1~50개로 적어 주세요.'; end if;
  if coalesce(p_actual_grams, 0) not between 1 and 1500000 then raise exception '무게를 바르게 적어 주세요 (1.5톤까지).'; end if;
  if coalesce(p_actual_fee, -1) not between 0 and 1000000 then raise exception '낸 택배비를 원 단위로 바르게 적어 주세요.'; end if;
  if p_estimate is null or jsonb_typeof(p_estimate) <> 'object'
     or not (p_estimate ?& array['boxes', 'perBoxGrams', 'grams', 'envelope', 'fee']) then
    raise exception '어림 값이 비어 있어요. 새로고침 후 다시 적어 주세요.';
  end if;
  update public.orders
    set parcel_actual_boxes = p_actual_boxes,
        parcel_actual_grams = p_actual_grams,
        parcel_actual_fee = p_actual_fee,
        parcel_estimate = p_estimate,
        parcel_recorded_at = now(),
        updated_at = now()
    where id = p_order_id;
  return now();
end;
$$;

revoke all on function public.copybox_record_parcel(uuid, integer, integer, integer, jsonb) from public, anon;
grant execute on function public.copybox_record_parcel(uuid, integer, integer, integer, jsonb) to authenticated;
