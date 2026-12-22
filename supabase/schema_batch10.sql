-- 카피박스 10차 DB 마이그레이션 — 결제는 카드·간편결제만 + 주문 제작 환불 제한 동의 기록
--
--   영민님 결정(2026-12-20): 온라인 결제는 카드 + 간편결제(토스페이먼츠)만. 계좌이체·무통장입금·카카오페이 송금 링크는 받지 않음.
--   work-log 06_카피박스/2026-12-20_결제방식_피클_상의.md (P2~P5, 결론 2번)
--
--   ① payment_method 에 'card'·'easy_pay' 추가, 기본값 'card'. 예전 값('bank_transfer'·'kakaopay')은 지난 주문 기록 때문에 허용만 남김.
--   ② refund_consent_at — 주문서 [필수] '주문 제작 취소·환불 제한' 동의 시각(전자상거래법 제17조 제2항 제6호, 시행령 제21조: 사전 고지 + 서면(전자문서) 동의).
--      새 주문은 이 값이 없으면 저장하지 않습니다.
--
-- 적용 순서: schema.sql → batch4 → … → batch9 → 이 파일. 여러 번 실행해도 안전합니다.

alter table public.orders drop constraint if exists orders_payment_method_check;
alter table public.orders alter column payment_method set default 'card';
alter table public.orders
  add constraint orders_payment_method_check
  check (payment_method in ('card', 'easy_pay', 'bank_transfer', 'kakaopay'));

alter table public.orders add column if not exists refund_consent_at timestamptz;
comment on column public.orders.refund_consent_at is '주문 제작 취소·환불 제한 동의 시각 (주문서 [필수] 체크, 미리 체크 없음)';

create or replace function public.copybox_require_order_consents()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.payment_method not in ('card', 'easy_pay') then
    raise exception '결제 수단은 카드 또는 간편결제만 받습니다.';
  end if;
  if new.refund_consent_at is null then
    raise exception '주문 제작 취소·환불 기준 동의가 필요합니다.';
  end if;
  -- 동의 시각은 손님 기기 시계가 아니라 DB 시각으로 남깁니다.
  new.refund_consent_at := now();
  return new;
end;
$$;

drop trigger if exists copybox_require_order_consents on public.orders;
create trigger copybox_require_order_consents
  before insert on public.orders
  for each row execute function public.copybox_require_order_consents();
