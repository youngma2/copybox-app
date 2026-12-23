-- 카피박스 11차 DB 마이그레이션 — 제본 B안(크리스탈링·와이어링, 장수 구간 + 분권) · 무게별 택배비(우체국·반값택배) + 포장비
--
--   영민님 결정(2026-12-23, work-log 06_카피박스/대기목록.md '✅ 확정' · 2026-12-23_도메인_이전_가격_출시순서_피클_상의.md):
--     제본(PP 커버 앞뒤 포함, 1권):
--       크리스탈링(coil) ~60장 2,500 · ~110장 3,000 · ~252장 4,000원
--       와이어링(wire)   ~60장 3,000 · ~110장 3,500 · ~225장 4,500원
--     장수 = 본문+표지 쪽수 (양면이면 2쪽 = 1장, 올림).
--     최대 장수를 넘으면 분권: 권수 = 올림(장수 ÷ 최대), 권마다 고르게 나눠(가장 두꺼운 권 = 올림(장수 ÷ 권수)) 권마다 제본비.
--     방문 수령 끔. 택배비(영민님 12-23, work-log 06_카피박스/2026-12-23_무게별_택배비.md):
--       우체국 창구 등기소포(pickup='delivery', 기본) ~3kg 4,000 · ~5kg 4,500 · ~7kg 5,000 · ~10kg 6,000
--         · ~15kg 7,000 · ~20kg 8,000 · ~25kg 11,000 · ~30kg 13,000 (A4 2,500장 = 상자 1개, 넘으면 상자를 나눠 상자마다)
--       GS25 반값택배(pickup='gs_half', 선택, 5kg까지) ~500g 1,900 · ~1kg 2,300 · ~5kg 2,700
--       무게·상자 어림은 아래 copybox_parcel() 참고 (A4 1장 5g · 제본 1권 80g · 5% 여유 · 상자 1개 = A4 2,500장분)
--       포장비(packaging_fee, A4·잉크) 안전봉투 800원 · 상자마다 1,000원 따로 (봉투/상자 기준은 무게 어림과 같음: 상자 1개·내용물 2kg 이하면 봉투). 명함 3,000원 그대로(포장비 없음). gs_half 면 address = 받을 GS25 편의점.
--       매장 방문 수령(pickup='store', 12-23 영민님 "방문 수령 받자"): 택배비·포장비 0원.
--   출력 단가는 그대로(A4 흑백 50/40 · 잉크 흑백 40/35 · 잉크 컬러 100/90).
--
-- 적용 순서: schema.sql → batch4 → … → batch10 → 이 파일. 여러 번 실행해도 안전합니다.
-- ⚠ 앱 src/config/pricing.ts (BINDING_OPTIONS · bindingPlan) · delivery.ts (POST_PARCEL_TIERS · GS_HALF_TIERS ·
--   PACKAGING_FEE · estimateParcelGrams) 와 숫자를 함께 고치세요.

-- 1) 제본 1부 금액 (분권 포함) --------------------------------------------------
create or replace function public.copybox_binding_price(p_binding text, p_sheets integer)
returns integer
language plpgsql
immutable
set search_path = public
as $$
declare
  v_max     integer;
  v_volumes integer;
  v_per     integer;
  v_price   integer;
  v_sheets  integer := greatest(1, coalesce(p_sheets, 1));
begin
  if p_binding = 'none' then
    return 0;
  elsif p_binding = 'coil' then
    v_max := 252;
  elsif p_binding = 'wire' then
    v_max := 225;
  else
    return null;
  end if;
  v_volumes := ceil(v_sheets::numeric / v_max)::integer;
  v_per := ceil(v_sheets::numeric / v_volumes)::integer;
  if p_binding = 'coil' then
    v_price := case when v_per <= 60 then 2500 when v_per <= 110 then 3000 else 4000 end;
  else
    v_price := case when v_per <= 60 then 3000 when v_per <= 110 then 3500 else 4500 end;
  end if;
  return v_price * v_volumes;
end;
$$;

comment on function public.copybox_binding_price(text, integer) is
  '제본 1부 금액 — 장수 구간별 1권 금액 × 권수(분권). 앱 bindingPlan() 과 같은 계산';

-- 1-2) 1부를 몇 권으로 나누는지 (분권, 제본 없으면 0) -------------------------------
create or replace function public.copybox_binding_volumes(p_binding text, p_sheets integer)
returns integer
language sql
immutable
set search_path = public
as $$
  select case p_binding
    when 'coil' then ceil(greatest(1, coalesce(p_sheets, 1))::numeric / 252)::integer
    when 'wire' then ceil(greatest(1, coalesce(p_sheets, 1))::numeric / 225)::integer
    else 0 end;
$$;

-- 1-3) 어림 무게·상자 수 — 앱 estimateParcel() 와 같은 계산 (기준값은 copybox_parcel_basis()) ----
--   무게 = (A4 1장 5g × 장수 × 부수 + 제본 1권 80g × 권수 × 부수) × 1.05(올림) 
--   상자 = 올림(부피 ÷ 2,500), 부피 = 낱장이면 장수 × 부수, 제본이면 (올림(1권 장수 × 1.3) + 80) × 권수 × 부수
--   상자 1개면 봉투 30g(2kg 넘으면 박스 250g), 여러 개면 상자당 올림(무게 ÷ 상자 수) + 250g
-- 택배 어림 기준값 (한 곳) — 앱 src/config/delivery.ts PARCEL_BASIS 와 같은 숫자. 고치면 손님 택배비가 바뀌니 영민님 확인 뒤에만.
drop function if exists public.copybox_parcel_basis();
create or replace function public.copybox_parcel_basis(
  out sheet_grams integer, out binding_volume_grams integer, out margin_percent integer,
  out envelope_grams integer, out box_grams integer, out box_over_grams integer,
  out box_capacity_sheets integer, out book_factor_percent integer, out book_extra_sheets integer,
  out packaging_box_fee integer, out packaging_envelope_fee integer)
language sql
immutable
set search_path = public
as $$ select 5, 80, 5, 30, 250, 2000, 2500, 130, 80, 1000, 800 $$;

drop function if exists public.copybox_parcel_grams(integer, integer, integer);
drop function if exists public.copybox_parcel(integer, integer, integer);
create or replace function public.copybox_parcel(p_sheets integer, p_copies integer, p_volumes integer,
  out boxes integer, out per_box_grams integer, out envelope boolean)
language plpgsql
immutable
set search_path = public
as $$
declare
  b          record;
  v_sheets   integer := greatest(1, coalesce(p_sheets, 1));
  v_copies   integer := greatest(1, coalesce(p_copies, 1));
  v_volumes  integer := greatest(0, coalesce(p_volumes, 0));
  v_padded   integer;
  v_units    bigint;
begin
  select * into b from public.copybox_parcel_basis();
  v_padded := ceil((v_sheets * v_copies * b.sheet_grams + v_volumes * v_copies * b.binding_volume_grams)
                   * (100 + b.margin_percent) / 100.0)::integer;
  if v_volumes = 0 then
    v_units := v_sheets::bigint * v_copies;
  else
    v_units := (ceil(ceil(v_sheets::numeric / v_volumes) * b.book_factor_percent / 100.0)::bigint + b.book_extra_sheets)
               * v_volumes * v_copies;
  end if;
  boxes := greatest(1, ceil(v_units::numeric / b.box_capacity_sheets)::integer);
  if boxes = 1 then
    envelope := v_padded <= b.box_over_grams;
    per_box_grams := v_padded + case when envelope then b.envelope_grams else b.box_grams end;
  else
    envelope := false;
    per_box_grams := ceil(v_padded::numeric / boxes)::integer + b.box_grams;
  end if;
end;
$$;

-- 1-4) 무게별 택배비 = 상자 1개 구간 요금 × 상자 수 — 앱 parcelFee() 와 같은 계산 (반값택배는 상자 1개·5kg까지, 아니면 null)
drop function if exists public.copybox_parcel_fee(text, integer);
create or replace function public.copybox_parcel_fee(p_method text, p_boxes integer, p_per_box_grams integer)
returns integer
language plpgsql
immutable
set search_path = public
as $$
declare
  v_w integer := greatest(1, coalesce(p_per_box_grams, 1));
begin
  if p_method = 'gs_half' then
    if coalesce(p_boxes, 1) > 1 or v_w > 5000 then return null; end if;
    return case when v_w <= 500 then 1900 when v_w <= 1000 then 2300 else 2700 end;
  elsif p_method = 'delivery' then
    return greatest(1, coalesce(p_boxes, 1)) * case
      when v_w <= 3000 then 4000 when v_w <= 5000 then 4500 when v_w <= 7000 then 5000
      when v_w <= 10000 then 6000 when v_w <= 15000 then 7000 when v_w <= 20000 then 8000
      when v_w <= 25000 then 11000 else 13000 end;
  end if;
  return null;
end;
$$;

-- 2) 새 주문 검증 (7차 함수를 제본 B안 · 택배만 기준으로 바꿉니다) ------------------
create or replace function public.copybox_validate_new_order()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_binding     integer;
  v_unit        integer;
  v_color_unit  integer;
  v_mono_unit   integer;
  v_print       integer;
  v_discount    integer := 0;
  v_ship        integer;
  v_pack        integer;
  v_total       integer;
  v_paper       integer;
  v_delta       integer;
  v_cover_unit  integer := 0;
  v_cover       integer := 0;
  v_cover_paper integer := 0;   -- 표지 용지 추가금(1쪽당) — 앱 COVER_PAPER_SURCHARGE 와 같게
  v_sheets      integer;
  v_grams       integer;
  v_boxes       integer;
  v_envelope    boolean;
begin
  -- 상태 값은 손님이 정할 수 없습니다 (앱이 보낸 값은 무시하고 덮어씁니다).
  new.status := 'received';
  new.payment_status := 'awaiting_deposit';
  new.payment_confirmed_at := null;
  new.pdf_purge_at := null;
  new.proof_status := case when new.product = 'card' then 'not_requested' else 'confirmed' end;
  new.proof_revision_count := 0;
  new.proof_confirmed_at := null;
  new.proof_confirmed_version := null;
  new.paper_size := 'A4';

  -- 표지(선택) — 표지 쪽수 1~20, 명함은 표지 없음
  if new.cover_color not in ('none', 'color', 'mono') then
    raise exception '표지 색을 다시 골라 주세요.';
  end if;
  if new.cover_color = 'none' then
    new.cover_pages := 0;
  elsif new.product = 'card' or new.cover_pages not between 1 and 20 then
    raise exception '표지 쪽수가 맞지 않습니다 (1~20쪽).';
  end if;

  -- 제본 1부 금액 — 크리스탈링(coil)·와이어링(wire), 장수 구간별 + 분권 (copybox_binding_price)
  if new.binding not in ('none', 'coil', 'wire') then
    raise exception '제본 방식을 다시 골라 주세요. 새로고침 후 다시 주문해 주세요.';
  end if;
  v_sheets := case when new.sides = 'double'
    then ceil(greatest(1, new.pages + new.cover_pages) / 2.0)::integer
    else greatest(1, new.pages + new.cover_pages) end;
  v_binding := public.copybox_binding_price(new.binding, v_sheets);
  if new.binding_unit_price <> v_binding then
    raise exception '제본 금액이 단가표와 다릅니다 (1부 %원). 새로고침 후 다시 주문해 주세요.', v_binding;
  end if;

  if new.product = 'print' then
    -- A4 흑백 출력: 단면 50원 · 양면 40원 / 페이지, 여유 제작 특가는 (출력비+제본비) 10% 할인
    if new.color_mode <> 'mono' then
      raise exception 'A4 출력은 흑백만 주문할 수 있습니다.';
    end if;
    v_unit := case new.sides when 'single' then 50 else 40 end;
    v_print := v_unit * new.pages * new.copies;
    -- 표지: 흑백은 A4 흑백 단가, 컬러는 잉크 컬러 단가(단면 100 · 양면 90) + 용지 추가금
    if new.cover_color <> 'none' then
      v_cover_unit := case new.cover_color
        when 'mono' then v_unit
        else case new.sides when 'single' then 100 else 90 end
      end + v_cover_paper;
      v_cover := v_cover_unit * new.cover_pages * new.copies;
    end if;
    if new.delivery_speed = 'eco' then
      v_discount := round((v_print + v_cover + v_binding * new.copies) * 0.1);
    end if;

  elsif new.product = 'ink' then
    -- 잉크 방식: 컬러 단면 100 · 양면 90 / 흑백 단면 40 · 양면 35, 혼합은 쪽수별 합산
    if new.delivery_speed <> 'normal' then
      raise exception '잉크 방식은 여유 제작 특가가 없습니다.';
    end if;
    v_color_unit := case new.sides when 'single' then 100 else 90 end;
    v_mono_unit  := case new.sides when 'single' then 40 else 35 end;
    if new.color_mode = 'mixed' then
      if coalesce(new.color_pages, 0) + coalesce(new.mono_pages, 0) <> new.pages then
        raise exception '혼합 주문의 컬러·흑백 쪽수 합이 전체 쪽수와 다릅니다.';
      end if;
      v_unit := 0;
      v_print := (coalesce(new.color_pages, 0) * v_color_unit + coalesce(new.mono_pages, 0) * v_mono_unit) * new.copies;
    else
      v_unit := case new.color_mode when 'color' then v_color_unit else v_mono_unit end;
      v_print := v_unit * new.pages * new.copies;
      new.color_pages := null;
      new.mono_pages := null;
    end if;
    -- 표지: 본문과 같은 잉크 단가(컬러·흑백) + 용지 추가금
    if new.cover_color <> 'none' then
      v_cover_unit := case new.cover_color when 'color' then v_color_unit else v_mono_unit end + v_cover_paper;
      v_cover := v_cover_unit * new.cover_pages * new.copies;
    end if;

  elsif new.product = 'card' then
    -- 명함: (지류 기준가 + 면·도수 차액) × 묶음(200매), 택배 배송 전용
    if new.pickup <> 'delivery' then raise exception '명함은 택배 배송만 가능합니다.'; end if;
    if new.binding <> 'none' then raise exception '명함에는 제본을 선택할 수 없습니다.'; end if;
    if new.delivery_speed <> 'normal' then raise exception '명함은 여유 제작 특가가 없습니다.'; end if;
    if new.copies not between 1 and 20 then raise exception '명함은 1~20묶음까지 주문할 수 있습니다.'; end if;
    if new.pages <> 200 or new.card_qty is distinct from new.copies * 200 then
      raise exception '명함 수량이 맞지 않습니다 (1묶음 = 200매).';
    end if;
    v_paper := case new.card_paper
      when 'snow250' then 15000
      when 'snow300' then 17000
      when 'banu250' then 20000
      when 'arte310' then 24000
      when 'randevu240' then 23000
    end;
    v_delta := case new.card_print when 'single4' then 0 when 'double4' then 6000 end;
    if v_paper is null or v_delta is null then
      raise exception '명함 지류 또는 인쇄 면을 다시 골라 주세요.';
    end if;
    v_unit := v_paper + v_delta;
    v_print := v_unit * new.copies;

  else
    -- 'eco' 는 예전 주문 기록용 이름입니다. 새 주문은 A4 흑백의 출고 옵션으로 받습니다.
    raise exception '지금은 주문을 받지 않는 상품입니다.';
  end if;

  -- 배송비 — 우체국(delivery) 기본 · GS25 반값택배(gs_half) · 매장 방문 수령(store, 0원)
  if new.pickup not in ('delivery', 'gs_half', 'store') then
    raise exception '수령 방법을 다시 골라 주세요. 새로고침 후 다시 주문해 주세요.';
  end if;
  if new.product = 'card' then
    if new.pickup <> 'delivery' then raise exception '명함은 택배 배송만 가능합니다.'; end if;
    v_ship := 3000;
    v_pack := 0;
  elsif new.pickup = 'store' then
    v_ship := 0;
    v_pack := 0;
  else
    select p.boxes, p.per_box_grams, p.envelope into v_boxes, v_grams, v_envelope
      from public.copybox_parcel(v_sheets, new.copies, public.copybox_binding_volumes(new.binding, v_sheets)) p;
    v_ship := public.copybox_parcel_fee(new.pickup, v_boxes, v_grams);
    if v_ship is null then
      raise exception '반값택배는 상자 1개·5kg까지만 보낼 수 있어요 (상자 %개 · 상자당 약 %g). 우체국 택배로 골라 주세요.', v_boxes, v_grams;
    end if;
    -- 포장비 (봉투·박스), 택배비와 따로: 봉투면 봉투값, 아니면 상자마다
    select case when v_envelope then b.packaging_envelope_fee else b.packaging_box_fee * v_boxes end
      into v_pack from public.copybox_parcel_basis() b;
  end if;

  v_total := v_print + v_cover + v_binding * new.copies - v_discount + v_ship + v_pack;

  if new.page_unit_price <> v_unit
     or new.print_cost <> v_print
     or new.cover_cost <> v_cover
     or new.discount_amount <> v_discount
     or new.shipping_fee <> v_ship
     or new.packaging_fee <> v_pack
     or new.total_price <> v_total then
    raise exception '견적 금액이 매장 단가와 다릅니다 (예상 %원). 새로고침 후 다시 주문해 주세요.', v_total;
  end if;

  return new;
end;
$$;

drop trigger if exists orders_validate_new_order on public.orders;
create trigger orders_validate_new_order
  before insert on public.orders
  for each row execute function public.copybox_validate_new_order();

comment on function public.copybox_validate_new_order() is
  '새 주문의 금액(본문·표지·제본·배송)을 단가표로 다시 계산해 검증하고, 결제·시안·주문 상태를 초기값으로 고정합니다 (손님 위조 방지). 11차: 제본 구간·분권, 택배만.';

-- 3) 수령 방법: 'gs_half'(GS25 반값택배) 추가, 기본 = 택배 (예전 'store' 주문 기록은 그대로) ------
alter table public.orders drop constraint if exists orders_pickup_check;
alter table public.orders add constraint orders_pickup_check check (pickup in ('store', 'delivery', 'gs_half'));
alter table public.orders alter column pickup set default 'delivery';
comment on column public.orders.pickup is 'delivery = 우체국 택배(집 앞) · gs_half = GS25 반값택배(address 에 받을 GS25 편의점) · store = 매장 방문 수령(0원)';
