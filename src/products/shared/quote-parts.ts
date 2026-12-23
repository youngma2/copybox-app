/**
 * 상품 계산기가 함께 쓰는 견적 조각 — A4 흑백 · 잉크 방식에서 똑같이 쓰던 문구를 한곳에 모았습니다.
 * (명함은 배송·제본 규칙이 달라 자기 파일에서 따로 만듭니다.)
 */

import type { BindingOption, BindingPlan } from '../../config/pricing';
import { PACKAGING_FEE, SHIPPING_FEE, SHIPPING_TOTAL } from '../../config/delivery';
import type { QuoteLine, ShippingView } from '../types';

const n = (value: number) => value.toLocaleString('ko-KR');

/** 옵션 요약 한 줄 — "제본 없음" / "크리스탈링 · 1권 2,500원" / "와이어링 · 2권 나눔 · 권당 4,500원" */
export function bindingSummary(binding: BindingOption, plan: BindingPlan): string {
  if (binding.id === 'none') return '제본 없음';
  if (plan.volumes > 1) {
    return `${binding.label} · ${plan.volumes}권으로 나눔 (권당 약 ${plan.sheetsPerVolume}장 · ${n(plan.pricePerVolume)}원)`;
  }
  return `${binding.label} · ${plan.sheetsPerVolume}장 ${n(plan.pricePerVolume)}원`;
}

/** 견적 금액표의 제본 줄 */
export function bindingQuoteLine(binding: BindingOption, plan: BindingPlan, copies: number): QuoteLine {
  const volumeText = plan.volumes > 1 ? ` × ${plan.volumes}권(분권)` : '';
  return {
    label: binding.id === 'none' ? '제본' : `${binding.label} 제본`,
    detail:
      binding.id === 'none'
        ? '낱장 출력 · 추가 비용 없음'
        : `${n(plan.pricePerVolume)}원 (1권 ${plan.sheetsPerVolume}장 · PP 커버 포함)${volumeText} × ${copies}부`,
    amount: plan.unitPrice * copies,
    testId: 'binding-cost',
  };
}

/** 택배(포장비 포함 4,000원) 안내 — 방문 수령(예전 기록)은 배송비 0원 + 고른 박스값 */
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
    chip: `택배 ${n(SHIPPING_TOTAL)}원 (포장 포함)`,
    deliveryNote:
      PACKAGING_FEE > 0
        ? `기본 택배비 ${n(SHIPPING_FEE)}원 + 박스·포장재비 ${n(PACKAGING_FEE)}원 = ${n(SHIPPING_TOTAL)}원 · 제주·도서산간은 별도 · 퀵은 착불`
        : `택배비 ${n(SHIPPING_FEE)}원 (박스·포장 포함) · 제주·도서산간은 별도 · 퀵은 착불`,
    summaryNote: '제주·도서산간·추가 박스는 별도 안내 · 퀵은 착불',
    storeNote: `방문 수령은 배송비 0원 · 박스를 고르면 포장재비 ${n(PACKAGING_FEE)}원이 더해집니다`,
  };
}
