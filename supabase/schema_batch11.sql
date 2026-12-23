-- 카피박스 11차 DB 마이그레이션 — 제본 B안(크리스탈링·와이어링, 장수 구간 + 분권) · 택배만 · 택배비 포장 포함
--
--   영민님 결정(2026-12-23, work-log 06_카피박스/대기목록.md '✅ 확정' · 2026-12-23_도메인_이전_가격_출시순서_피클_상의.md):
--     제본(PP 커버 앞뒤 포함, 1권):
--       크리스탈링(coil) ~60장 2,500 · ~110장 3,000 · ~252장 4,000원
--       와이어링(wire)   ~60장 3,000 · ~110장 3,500 · ~225장 4,500원
--     장수 = 본문+표지 쪽수 (양면이면 2쪽 = 1장, 올림).
--     최대 장수를 넘으면 분권: 권수 = 올림(장수 ÷ 최대), 권마다 고르게 나눠(가장 두꺼운 권 = 올림(장수 ÷ 권수)) 권마다 제본비.
--     방문 수령 끔(택배 위주), A4·잉크 택배비 4,000원(포장비 포함, packaging_fee = 0), 명함 3,000원 그대로.
--   출력 단가는 그대로(A4 흑백 50/40 · 잉크 흑백 40/35 · 잉크 컬러 100/90).
--
-- 적용 순서: schema.sql → batch4 → … → batch10 → 이 파일. 여러 번 실행해도 안전합니다.
-- ⚠ 앱 src/config/pricing.ts (BINDING_OPTIONS · bindingPlan) · delivery.ts 와 숫자를 함께 고치세요.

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

  -- 배송비 — 방문 수령은 2026-12-23부터 받지 않습니다 (택배만)
  if new.pickup <> 'delivery' then
    raise exception '지금은 택배로만 보내 드려요 (매장 방문 수령 없음). 새로고침 후 다시 주문해 주세요.';
  end if;
  if new.product = 'card' then
    v_ship := 3000;
  else
    v_ship := 4000;   -- A4 출력·잉크 방식 택배비 (포장비 포함)
  end if;
  v_pack := 0;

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

-- 3) 새 주문 기본 수령 방법 = 택배 (예전 'store' 주문 기록은 그대로) -----------------
alter table public.orders alter column pickup set default 'delivery';
