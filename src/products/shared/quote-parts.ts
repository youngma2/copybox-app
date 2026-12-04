/**
 * 상품 계산기가 함께 쓰는 견적 조각 — A4 흑백 · 잉크 방식에서 똑같이 쓰던 문구를 한곳에 모았습니다.
 * (명함은 배송·제본 규칙이 달라 자기 파일에서 따로 만듭니다.)
 */

import type { BindingOption } from '../../config/pricing';
import { PACKAGING_FEE, SHIPPING_FEE, SHIPPING_TOTAL } from '../../config/delivery';
import type { QuoteLine, ShippingView } from '../types';

const n = (value: number) => value.toLocaleString('ko-KR');

/** 옵션 요약 한 줄 — "제본 없음" / "스프링 (1,500원~)" */
export function bindingSummary(binding: BindingOption): string {
  return binding.id === 'none' ? '제본 없음' : `${binding.label}${binding.startingAt ? ' (1,500원~)' : ''}`;
}

/** 견적 금액표의 제본 줄 */
export function bindingQuoteLine(binding: BindingOption, copies: number, note: string): QuoteLine {
  return {
    label: binding.id === 'none' ? '제본' : `${binding.label} 제본`,
    detail: binding.price === 0 ? '낱장 출력 · 추가 비용 없음' : `${n(binding.price)}원~ × ${copies}부 · ${note}`,
    amount: binding.price * copies,
    testId: 'binding-cost',
  };
}

/** 택배(4,000원 + 포장 1,000원) / 방문 수령(배송비 0원 + 고른 박스값) 안내 */
export function parcelShippingView(
  fees: { shippingFee: number; packagingFee: number; total: number },
  isStore: boolean,
): ShippingView {
  return {
    deliveryLabel: '택배비',
    deliveryFee: fees.shippingFee,
    packagingLabel: isStore ? '포장재비 (박스)' : '박스 · 포장재비',
    packagingFee: fees.packagingFee,
    total: fees.total,
    chip: `택배+포장 ${n(SHIPPING_TOTAL)}원`,
    deliveryNote: `기본 택배비 ${n(SHIPPING_FEE)}원 + 박스·포장재비 ${n(PACKAGING_FEE)}원 = ${n(SHIPPING_TOTAL)}원 · 제주·도서산간은 별도 · 퀵은 착불`,
    summaryNote: '제주·도서산간·추가 박스는 별도 안내 · 퀵은 착불',
    storeNote: `방문 수령은 배송비 0원 · 박스를 고르면 포장재비 ${n(PACKAGING_FEE)}원이 더해집니다`,
  };
}
