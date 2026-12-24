/**
 * 첫 주문 할인 (영민님 결정 2026-12-24)
 *
 * 출력비 + 제본비(표지 인쇄 포함, 택배비·포장비 제외)가 10,000원 이상이면 2,000원 할인.
 * 가족마다 첫 주문 한 번, 처음 50가족까지. 여유 제작 특가와 함께 쓸 수 없고 명함은 제외.
 *
 * 숫자는 DB copybox_first_order_basis() (schema_batch19.sql) 와 같아야 합니다.
 * 운영 모드에서 켜고 끄기는 DB(first_order_promo)에서만 합니다. 자격과 금액도 DB가 마지막으로 확인합니다.
 */
export const FIRST_ORDER = {
  amount: 2000,
  minAmount: 10000,
  maxFamilies: 50,
};

/** 시안 모드에서만 쓰는 켜기 — 화면 확인용 빌드에 VITE_FIRST_ORDER_DEMO=1 */
export const FIRST_ORDER_DEMO_ON = import.meta.env.VITE_FIRST_ORDER_DEMO === '1';

/** DB copybox_check_first_order() 가 돌려주는 안내와 같은 문장 */
export const FIRST_ORDER_REJECTED =
  '첫 주문 할인을 받을 수 없는 주문이에요. 이미 주문하신 적이 있거나 할인이 끝났어요. 할인을 뺀 금액을 확인하고 다시 눌러 주세요.';

/** 배송지 비교용 — DB copybox_address_key() (schema_batch20.sql) 와 같은 규칙 (맨 앞 우편번호는 빼고, 너무 짧으면 비교하지 않음) */
export function addressKey(address: string | null): string | null {
  const key = (address ?? '').replace(/^\s*\([0-9]{5}\)/, '').toLowerCase().replace(/[\s,.()]/g, '');
  return key.length >= 8 ? key : null;
}
