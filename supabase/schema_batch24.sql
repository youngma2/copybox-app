-- 카피박스 24차 — 본문 용지(백색·미색 80g/㎡)와 컬러 표지 300원 (영민님 2026-12-25)
--
--   body_paper — 'white80' 백색(기본) / 'ivory80' 미색. 명함과 이 파일을 실행하기 전의 주문은 비어 있습니다.
--   금액: 미색은 본문 단가만 오르고 표지·제본비는 그대로. 컬러 표지는 단면·양면 모두 한 쪽 300원, 흑백 표지는 백색 본문 흑백 단가.
--
-- ⚠ 단가를 바꾸면 앱 설정(src/config/paper.ts · cover.ts · pricing.ts · inkjet.ts)과 아래 함수 숫자를 함께 고칩니다. 둘이 다르면 새 주문이 거절됩니다.
-- 적용 순서: 번호 순서대로, 이 파일은 schema_batch23.sql 다음. 여러 번 실행해도 안전합니다.
-- 앞 번호(5·7·11·19차)를 다시 실행하면 금액 검증이 옛 단가로 돌아가니, 그때는 이 파일도 다시 실행합니다.

alter table public.orders add column if not exists body_paper text;
alter table public.orders drop constraint if exists orders_body_paper_check;
alter table public.orders add constraint orders_body_paper_check check (body_paper in ('white80', 'ivory80'));
comment on column public.orders.body_paper is '본문 용지 — white80 백색 80g/㎡ / ivory80 미색 80g/㎡, 명함·옛 주문은 null';

-- 새 주문 금액 검증 (19차 함수에서 본문 용지와 표지 단가만 바꿈) -------------------------------------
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
  v_ivory       boolean;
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
    -- A4 흑백 출력: 백색 단면 50 · 양면 40 / 미색 단면 60 · 양면 45, 알뜰 출고는 (출력비+제본비) 10% 할인
    if new.color_mode <> 'mono' then
      raise exception 'A4 출력은 흑백만 주문할 수 있습니다.';
    end if;
    v_unit := case when v_ivory
      then case new.sides when 'single' then 60 else 45 end
      else case new.sides when 'single' then 50 else 40 end end;
    v_print := v_unit * new.pages * new.copies;
    -- 표지: 컬러 300, 흑백은 백색 본문 단가(단면 50 · 양면 40). 미색을 골라도 표지는 그대로
    if new.cover_color <> 'none' then
      v_cover_unit := case new.cover_color
        when 'color' then 300
        else case new.sides when 'single' then 50 else 40 end
      end;
      v_cover := v_cover_unit * new.cover_pages * new.copies;
    end if;
    if new.delivery_speed = 'eco' then
      v_discount := round((v_print + v_cover + v_binding * new.copies) * 0.1);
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
    -- 표지: 컬러 300, 흑백은 백색 잉크 흑백 단가(단면 40 · 양면 35)
    if new.cover_color <> 'none' then
      v_cover_unit := case new.cover_color
        when 'color' then 300
        else case new.sides when 'single' then 40 else 35 end
      end;
      v_cover := v_cover_unit * new.cover_pages * new.copies;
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
