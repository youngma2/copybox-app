-- 카피박스 20차 — 배송지 앞에 우편번호가 붙어도 첫 주문 할인의 같은 집 확인이 되게 합니다.
--
-- 주문서에 [우편번호 찾기]가 생겨 orders.address 가 '(10364) 경기 고양시 …' 모양이 됩니다.
-- 우편번호 없이 직접 적은 주소와도 비교되게, 비교할 때만 맨 앞의 (5자리)를 뺍니다. 저장된 주소는 그대로입니다.
-- 앱 src/config/first-order.ts 의 addressKey() 와 같은 규칙. schema_batch19.sql 다음에 실행 (여러 번 실행해도 안전).

create or replace function public.copybox_address_key(p_address text)
returns text
language sql
immutable
set search_path = public
as $$
  select case when char_length(k) >= 8 then k end
    from (select regexp_replace(
                   lower(regexp_replace(coalesce(p_address, ''), '^[[:space:]]*\([0-9]{5}\)', '')),
                   '[[:space:],.()]', '', 'g') as k) s;
$$;
