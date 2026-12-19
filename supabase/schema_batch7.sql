-- 카피박스 7차 DB 마이그레이션 — 여러 파일 한 권 · 표지 따로 · 스프링 제본만 (Supabase 운영 모드용)
--
--   · 주문 하나에 본문 파일 여러 개(순서대로 한 권)와 표지 파일을 따로 받습니다.
--     order_files.role(body/cover) · sort_order 로 순서를 기록합니다.
--   · 표지 쪽수는 본문과 따로 세고, 본문과 같은 장당 단가로 계산합니다.
--       A4 출력: 흑백 표지 = A4 흑백 단가(50/40) · 컬러 표지 = 잉크 컬러 단가(100/90)
--       잉크 출력: 본문과 같은 잉크 단가(컬러 100/90 · 흑백 40/35)
--     표지 용지를 고르게 되면 v_cover_paper(1쪽당 추가금)와 앱 COVER_PAPER_SURCHARGE 를 함께 바꿉니다.
--   · 제본은 스프링만 받습니다(와이어·무선 제본 새 주문 불가, 예전 와이어 주문 기록은 그대로).
--
-- 적용 순서: schema.sql → batch4 → batch5 → batch6 → 이 파일. 여러 번 실행해도 안전합니다.
-- ⚠ 단가를 바꿀 때는 앱 설정(src/config/pricing.ts · inkjet.ts · cover.ts · business-card.ts · delivery.ts)과
--   아래 copybox_validate_new_order() 의 숫자를 함께 고쳐야 합니다. 둘이 다르면 새 주문이 거절됩니다.

-- 1) 표지 ---------------------------------------------------------------------
alter table public.orders add column if not exists cover_color text not null default 'none';
alter table public.orders add column if not exists cover_pages integer not null default 0;
alter table public.orders add column if not exists cover_cost integer not null default 0;
alter table public.orders drop constraint if exists orders_cover_color_check;
alter table public.orders add constraint orders_cover_color_check check (cover_color in ('none', 'color', 'mono'));
alter table public.orders drop constraint if exists orders_cover_pages_check;
alter table public.orders add constraint orders_cover_pages_check check (cover_pages between 0 and 20);
alter table public.orders drop constraint if exists orders_cover_cost_check;
alter table public.orders add constraint orders_cover_cost_check check (cover_cost >= 0);
-- 총액 검사에 표지 금액을 넣습니다.
alter table public.orders drop constraint if exists orders_total_matches_prices;
alter table public.orders
  add constraint orders_total_matches_prices
  check (total_price = print_cost + cover_cost - discount_amount + binding_unit_price * copies + shipping_fee + packaging_fee);
comment on column public.orders.cover_color is '표지 따로 — none / color / mono';
comment on column public.orders.cover_pages is '표지 쪽수 (1부 기준)';
comment on column public.orders.cover_cost is '표지 금액 합계 (장당 단가 × 표지 쪽수 × 부수)';

-- 2) 파일 순서 ----------------------------------------------------------------
alter table public.order_files add column if not exists role text not null default 'body';
alter table public.order_files add column if not exists sort_order integer not null default 1;
alter table public.order_files drop constraint if exists order_files_role_check;
alter table public.order_files add constraint order_files_role_check check (role in ('body', 'cover'));
comment on column public.order_files.role is '본문(body, 한 권으로 묶는 파일) / 표지(cover)';
comment on column public.order_files.sort_order is '묶는 순서 — 본문 1, 2, 3… · 표지 1, 2…';

-- 3) 스프링 제본 금액 — 1부 종이 장수(양면 2쪽 = 1장, 표지 포함) 구간별 ------------------
--    ⚠ 앱 src/config/pricing.ts 의 SPRING_TIERS 와 같은 숫자로 맞춥니다. 지금은 한 구간(1,500원).
create or replace function public.copybox_spring_price(p_sheets integer)
returns integer
language sql
immutable
as $$
  select case
    when p_sheets <= 9999 then 1500
  end;
$$;

-- 4) 새 주문 검증 (5차 함수를 표지·스프링 기준으로 바꿉니다) -----------------------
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

  -- 제본 1부 금액 — 스프링만 받습니다(1부 종이 장수 구간별, copybox_spring_price). 와이어·무선 제본은 새 주문 불가.
  v_binding := case new.binding
    when 'none' then 0
    when 'coil' then public.copybox_spring_price(
      case when new.sides = 'double' then ceil(greatest(1, new.pages + new.cover_pages) / 2.0)::integer
           else greatest(1, new.pages + new.cover_pages) end)
  end;
  if v_binding is null then
    raise exception '지금은 스프링 제본만 받고 있어요. 새로고침 후 다시 주문해 주세요.';
  end if;
  if new.binding_unit_price <> v_binding then
    raise exception '제본 금액이 단가표와 다릅니다. 새로고침 후 다시 주문해 주세요.';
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

  -- 배송·포장비
  if new.product = 'card' then
    v_ship := 3000;
    v_pack := 0;
  elsif new.pickup = 'delivery' then
    v_ship := 4000;
    v_pack := 1000;
  else
    -- 방문 수령: 배송비 0원, 박스를 고르면 1,000원
    v_ship := 0;
    v_pack := case when new.packaging_fee in (0, 1000) then new.packaging_fee end;
    if v_pack is null then raise exception '포장재 금액이 단가표와 다릅니다.'; end if;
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
  '새 주문의 금액(본문·표지·제본·배송)을 단가표로 다시 계산해 검증하고, 결제·시안·주문 상태를 초기값으로 고정합니다 (손님 위조 방지).';
