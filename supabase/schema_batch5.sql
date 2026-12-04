-- 카피박스 5차 DB 마이그레이션 — 주문 금액·상태 서버 검증 (Supabase 운영 모드용)
--
--   · 손님 브라우저가 보낸 금액을 그대로 믿지 않고, DB가 단가표로 다시 계산해 맞는지 확인합니다.
--     (페이지 수·부수·옵션을 바꿔 0원 주문을 넣는 위조를 막습니다.)
--   · 결제 상태·시안 상태·주문 상태는 손님이 정할 수 없습니다. 새 주문은 항상
--     접수(received) · 입금 대기(awaiting_deposit) · 명함은 시안 준비 중(not_requested) 으로 시작합니다.
--   · 예전 단가 check(흑백 50/40·컬러 300/250 고정, 단가 0원 금지)를 지워
--     명함·잉크 흑백·잉크 혼합 주문이 저장되도록 합니다.
--
-- 적용 순서: schema.sql → schema_batch4.sql → 이 파일. 여러 번 실행해도 안전합니다.
--
-- ⚠ 단가를 바꿀 때는 앱 설정(src/config/pricing.ts · inkjet.ts · business-card.ts · delivery.ts)과
--   아래 copybox_validate_new_order() 의 숫자를 함께 고쳐야 합니다. 둘이 다르면 새 주문이 거절됩니다.

-- 1) 예전 단가 check 정리 ------------------------------------------------------
-- 단가 검증은 아래 트리거가 상품별로 합니다.
alter table public.orders drop constraint if exists orders_page_price_matches_options;

-- 혼합 주문은 1페이지 단가가 없어 0원으로 저장합니다(컬러·흑백 쪽수별로 따로 계산).
alter table public.orders drop constraint if exists orders_page_unit_price_check;
alter table public.orders
  add constraint orders_page_unit_price_check check (page_unit_price >= 0);

-- 혼합은 컬러 최대 2,000쪽 + 흑백 최대 2,000쪽이라 전체 쪽수가 2,000을 넘을 수 있습니다.
alter table public.orders drop constraint if exists orders_pages_check;
alter table public.orders
  add constraint orders_pages_check check (pages between 1 and 4000);

-- 2) 새 주문 검증 트리거 -------------------------------------------------------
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

  -- 제본 1부 금액 — 스프링·와이어는 사이즈별 금액 확정 전까지 1,500원
  v_binding := case new.binding when 'none' then 0 when 'coil' then 1500 when 'wire' then 1500 end;
  if v_binding is null or new.binding_unit_price <> v_binding then
    raise exception '제본 금액이 단가표와 다릅니다. 새로고침 후 다시 주문해 주세요.';
  end if;

  if new.product = 'print' then
    -- A4 흑백 출력: 단면 50원 · 양면 40원 / 페이지, 여유 제작 특가는 (출력비+제본비) 10% 할인
    if new.color_mode <> 'mono' then
      raise exception 'A4 출력은 흑백만 주문할 수 있습니다.';
    end if;
    v_unit := case new.sides when 'single' then 50 else 40 end;
    v_print := v_unit * new.pages * new.copies;
    if new.delivery_speed = 'eco' then
      v_discount := round((v_print + v_binding * new.copies) * 0.1);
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

  v_total := v_print + v_binding * new.copies - v_discount + v_ship + v_pack;

  if new.page_unit_price <> v_unit
     or new.print_cost <> v_print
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
  '새 주문의 금액을 단가표로 다시 계산해 검증하고, 결제·시안·주문 상태를 초기값으로 고정합니다 (손님 위조 방지).';

-- 3) 고객 요약 뷰 — 취소된 주문은 주문 수(이력)에는 넣고, 금액 합계에서는 뺍니다 -------
create or replace view public.copybox_customer_overview
with (security_invoker = true) as
select
  c.id                                   as customer_id,
  c.name,
  c.phone,
  c.provider,
  count(o.id)                            as order_count,
  coalesce(sum(o.total_price) filter (where o.status <> 'canceled'), 0)::bigint as total_amount,
  max(o.created_at)                      as last_order_at
from public.customers c
left join public.orders o on o.customer_id = c.id
where c.deleted_at is null
group by c.id, c.name, c.phone, c.provider;

-- 4) 로그인 설정 메모 ---------------------------------------------------------
--   · 비회원 주문: Supabase 대시보드 > Authentication > Sign In / Providers 에서
--     "Allow anonymous sign-ins" 를 켭니다. 앱이 주문 직전에 손님용 익명 계정을 자동으로 만듭니다.
--     (같은 기기·브라우저에서는 주문 이력이 그대로 보입니다. 다른 기기 조회는 카카오 등 로그인 연결 후)
--   · 익명 가입 남용을 막으려면 같은 화면의 Rate limits / CAPTCHA 설정을 함께 켜 두세요.
--   · 사장님 계정: Authentication > Users 에서 이메일·비밀번호 계정을 만든 뒤
--       insert into public.staff_members (user_id, name)
--       select id, '카피박스 사장님' from auth.users where email = '사장님로그인메일';
--     관리자 화면(#/admin)에서 그 이메일·비밀번호로 로그인합니다.
