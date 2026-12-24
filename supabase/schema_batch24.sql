-- 카피박스 24차 — 본문 용지(백색·미색 80g/㎡), 표지 용지(일반 80g·아트지 200g)와 단가, 제본 한 권 최대 162장·나눌 쪽 (영민님 2026-12-25)
--
--   body_paper — 'white80' 백색(기본) / 'ivory80' 미색. 명함과 이 파일을 실행하기 전의 주문은 비어 있습니다.
--   cover_paper — 'plain80' 일반 종이(기본) / 'art200' 아트지. 표지가 없으면 비어 있습니다.
--   cover_sides — 표지 단면·양면(본문과 따로). 금액은 쪽마다 받고, 표지 장수는 본문과 섞지 않고 따로 셉니다.
--   금액: 미색은 본문 단가만 오르고 표지·제본비는 그대로. 표지는 copybox_cover_price() 표를 씁니다.
--         알뜰 출고 10% 할인은 한 부 금액에서 원 단위로 반올림한 뒤 부수를 곱합니다(화면의 '한 권 × 부수'와 같게).
--   택배 무게 어림 여유 5% → 8%, 아트지 표지는 1장 12.5g.
--   single_volume — 한 권 최대(162장)를 넘지만 손님이 [한 권으로 만들기]를 고른 주문. 링 한계(크리스탈링 252 · 와이어링 225장)까지만.
--   한 권 최대 장수를 바꿀 때: 아래 copybox_binding_basis() 의 book_max 와 앱 src/config/pricing.ts BINDING_BOOK_MAX 를 같이 고칩니다.
--
--   volume_ends — 여러 권으로 나눌 때 마지막 권을 뺀 권마다 끝쪽(본문 기준) 예: 2권이면 [162]. 금액은 권수로만 정해지고 나누는 쪽과는 상관없습니다.
--
-- ⚠ 단가를 바꾸면 앱 설정(src/config/paper.ts · cover.ts · pricing.ts · inkjet.ts)과 아래 함수 숫자를 함께 고칩니다. 둘이 다르면 새 주문이 거절됩니다.
-- 적용 순서: 번호 순서대로, 이 파일은 schema_batch23.sql 다음. 여러 번 실행해도 안전합니다.
-- 앞 번호(5·7·11·19차)를 다시 실행하면 금액 검증이 옛 단가로 돌아가니, 그때는 이 파일도 다시 실행합니다.

alter table public.orders add column if not exists body_paper text;
alter table public.orders drop constraint if exists orders_body_paper_check;
alter table public.orders add constraint orders_body_paper_check check (body_paper in ('white80', 'ivory80'));
comment on column public.orders.body_paper is '본문 용지 — white80 백색 80g/㎡ / ivory80 미색 80g/㎡, 명함·옛 주문은 null';

alter table public.orders add column if not exists single_volume boolean not null default false;
comment on column public.orders.single_volume is '한 권 최대를 넘지만 손님이 원해 한 권으로 만드는 주문 (해당 없으면 false)';
alter table public.orders add column if not exists volume_ends jsonb;
comment on column public.orders.volume_ends is '여러 권으로 나눌 때 마지막 권을 뺀 권마다 끝쪽 — 한 권이면 null';

alter table public.orders add column if not exists cover_paper text;
alter table public.orders drop constraint if exists orders_cover_paper_check;
alter table public.orders add constraint orders_cover_paper_check check (cover_paper in ('plain80', 'art200'));
alter table public.orders add column if not exists cover_sides text;
alter table public.orders drop constraint if exists orders_cover_sides_check;
alter table public.orders add constraint orders_cover_sides_check check (cover_sides in ('single', 'double'));
comment on column public.orders.cover_sides is '표지 단면·양면 — 본문과 따로 고름, 표지 없음·옛 주문은 null';
comment on column public.orders.cover_paper is '표지 용지 — plain80 일반 종이 80g/㎡ / art200 아트지 200g/㎡, 표지 없음·옛 주문은 null';

-- 표지 한 쪽 단가 — 앱 src/config/cover.ts COVER_PRICE 와 같은 표 -----------------------------------------
create or replace function public.copybox_cover_price(p_product text, p_paper text, p_color text, p_sides text)
returns integer
language sql
immutable
set search_path = public
as $$
  select case
    when p_paper = 'art200' then case p_color when 'color' then 500 else 300 end
    when p_color = 'color' then 300
    when p_product = 'ink' then case p_sides when 'single' then 40 else 35 end
    else case p_sides when 'single' then 50 else 40 end
  end;
$$;

-- 택배 어림 기준값 (한 곳) — 앱 src/config/delivery.ts PARCEL_BASIS 와 같은 숫자.
-- 11차에서 여유 5% → 8%(영민님 2026-12-25), 아트지 표지 1장 12.5g 만 바뀜 ---------------------------------
drop function if exists public.copybox_parcel_basis();
create or replace function public.copybox_parcel_basis(
  out sheet_grams integer, out binding_volume_grams integer, out margin_percent integer,
  out envelope_grams integer, out box_grams integer, out box_over_grams integer,
  out box_capacity_sheets integer, out book_factor_percent integer, out book_extra_sheets integer,
  out packaging_box_fee integer, out packaging_envelope_fee integer, out art_cover_sheet_grams numeric)
language sql
immutable
set search_path = public
as $$ select 5, 80, 8, 30, 250, 2000, 2500, 130, 80, 1000, 800, 12.5 $$;

-- 어림 무게·상자 수 (11차 함수에 아트지 표지 장수만 더함) — 앱 estimateParcel() 과 같은 계산 --------
drop function if exists public.copybox_parcel(integer, integer, integer);
create or replace function public.copybox_parcel(p_sheets integer, p_copies integer, p_volumes integer, p_art_sheets integer,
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
  v_padded := ceil((v_sheets * v_copies * b.sheet_grams + p_art_sheets * v_copies * (b.art_cover_sheet_grams - b.sheet_grams)
                    + v_volumes * v_copies * b.binding_volume_grams)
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

-- 제본 기준 — book_max 한 권 기본 최대 장수, ring_max 링에 들어가는 한계 -------------------------------
create or replace function public.copybox_binding_basis(p_binding text, out book_max integer, out ring_max integer)
language sql
immutable
set search_path = public
as $$
  select 162, case p_binding when 'coil' then 252 when 'wire' then 225 end;
$$;

-- 1부를 몇 권으로 만드는지 (제본 없으면 0) — p_single 은 링 한계 안에서만 받아 줍니다
drop function if exists public.copybox_binding_volumes(text, integer);
create or replace function public.copybox_binding_volumes(p_binding text, p_sheets integer, p_single boolean)
returns integer
language sql
immutable
set search_path = public
as $$
  select case
    when p_binding not in ('coil', 'wire') then 0
    when p_single and p_sheets <= b.ring_max then 1
    else ceil(greatest(1, p_sheets)::numeric / b.book_max)::integer end
  from public.copybox_binding_basis(p_binding) b;
$$;

-- 제본 1부 금액 = 장수 구간별 1권 금액 × 권수 — 앱 bindingPlan() 과 같은 계산
drop function if exists public.copybox_binding_price(text, integer);
create or replace function public.copybox_binding_price(p_binding text, p_sheets integer, p_single boolean)
returns integer
language plpgsql
immutable
set search_path = public
as $$
declare
  v_volumes integer := public.copybox_binding_volumes(p_binding, p_sheets, p_single);
  v_per     integer;
begin
  if v_volumes = 0 then
    return 0;
  end if;
  v_per := ceil(greatest(1, p_sheets)::numeric / v_volumes)::integer;
  if p_binding = 'coil' then
    return v_volumes * case when v_per <= 60 then 2500 when v_per <= 110 then 3000 else 4000 end;
  end if;
  return v_volumes * case when v_per <= 60 then 3000 when v_per <= 110 then 3500 else 4500 end;
end;
$$;

-- 새 주문 금액 검증 (19차 함수에서 본문 용지·표지 단가·제본 한 권 기준만 바꿈) -------------------------------------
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
  v_cover       integer := 0;
  v_ivory       boolean;
  v_cover_sheets integer := 0;
  v_volumes     integer;
  v_sheets      integer;
  v_grams       integer;
  v_boxes       integer;
  v_envelope    boolean;
  v_first       record;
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

  -- 본문 용지 — 백색 80g/㎡(기본) · 미색 80g/㎡, 명함은 없음
  if new.product = 'card' then
    new.body_paper := null;
  else
    new.body_paper := coalesce(new.body_paper, 'white80');
    if new.body_paper not in ('white80', 'ivory80') then
      raise exception '용지 종류를 다시 골라 주세요.';
    end if;
  end if;
  v_ivory := new.body_paper = 'ivory80';

  -- 표지(선택) — 표지 쪽수 1~20, 명함은 표지 없음
  if new.cover_color not in ('none', 'color', 'mono') then
    raise exception '표지 인쇄를 다시 골라 주세요.';
  end if;
  if new.cover_color = 'none' then
    new.cover_pages := 0;
    new.cover_paper := null;
    new.cover_sides := null;
  elsif new.product = 'card' or new.cover_pages not between 1 and 20 then
    raise exception '표지 쪽수가 맞지 않습니다 (1~20쪽).';
  else
    new.cover_paper := coalesce(new.cover_paper, 'plain80');
    if new.cover_paper not in ('plain80', 'art200') then
      raise exception '표지 용지를 다시 골라 주세요.';
    end if;
    new.cover_sides := coalesce(new.cover_sides, 'single');
    if new.cover_sides not in ('single', 'double') then
      raise exception '표지 단면·양면을 다시 골라 주세요.';
    end if;
    v_cover_sheets := case new.cover_sides when 'double' then ceil(new.cover_pages / 2.0) else new.cover_pages end;
    v_cover := public.copybox_cover_price(new.product, new.cover_paper, new.cover_color, new.cover_sides) * new.cover_pages * new.copies;
  end if;

  -- 제본 1부 금액 — 크리스탈링(coil)·와이어링(wire), 장수 구간별 + 분권 (copybox_binding_price)
  if new.binding not in ('none', 'coil', 'wire') then
    raise exception '제본 방식을 다시 골라 주세요. 새로고침 후 다시 주문해 주세요.';
  end if;
  -- 장수: 본문 + 표지, 각각 양면이면 2쪽 = 1장 (올림)
  v_sheets := greatest(1, case new.sides when 'double' then ceil(new.pages / 2.0) else new.pages end + v_cover_sheets)::integer;
  -- 나눌 필요가 없거나 링에 안 들어가면 '한 권으로' 표시는 지웁니다.
  new.single_volume := coalesce(new.single_volume, false) and coalesce(
    (select v_sheets > b.book_max and v_sheets <= b.ring_max from public.copybox_binding_basis(new.binding) b), false);
  v_binding := public.copybox_binding_price(new.binding, v_sheets, new.single_volume);
  if new.binding_unit_price <> v_binding then
    raise exception '제본 금액이 단가표와 다릅니다 (1부 %원). 새로고침 후 다시 주문해 주세요.', v_binding;
  end if;

  -- 나눌 쪽 — 권수보다 하나 적은 끝쪽이 앞에서부터 커져야 하고, 마지막 권에 묶을 쪽이 남아야 합니다. 한 권이면 비웁니다.
  v_volumes := public.copybox_binding_volumes(new.binding, v_sheets, new.single_volume);
  if v_volumes <= 1 then
    new.volume_ends := null;
  elsif new.volume_ends is not null and (
    jsonb_typeof(new.volume_ends) <> 'array'
    or new.volume_ends::text !~ '^\[\d{1,4}(, \d{1,4})*\]$'
    or jsonb_array_length(new.volume_ends) <> v_volumes - 1
    or exists (
      select 1 from (
        select e.value::integer as page, lag(e.value::integer, 1, 0) over (order by e.ordinality) as before
        from jsonb_array_elements_text(new.volume_ends) with ordinality e
      ) x where x.page <= x.before or x.page >= new.pages)
  ) then
    raise exception '나눌 쪽수가 맞지 않습니다. 권마다 끝나는 쪽을 다시 적어 주세요.';
  end if;

  if new.product = 'print' then
    -- A4 흑백 출력: 백색 단면 50 · 양면 40 / 미색 단면 60 · 양면 45, 알뜰 출고는 (출력비+제본비) 10% 할인
    if new.color_mode <> 'mono' then
      raise exception 'A4 출력은 흑백만 주문할 수 있습니다.';
    end if;
    v_unit := case when v_ivory
      then case new.sides when 'single' then 60 else 45 end
      else case new.sides when 'single' then 50 else 40 end end;
    v_print := v_unit * new.pages * new.copies;
    if new.delivery_speed = 'eco' then
      v_discount := round(((v_print + v_cover) / new.copies + v_binding) * 0.1) * new.copies;
    end if;

  elsif new.product = 'ink' then
    -- 잉크 방식: 백색 컬러 100·90 / 흑백 40·35, 미색 컬러 115·105 / 흑백 45·40 (단면·양면), 혼합은 쪽수별 합산
    if new.delivery_speed <> 'normal' then
      raise exception '잉크 방식은 알뜰 출고가 없습니다.';
    end if;
    v_color_unit := case when v_ivory
      then case new.sides when 'single' then 115 else 105 end
      else case new.sides when 'single' then 100 else 90 end end;
    v_mono_unit := case when v_ivory
      then case new.sides when 'single' then 45 else 40 end
      else case new.sides when 'single' then 40 else 35 end end;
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

  elsif new.product = 'card' then
    -- 명함: (지류 기준가 + 면·도수 차액) × 묶음(200매), 택배 배송 전용
    if new.pickup <> 'delivery' then raise exception '명함은 택배 배송만 가능합니다.'; end if;
    if new.binding <> 'none' then raise exception '명함에는 제본을 선택할 수 없습니다.'; end if;
    if new.delivery_speed <> 'normal' then raise exception '명함은 알뜰 출고가 없습니다.'; end if;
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

  -- 첫 주문 할인 — 여기서는 금액·상품 조건만 봅니다. 받을 자격(첫 주문·50가족·켜짐)은 copybox_check_first_order() 가 봅니다.
  if new.first_order_discount then
    select * into v_first from public.copybox_first_order_basis();
    if new.product not in ('print', 'ink') then raise exception '첫 주문 할인은 출력·제본 주문만 받을 수 있습니다.'; end if;
    if new.delivery_speed = 'eco' then raise exception '첫 주문 할인은 알뜰 출고와 함께 쓸 수 없습니다.'; end if;
    if v_print + v_cover + v_binding * new.copies < v_first.min_amount then
      raise exception '첫 주문 할인은 출력·제본비가 %원 이상일 때 받을 수 있습니다.', v_first.min_amount;
    end if;
    v_discount := v_first.amount;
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
      from public.copybox_parcel(v_sheets, new.copies, v_volumes,
        case when new.cover_paper = 'art200' then v_cover_sheets else 0 end) p;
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
