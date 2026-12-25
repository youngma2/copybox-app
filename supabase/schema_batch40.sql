-- 카피박스 40차 — 등록번호가 필요한 명함(중고차 매매·폐차·철거)의 확인 기록 (영민님 2026-12-26)
--
--   orders.card_info.license = { trade, number, agreedAt, version }
--   agreedAt 은 손님 기기 시계가 아니라 DB 시각으로 남깁니다. 번호나 문구 버전(src/config/license.ts LICENSE_VERSION)이 없으면 주문을 받지 않습니다.
--   명함 정보(card_info)와 함께 보관하고 함께 지웁니다.
--
-- 적용 순서: 번호 순서대로. 여러 번 실행해도 안전합니다.

create or replace function public.copybox_stamp_card_license()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_license jsonb := new.card_info -> 'license';
begin
  if v_license is null then
    return new;
  end if;
  if jsonb_typeof(v_license) <> 'object'
     or coalesce(v_license ->> 'trade', '') not in ('usedcar', 'scrap', 'demolish')
     or coalesce(v_license ->> 'number', '') !~ '[0-9]'
     or length(v_license ->> 'number') > 40 then
    raise exception '명함 업종의 등록번호가 필요합니다.';
  end if;
  if coalesce(v_license ->> 'agreedAt', '') = '' or coalesce(v_license ->> 'version', '') !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception '등록 업체 확인이 필요합니다.';
  end if;
  new.card_info := jsonb_set(new.card_info, '{license,agreedAt}', to_jsonb(to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')));
  return new;
end;
$$;

drop trigger if exists copybox_stamp_card_license on public.orders;
create trigger copybox_stamp_card_license
  before insert on public.orders
  for each row execute function public.copybox_stamp_card_license();
