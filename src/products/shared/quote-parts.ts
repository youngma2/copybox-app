/**
 * 상품 계산기가 함께 쓰는 견적 조각 — A4 흑백 · 안료 잉크에서 똑같이 쓰던 문구를 한곳에 모았습니다.
 * (명함은 배송·제본 규칙이 달라 자기 파일에서 따로 만듭니다.)
 */

import type { GoodsKind } from '../../config/goods';
import type { BindingOption, BindingPlan } from '../../config/pricing';
import {
  ECO_DISCOUNT_RATE,
  PACKAGING_FEE,
  ENVELOPE_PACKAGING_FEE,
  STORE_PICKUP_NOTE,
  PARCEL_FEE_NOTE,
  FAR_FEE_NOTE,
  estimateParcel,
  packagingFeeFor,
  parcelFee,
  shippingFeesFor,
  type PickupMethod,
  type PickupPackaging,
} from '../../config/delivery';
import type { ProductKind } from '../../config/pricing';
import type { QuoteLine, QuoteView, ShippingView } from '../types';

const n = (value: number) => value.toLocaleString('ko-KR');

/** 옵션 요약 한 줄 — "제본 없음" / "크리스탈링 · 1권 2,500원" / "와이어링 · 2권 나눔 · 권당 4,500원" */
export function bindingSummary(binding: BindingOption, plan: BindingPlan): string {
  if (binding.id === 'none') return '제본 없음';
  if (plan.volumes > 1) {
    return `${binding.label} · ${plan.volumes}권으로 나눔 (권당 약 ${plan.sheetsPerVolume}장 · ${n(plan.pricePerVolume)}원)`;
  }
  if (plan.singleVolume) return `${binding.label} · 한 권으로(손님 요청) · ${plan.sheetsPerVolume}장 ${n(plan.pricePerVolume)}원`;
  return `${binding.label} · ${plan.sheetsPerVolume}장 ${n(plan.pricePerVolume)}원`;
}

/** 1부 금액표의 쪽당 줄 — "컬러 표지 · 단면 · 아트지 200g/㎡" / "500원 × 1쪽" */
export function pageLine(label: string, unit: number, pages: number, testId: string): QuoteLine {
  return { label, detail: `${n(unit)}원 × ${pages}쪽`, amount: unit * pages, testId };
}

/** 1부 금액표의 제본 줄 */
export function bindingQuoteLine(binding: BindingOption, plan: BindingPlan): QuoteLine {
  if (binding.id === 'none') return { label: '제본 없음', detail: '낱장 출력', amount: 0, testId: 'binding-cost' };
  return {
    label: `${binding.label} 제본`,
    detail:
      plan.volumes > 1
        ? `${plan.volumes}권 × ${n(plan.pricePerVolume)}원 (권당 약 ${plan.sheetsPerVolume}장)`
        : `${plan.sheetsPerVolume}장${plan.singleVolume ? ' · 한 권으로' : ''} · PP 커버 포함`,
    amount: plan.unitPrice,
    testId: 'binding-cost',
  };
}

/** 알뜰 출고 1부 할인 — 1부 금액에서 원 단위로 반올림한 뒤 부수를 곱합니다 (DB copybox_validate_new_order() 와 같은 순서) */
export function ecoUnitDiscount(unitCost: number): number {
  return Math.round((unitCost * Math.round(ECO_DISCOUNT_RATE * 100)) / 100);
}

/** 한 권(한 부) 금액 × 부수 — 제본 없음이나 여러 권으로 나눈 주문은 "한 부" */
export function perCopyView(binding: BindingOption, plan: BindingPlan, amount: number, copies: number): QuoteView['perCopy'] {
  return { label: binding.id !== 'none' && plan.volumes === 1 ? '한 권' : '한 부', amount, copies };
}

/** 무게(g) 안내 — 980g / 2.8kg */
export function gramsLabel(grams: number): string {
  return grams < 1000 ? `${grams}g` : `${(Math.round(grams / 100) / 10).toLocaleString('ko-KR')}kg`;
}

/** "어림 무게 1.2kg" / "상자 2개 · 상자당 약 7.1kg" */
export function parcelSizeText(parcel: { boxes: number; grams: number; perBoxGrams: number }): string {
  return parcel.boxes > 1
    ? `상자 ${parcel.boxes}개 · 상자당 약 ${gramsLabel(parcel.perBoxGrams)}`
    : `어림 무게 ${gramsLabel(parcel.grams)}`;
}

export interface ParcelChoice {
  /** 실제로 적용한 수령 방법 (반값택배를 고를 수 없는 무게면 우체국) */
  pickup: PickupMethod;
  grams: number;
  /** 상자 수 */
  boxes: number;
  /** 상자 1개 어림 무게 (g) */
  perBoxGrams: number;
  fees: { shippingFee: number; packagingFee: number; total: number };
  methodFees: Partial<Record<PickupMethod, number | null>>;
  /** 이 주문을 포장할 때 금액 — 방문 수령 포장 고르기에 씁니다 */
  wrapFee: number;
}

/** A4·잉크 공통 — 어림 무게로 우체국/반값택배 요금을 계산하고, 고른 방법을 확정합니다 */
export function parcelChoice(
  product: Exclude<ProductKind, GoodsKind>,
  requested: PickupMethod,
  packaging: PickupPackaging,
  sheets: number,
  copies: number,
  bindingVolumes: number,
  artSheets: number,
  /** 받을 GS25 가 제주·섬 점포 */
  gsFar = false,
): ParcelChoice {
  const parcel = estimateParcel(sheets, copies, bindingVolumes, artSheets);
  const half = parcelFee('gs_half', parcel, gsFar);
  const pickup: PickupMethod = requested === 'gs_half' && half === null ? 'delivery' : requested;
  return {
    pickup,
    grams: parcel.grams,
    boxes: parcel.boxes,
    perBoxGrams: parcel.perBoxGrams,
    fees: shippingFeesFor(product, pickup, packaging, parcel, gsFar),
    methodFees: { delivery: parcelFee('delivery', parcel), gs_half: half, store: 0 },
    wrapFee: packagingFeeFor(parcel),
  };
}

/** 무게별 택배(우체국 기본 · 반값택배 선택) + 포장비 안내 — 방문 수령은 택배비 0원, 포장은 고를 때만 */
export function parcelShippingView(
  fees: { shippingFee: number; packagingFee: number; total: number },
  choice?: Pick<ParcelChoice, 'pickup' | 'grams' | 'boxes' | 'perBoxGrams' | 'methodFees' | 'wrapFee'>,
): ShippingView {
  const isHalf = choice?.pickup === 'gs_half';
  return {
    deliveryLabel: isHalf ? '택배비 (GS25 반값택배)' : '택배비 (우체국)',
    deliveryFee: fees.shippingFee,
    packagingLabel: '포장비 (봉투·박스)',
    packagingFee: fees.packagingFee,
    total: fees.total,
    chip: `택배비 무게별 + 포장비 ${n(ENVELOPE_PACKAGING_FEE)}~${n(PACKAGING_FEE)}원`,
    deliveryNote: `${PARCEL_FEE_NOTE} 퀵은 착불이에요.`,
    summaryNote: `${choice ? `${parcelSizeText(choice)} · ` : ''}${FAR_FEE_NOTE}`,
    storeNote: STORE_PICKUP_NOTE,
    wrapFee: choice?.wrapFee,
    weightGrams: choice?.grams,
    boxes: choice?.boxes,
    methodFees: choice?.methodFees,
    methodNotes: {
      delivery: '집 앞 · 보통 다음 날',
      gs_half:
        choice && choice.methodFees.gs_half === null
          ? choice.boxes > 1
            ? '상자가 여러 개라 고를 수 없어요'
            : '5kg 넘어 고를 수 없어요'
          : '편의점에서 찾기 · 약 4일',
      store: '매장 앞 캐비닛에서 · 다 되면 알림',
    },
  };
}
