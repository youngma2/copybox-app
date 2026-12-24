-- 카피박스 19차 DB 마이그레이션 — 첫 주문 2,000원 할인 (꺼 둔 상태로 넣음)
--
--   영민님 결정(2026-12-24): 출력비+제본비 10,000원 이상이면 2,000원 할인(택배비·포장비는 기준에서 뺌),
--   가족마다 첫 주문 한 번, 처음 50가족까지.
--
--   · 금액: copybox_validate_new_order() 가 단가표로 다시 계산합니다. 할인액은 discount_amount 에, 표시는 first_order_discount 에 남습니다.
--   · 자격: copybox_check_first_order() 가 주문을 저장하는 순간 확인합니다. 아래 가운데 하나라도 같은 지난 주문이 있으면 같은 가족으로 봅니다.
--       ① 같은 손님(로그인 계정) ② 같은 연락처 ③ 같은 집 배송지(띄어쓰기·쉼표·괄호는 무시, GS25 편의점 주소는 여럿이 쓰므로 제외)
--     취소한 주문은 세지 않으므로, 취소하면 할인 기회와 50가족 자리가 돌아옵니다.
--   · 켜기(출시 때):  update public.first_order_promo set enabled = true;
--     끄기:           update public.first_order_promo set enabled = false;
--
-- 적용 순서: 앞 번호 파일을 모두 실행한 다음 이 파일. 여러 번 실행해도 안전하고, 켜 둔 상태도 바뀌지 않습니다.

-- 1) 켜기·끄기 — 앱에서는 읽지도 바꾸지도 못합니다 (대시보드에서만) ------------------------------------
create table if not exists public.first_order_promo (
  id       boolean primary key default true check (id),
  enabled  boolean not null default false
);
insert into public.first_order_promo (id) values (true) on conflict (id) do nothing;
comment on table public.first_order_promo is '첫 주문 할인 켜기/끄기 (한 줄). 기본 꺼짐';

alter table public.first_order_promo enable row level security;
revoke all on public.first_order_promo from anon, authenticated;

-- 할인 숫자 (한 곳) — 앱 src/config/first-order.ts FIRST_ORDER 와 같은 숫자
create or replace function public.copybox_first_order_basis(
  out amount integer, out min_amount integer, out max_families integer)
language sql
immutable
set search_path = public
as $$ select 2000, 10000, 50 $$;

alter table public.orders add column if not exists first_order_discount boolean not null default false;
comment on column public.orders.first_order_discount is '첫 주문 할인을 받은 주문 (금액은 discount_amount)';
create index if not exists orders_first_order_idx on public.orders (id) where first_order_discount;

-- 2) 받을 자격 -----------------------------------------------------------------------------
-- 앱 normalizeAddress() 와 같은 규칙. 너무 짧은 주소는 다른 집과 겹칠 수 있어 비교하지 않습니다.
create or replace function public.copybox_address_key(p_address text)
returns text
language sql
immutable
set search_path = public
as $$
  select case when char_length(k) >= 8 then k end
    from (select regexp_replace(lower(coalesce(p_address, '')), '[[:space:],.()]', '', 'g') as k) s;
$$;

create or replace function public.copybox_first_order_left()
returns boolean
language sql
volatile
security definer
set search_path = public
as $$
  select coalesce((select enabled from public.first_order_promo), false)
     and (select count(*) from public.orders where first_order_discount and status <> 'canceled')
         < (select max_families from public.copybox_first_order_basis());
$$;
revoke all on function public.copybox_first_order_left() from public, anon, authenticated;

create or replace function public.copybox_check_first_order()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_phone text;
  v_addr  text;
begin
  if not new.first_order_discount then
    return new;
  end if;
  -- 할인 주문은 한 번에 하나씩 확인합니다 (같은 가족의 동시 주문·51번째 가족 방지).
  perform pg_advisory_xact_lock(hashtext('copybox_first_order'));

  select phone into v_phone from public.customers where id = new.customer_id and deleted_at is null;
  v_addr := case when new.pickup = 'delivery' then public.copybox_address_key(new.address) end;

  if v_phone is null
     or not public.copybox_first_order_left()
     or exists (
       select 1 from public.orders o join public.customers c on c.id = o.customer_id
        where o.status <> 'canceled'
          and (o.customer_id = new.customer_id
               or c.phone = v_phone
               or (o.pickup = 'delivery' and public.copybox_address_key(o.address) = v_addr)))
  then
    -- 어느 것이 걸렸는지는 알려 주지 않습니다 (남의 주문 여부를 알아보지 못하게).
    raise exception '첫 주문 할인을 받을 수 없는 주문이에요. 이미 주문하신 적이 있거나 할인이 끝났어요. 할인을 뺀 금액을 확인하고 다시 눌러 주세요.';
  end if;
  return new;
end;
$$;
revoke all on function public.copybox_check_first_order() from public, anon, authenticated;

drop trigger if exists orders_verify_first_order on public.orders;
create trigger orders_verify_first_order
  before insert on public.orders
  for each row execute function public.copybox_check_first_order();

-- 3) 화면용 — 지금 할인을 보여 줄지. 연락처·주소는 받지 않고, 로그인한 본인의 지난 주문만 봅니다. ----------------
create or replace function public.copybox_first_order_open()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.copybox_first_order_left()
     and not exists (
       select 1 from public.orders o join public.customers c on c.id = o.customer_id
        where c.auth_user_id = auth.uid() and o.status <> 'canceled');
$$;
revoke all on function public.copybox_first_order_open() from public;
grant execute on function public.copybox_first_order_open() to anon, authenticated;

-- 4) 새 주문 금액 검증 (11차 함수에 첫 주문 할인만 더함) ---------------------------------------------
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

  -- 첫 주문 할인 — 여기서는 금액·상품 조건만 봅니다. 받을 자격(첫 주문·50가족·켜짐)은 copybox_check_first_order() 가 봅니다.
  if new.first_order_discount then
    select * into v_first from public.copybox_first_order_basis();
    if new.product not in ('print', 'ink') then raise exception '첫 주문 할인은 출력·제본 주문만 받을 수 있습니다.'; end if;
    if new.delivery_speed = 'eco' then raise exception '첫 주문 할인은 여유 제작 특가와 함께 쓸 수 없습니다.'; end if;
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
