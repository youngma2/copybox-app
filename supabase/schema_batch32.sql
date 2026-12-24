-- 카피박스 32차: GS25 반값택배 제주·섬 점포 추가 요금 (24차 뒤에 실행, 두 번 실행해도 됩니다)
--
-- 2026-12-25 공식 화면 확인:
--   · GS25 반값택배 내륙→제주·도서 3,600 / 4,000 / 4,400원 = 육지 요금 + 1,700원
--     https://www.cvsnet.co.kr/service/slow-delivery/use/contentsid/274/index.do
--   · 우체국 창구 등기소포 육지→제주는 육지와 같은 요금이라 바꿀 것이 없습니다.
--     https://parcel.epost.go.kr/parcel/use_guide/charge_1.jsp
--
-- ⚠ 숫자·지역 이름은 src/config/delivery.ts 의 GS_FAR_EXTRA · GS_FAR_STORE 와 같아야 합니다.

create or replace function public.copybox_gs_far_extra()
returns integer language sql immutable set search_path = public
as $$ select 1700 $$;

-- 점포 이름만 보고 아는 제주·섬 점포
create or replace function public.copybox_gs_far_store(p_address text)
returns boolean language sql immutable set search_path = public
as $$ select coalesce(p_address, '') ~ '제주|서귀포|울릉|연평|백령' $$;

-- 반값택배에 더할 금액. 점포 이름에 제주·섬이 있으면 꼭 더하고, 이름에 안 드러나면 손님이 체크해 더 낸 금액도 받습니다.
create or replace function public.copybox_gs_far_fee(p_pickup text, p_address text, p_paid integer, p_base integer)
returns integer language sql immutable set search_path = public
as $$
  select case
    when p_pickup = 'gs_half' and (public.copybox_gs_far_store(p_address) or p_paid = p_base + public.copybox_gs_far_extra())
      then public.copybox_gs_far_extra()
    else 0 end
$$;

-- 금액 검사 함수에는 한 줄만 끼웁니다. 함수 내용을 여기에 또 적으면 앞 파일의 수정을 되돌릴 수 있어서입니다.
do $$
declare
  v_def    text := pg_get_functiondef('public.copybox_validate_new_order()'::regprocedure);
  v_anchor text := 'if v_ship is null then';
begin
  if position('copybox_gs_far_fee' in v_def) > 0 then return; end if;
  if (length(v_def) - length(replace(v_def, v_anchor, ''))) / length(v_anchor) <> 1 then
    raise exception 'copybox_validate_new_order 의 택배비 줄을 찾지 못했어요. 24차를 먼저 실행해 주세요.';
  end if;
  execute replace(v_def, v_anchor,
    'v_ship := v_ship + public.copybox_gs_far_fee(new.pickup, new.address, new.shipping_fee, v_ship);' || chr(10) || '    ' || v_anchor);
end;
$$;
