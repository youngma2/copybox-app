-- 카피박스 41차 — 봉투·전단지 상품 (영민님 2026-12-26)
--
--   goods_spec — 고른 종류·용지·면·수량 (개인정보 없음). 봉투·전단지 주문만 채웁니다.
--   card_info  — 넣을 글자와 고른 디자인. 명함과 같은 칸이라 보관 기간이 끝나거나 탈퇴하면 같이 지워집니다.
--   금액은 아래 goods_prices 표로 다시 계산합니다. 화면 금액과 다르면 새 주문을 거절합니다.
--   인쇄소에서 바로 보내는 택배만 받고, 명함처럼 손님이 시안을 확정해야 인쇄로 넘어갑니다.
--
-- ⚠ 금액은 임시 가격입니다. 바꿀 때는 src/config/goods.ts 를 고치고 `node scripts/goods-price-sql.mjs --write` 를 실행한 뒤
--   이 파일을 다시 실행하세요.
-- 적용 순서: 번호 순서대로, 지금까지의 파일 모두 다음. 여러 번 실행해도 안전합니다.
-- schema.sql·4·5·7·8·11·16·19·24차를 다시 실행했으면 이 파일도 다시 실행합니다.

alter table public.orders drop constraint if exists orders_product_check;
alter table public.orders add constraint orders_product_check check (product in ('print', 'card', 'ink', 'eco', 'envelope', 'flyer'));

alter table public.orders add column if not exists goods_spec jsonb;
comment on column public.orders.goods_spec is '봉투·전단지에서 고른 종류·용지·면·수량 — 다른 상품은 null';

-- 시안을 확인하는 상품 — 앱 src/config/goods.ts needsProof() 와 같음
create or replace function public.copybox_needs_proof(p_product text)
returns boolean
language sql
immutable
set search_path = public
as $$ select p_product in ('card', 'envelope', 'flyer') $$;

-- 1) 금액표 ------------------------------------------------------------------------------------------------
create table if not exists public.goods_prices (
  product  text not null,
  size     text not null,
  paper    text not null,
  finish   text not null,
  qty      integer not null,
  price    integer not null check (price > 0),
  shipping integer not null check (shipping >= 0),
  primary key (product, size, paper, finish, qty)
);
comment on table public.goods_prices is '봉투·전단지 판매가와 배송비. finish 는 봉투의 인쇄 색(one·two·full·fill), 전단지의 면(single·double)';
alter table public.goods_prices enable row level security;
revoke all on public.goods_prices from public, anon, authenticated;

delete from public.goods_prices;
insert into public.goods_prices (product, size, paper, finish, qty, price, shipping) values
-- 금액표 시작 (scripts/goods-price-sql.mjs 가 씁니다. 손으로 고치지 마세요)
  ('envelope', 'small', 'white120', 'full', 500, 39000, 3000),
  ('envelope', 'small', 'white120', 'full', 1000, 46000, 3500),
  ('envelope', 'small', 'white120', 'full', 2000, 79000, 4500),
  ('envelope', 'small', 'white120', 'one', 500, 39000, 3000),
  ('envelope', 'small', 'white120', 'one', 1000, 46000, 3500),
  ('envelope', 'small', 'white120', 'one', 2000, 79000, 4500),
  ('envelope', 'small', 'white120', 'two', 500, 39000, 3000),
  ('envelope', 'small', 'white120', 'two', 1000, 46000, 3500),
  ('envelope', 'small', 'white120', 'two', 2000, 79000, 4500),
  ('envelope', 'small', 'white120', 'fill', 500, 69000, 3000),
  ('envelope', 'small', 'white120', 'fill', 1000, 76000, 3500),
  ('envelope', 'small', 'white120', 'fill', 2000, 109000, 4500),
  ('envelope', 'small', 'check110', 'full', 500, 45000, 3000),
  ('envelope', 'small', 'check110', 'full', 1000, 59000, 3500),
  ('envelope', 'small', 'check110', 'full', 2000, 104000, 4500),
  ('envelope', 'small', 'check110', 'one', 500, 45000, 3000),
  ('envelope', 'small', 'check110', 'one', 1000, 59000, 3500),
  ('envelope', 'small', 'check110', 'one', 2000, 104000, 4500),
  ('envelope', 'small', 'check110', 'two', 500, 45000, 3000),
  ('envelope', 'small', 'check110', 'two', 1000, 59000, 3500),
  ('envelope', 'small', 'check110', 'two', 2000, 104000, 4500),
  ('envelope', 'small', 'kraft100', 'one', 500, 41000, 3000),
  ('envelope', 'small', 'kraft100', 'one', 1000, 58000, 3500),
  ('envelope', 'small', 'kraft100', 'one', 2000, 89000, 4500),
  ('envelope', 'small', 'kraft100', 'two', 500, 50000, 3000),
  ('envelope', 'small', 'kraft100', 'two', 1000, 60000, 3500),
  ('envelope', 'small', 'kraft100', 'two', 2000, 106000, 4500),
  ('envelope', 'small', 'kraft100', 'full', 500, 50000, 3000),
  ('envelope', 'small', 'kraft100', 'full', 1000, 60000, 3500),
  ('envelope', 'small', 'kraft100', 'full', 2000, 106000, 4500),
  ('envelope', 'medium', 'white120', 'full', 500, 90000, 4500),
  ('envelope', 'medium', 'white120', 'full', 1000, 105000, 9000),
  ('envelope', 'medium', 'white120', 'full', 2000, 194000, 18000),
  ('envelope', 'medium', 'white120', 'one', 500, 90000, 4500),
  ('envelope', 'medium', 'white120', 'one', 1000, 105000, 9000),
  ('envelope', 'medium', 'white120', 'one', 2000, 194000, 18000),
  ('envelope', 'medium', 'white120', 'two', 500, 90000, 4500),
  ('envelope', 'medium', 'white120', 'two', 1000, 105000, 9000),
  ('envelope', 'medium', 'white120', 'two', 2000, 194000, 18000),
  ('envelope', 'medium', 'white120', 'fill', 500, 132000, 4500),
  ('envelope', 'medium', 'white120', 'fill', 1000, 147000, 9000),
  ('envelope', 'medium', 'white120', 'fill', 2000, 236000, 18000),
  ('envelope', 'medium', 'check110', 'full', 500, 94000, 4500),
  ('envelope', 'medium', 'check110', 'full', 1000, 119000, 9000),
  ('envelope', 'medium', 'check110', 'full', 2000, 222000, 18000),
  ('envelope', 'medium', 'check110', 'one', 500, 94000, 4500),
  ('envelope', 'medium', 'check110', 'one', 1000, 119000, 9000),
  ('envelope', 'medium', 'check110', 'one', 2000, 222000, 18000),
  ('envelope', 'medium', 'check110', 'two', 500, 94000, 4500),
  ('envelope', 'medium', 'check110', 'two', 1000, 119000, 9000),
  ('envelope', 'medium', 'check110', 'two', 2000, 222000, 18000),
  ('envelope', 'medium', 'kraft100', 'one', 500, 54000, 4500),
  ('envelope', 'medium', 'kraft100', 'one', 1000, 81000, 9000),
  ('envelope', 'medium', 'kraft100', 'one', 2000, 132000, 18000),
  ('envelope', 'medium', 'kraft100', 'two', 500, 66000, 4500),
  ('envelope', 'medium', 'kraft100', 'two', 1000, 100000, 9000),
  ('envelope', 'medium', 'kraft100', 'two', 2000, 160000, 18000),
  ('envelope', 'medium', 'kraft100', 'full', 500, 103000, 4500),
  ('envelope', 'medium', 'kraft100', 'full', 1000, 120000, 9000),
  ('envelope', 'medium', 'kraft100', 'full', 2000, 224000, 18000),
  ('envelope', 'large', 'white120', 'full', 500, 90000, 4500),
  ('envelope', 'large', 'white120', 'full', 1000, 105000, 9000),
  ('envelope', 'large', 'white120', 'full', 2000, 194000, 18000),
  ('envelope', 'large', 'white120', 'one', 500, 59000, 4500),
  ('envelope', 'large', 'white120', 'one', 1000, 90000, 9000),
  ('envelope', 'large', 'white120', 'one', 2000, 150000, 18000),
  ('envelope', 'large', 'white120', 'two', 500, 71000, 4500),
  ('envelope', 'large', 'white120', 'two', 1000, 105000, 9000),
  ('envelope', 'large', 'white120', 'two', 2000, 180000, 18000),
  ('envelope', 'large', 'white120', 'fill', 500, 132000, 4500),
  ('envelope', 'large', 'white120', 'fill', 1000, 147000, 9000),
  ('envelope', 'large', 'white120', 'fill', 2000, 236000, 18000),
  ('envelope', 'large', 'check110', 'full', 500, 94000, 4500),
  ('envelope', 'large', 'check110', 'full', 1000, 119000, 9000),
  ('envelope', 'large', 'check110', 'full', 2000, 222000, 18000),
  ('envelope', 'large', 'check110', 'one', 500, 69000, 4500),
  ('envelope', 'large', 'check110', 'one', 1000, 111000, 9000),
  ('envelope', 'large', 'check110', 'one', 2000, 192000, 18000),
  ('envelope', 'large', 'check110', 'two', 500, 81000, 4500),
  ('envelope', 'large', 'check110', 'two', 1000, 119000, 9000),
  ('envelope', 'large', 'check110', 'two', 2000, 221000, 18000),
  ('envelope', 'large', 'kraft100', 'one', 500, 59000, 4500),
  ('envelope', 'large', 'kraft100', 'one', 1000, 90000, 9000),
  ('envelope', 'large', 'kraft100', 'one', 2000, 150000, 18000),
  ('envelope', 'large', 'kraft100', 'two', 500, 72000, 4500),
  ('envelope', 'large', 'kraft100', 'two', 1000, 109000, 9000),
  ('envelope', 'large', 'kraft100', 'two', 2000, 179000, 18000),
  ('envelope', 'large', 'kraft100', 'full', 500, 103000, 4500),
  ('envelope', 'large', 'kraft100', 'full', 1000, 120000, 9000),
  ('envelope', 'large', 'kraft100', 'full', 2000, 224000, 18000),
  ('flyer', 'a5', 'art90', 'single', 4000, 45000, 9000),
  ('flyer', 'a5', 'art90', 'single', 8000, 65000, 9000),
  ('flyer', 'a5', 'art90', 'double', 4000, 59000, 9000),
  ('flyer', 'a5', 'art90', 'double', 8000, 79000, 9000),
  ('flyer', 'a5', 'snow120', 'single', 4000, 72000, 12000),
  ('flyer', 'a5', 'snow120', 'single', 8000, 97000, 12000),
  ('flyer', 'a5', 'snow120', 'double', 4000, 85000, 12000),
  ('flyer', 'a5', 'snow120', 'double', 8000, 112000, 12000),
  ('flyer', 'a5', 'art150', 'single', 4000, 85000, 15000),
  ('flyer', 'a5', 'art150', 'single', 8000, 112000, 15000),
  ('flyer', 'a5', 'art150', 'double', 4000, 97000, 15000),
  ('flyer', 'a5', 'art150', 'double', 8000, 125000, 15000),
  ('flyer', 'a4', 'art90', 'single', 2000, 45000, 9000),
  ('flyer', 'a4', 'art90', 'single', 4000, 65000, 9000),
  ('flyer', 'a4', 'art90', 'double', 2000, 59000, 9000),
  ('flyer', 'a4', 'art90', 'double', 4000, 79000, 9000),
  ('flyer', 'a4', 'snow120', 'single', 2000, 72000, 12000),
  ('flyer', 'a4', 'snow120', 'single', 4000, 97000, 12000),
  ('flyer', 'a4', 'snow120', 'double', 2000, 85000, 12000),
  ('flyer', 'a4', 'snow120', 'double', 4000, 112000, 12000),
  ('flyer', 'a4', 'art150', 'single', 2000, 85000, 15000),
  ('flyer', 'a4', 'art150', 'single', 4000, 112000, 15000),
  ('flyer', 'a4', 'art150', 'double', 2000, 97000, 15000),
  ('flyer', 'a4', 'art150', 'double', 4000, 125000, 15000);
-- 금액표 끝

-- 2) 새 주문 검사 — 봉투·전단지만 여기서 보고, 나머지 상품은 지금까지의 함수가 그대로 봅니다 ----------------------------------
create or replace function public.copybox_validate_goods_order()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_price public.goods_prices%rowtype;
begin
  if new.goods_spec is null or jsonb_typeof(new.goods_spec) <> 'object' or new.goods_spec ->> 'type' is distinct from new.product then
    raise exception '고른 상품을 다시 확인해 주세요. 새로고침 후 다시 주문해 주세요.';
  end if;
  -- 정해진 칸만 남깁니다 (손님이 다른 내용을 넣을 수 없게)
  new.goods_spec := case new.product
    when 'envelope' then jsonb_build_object('type', 'envelope', 'size', new.goods_spec -> 'size', 'paper', new.goods_spec -> 'paper', 'ink', new.goods_spec -> 'ink', 'qty', new.goods_spec -> 'qty')
    else jsonb_build_object('type', 'flyer', 'size', new.goods_spec -> 'size', 'paper', new.goods_spec -> 'paper', 'sides', new.goods_spec -> 'sides', 'qty', new.goods_spec -> 'qty', 'reportAck', new.goods_spec -> 'reportAck')
  end;
  select * into v_price from public.goods_prices g
   where g.product = new.product
     and g.size = new.goods_spec ->> 'size'
     and g.paper = new.goods_spec ->> 'paper'
     and g.finish = coalesce(new.goods_spec ->> 'ink', new.goods_spec ->> 'sides')
     and g.qty::text = new.goods_spec ->> 'qty';
  if not found then
    raise exception '종류·용지·수량을 다시 골라 주세요. 새로고침 후 다시 주문해 주세요.';
  end if;
  if new.product = 'flyer' and new.goods_spec -> 'reportAck' is distinct from 'true'::jsonb then
    raise exception '전단지 신고 확인에 체크해 주세요.';
  end if;
  if new.pickup <> 'delivery' then raise exception '봉투와 전단지는 택배로만 보내 드려요.'; end if;
  if new.first_order_discount then raise exception '첫 주문 할인은 출력·제본 주문만 받을 수 있습니다.'; end if;

  -- 상태와 다른 상품의 칸은 손님이 정할 수 없습니다.
  new.status := 'received';
  new.payment_status := 'awaiting_deposit';
  new.payment_confirmed_at := null;
  new.pdf_purge_at := null;
  new.proof_status := 'not_requested';
  new.proof_revision_count := 0;
  new.proof_confirmed_at := null;
  new.proof_confirmed_version := null;
  new.paper_size := 'A4';
  new.color_mode := 'color';
  new.sides := case new.goods_spec ->> 'sides' when 'double' then 'double' else 'single' end;
  new.pages := 1;
  new.copies := 1;
  new.color_pages := null;
  new.mono_pages := null;
  new.binding := 'none';
  new.single_volume := false;
  new.volume_ends := null;
  new.body_paper := null;
  new.cover_color := 'none';
  new.cover_pages := 0;
  new.cover_paper := null;
  new.cover_sides := null;
  new.delivery_speed := 'normal';
  new.card_paper := null;
  new.card_print := null;
  new.card_size := null;
  new.card_qty := null;

  if new.page_unit_price <> v_price.price
     or new.print_cost <> v_price.price
     or new.cover_cost <> 0
     or new.binding_unit_price <> 0
     or new.discount_amount <> 0
     or new.shipping_fee <> v_price.shipping
     or new.packaging_fee <> 0
     or new.total_price <> v_price.price + v_price.shipping then
    raise exception '견적 금액이 매장 단가와 다릅니다 (예상 %원). 새로고침 후 다시 주문해 주세요.', v_price.price + v_price.shipping;
  end if;
  return new;
end;
$$;
revoke all on function public.copybox_validate_goods_order() from public, anon, authenticated;

drop trigger if exists orders_validate_new_order on public.orders;
create trigger orders_validate_new_order
  before insert on public.orders
  for each row when (new.product not in ('envelope', 'flyer')) execute function public.copybox_validate_new_order();
drop trigger if exists orders_validate_goods_order on public.orders;
create trigger orders_validate_goods_order
  before insert on public.orders
  for each row when (new.product in ('envelope', 'flyer')) execute function public.copybox_validate_goods_order();

-- 다른 상품 주문에 goods_spec 을 넣어 보내면 비웁니다 / 내용(card_info)은 시안을 확인하는 상품만
create or replace function public.copybox_ai_order_reset()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.ai_credits_used := 0;
  if new.product not in ('envelope', 'flyer') then
    new.goods_spec := null;
  elsif new.card_info is not null then
    -- 봉투·전단지는 AI 시안 주문이 아닙니다.
    new.card_info := new.card_info - 'proofSource';
  end if;
  if not public.copybox_needs_proof(new.product) and new.card_info is not null then
    new.card_info := null;
  end if;
  return new;
end;
$$;

-- 3) 시안 함수 — 명함만 되던 것을 봉투·전단지도 되게 합니다. 본문은 그대로 두고 상품 조건만 바꿉니다 ----------------------------
do $$
declare
  v_item record;
  v_def  text;
  v_next text;
begin
  for v_item in
    select p.oid, p.proname from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.proname in ('copybox_request_card_revision', 'copybox_confirm_card_proof', 'copybox_approve_card_proof', 'copybox_require_card_proof')
  loop
    v_def := pg_get_functiondef(v_item.oid);
    if position('copybox_needs_proof' in v_def) > 0 then continue; end if;
    v_next := replace(v_def, 'v_order.product <> ''card''', 'not public.copybox_needs_proof(v_order.product)');
    v_next := replace(v_next, 'new.product = ''card''', 'public.copybox_needs_proof(new.product)');
    if v_next = v_def then raise exception '% 의 상품 조건을 찾지 못했어요.', v_item.proname; end if;
    v_next := replace(v_next, '명함 주문은 고객이', '이 주문은 고객이');
    -- 봉투는 확정 뒤 영업일 4일까지 봅니다.
    v_next := replace(v_next, '(now() + interval ''3 days'')::date', '(now() + case v_order.product when ''envelope'' then interval ''4 days'' else interval ''3 days'' end)::date');
    execute v_next;
  end loop;
end;
$$;

-- 4) 완성 사진과 택배 기록 — 인쇄소에서 바로 보내는 상품은 매장에서 찍거나 잴 수 없습니다 ------------------------------------
do $$
declare
  v_def text := pg_get_functiondef('public.copybox_limit_pickup_photos()'::regprocedure);
begin
  if position('copybox_needs_proof' in v_def) = 0 then
    if position('o.product <> ''card''' in v_def) = 0 then raise exception 'copybox_limit_pickup_photos 의 상품 조건을 찾지 못했어요.'; end if;
    execute replace(v_def, 'o.product <> ''card''', 'not public.copybox_needs_proof(o.product)');
  end if;
  select pg_get_functiondef(p.oid) into strict v_def from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.prosrc like '%v_order.product = ''card'' or v_order.pickup = ''store''%'
      or p.pronamespace = 'public'::regnamespace and p.prosrc like '%copybox_needs_proof(v_order.product) or v_order.pickup = ''store''%';
  if position('copybox_needs_proof' in v_def) = 0 then
    execute replace(v_def, 'v_order.product = ''card''', 'public.copybox_needs_proof(v_order.product)');
  end if;
end;
$$;
