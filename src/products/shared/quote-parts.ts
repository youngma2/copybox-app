/**
 * 상품 계산기가 함께 쓰는 견적 조각 — A4 흑백 · 잉크 방식에서 똑같이 쓰던 문구를 한곳에 모았습니다.
 * (명함은 배송·제본 규칙이 달라 자기 파일에서 따로 만듭니다.)
 */

import type { BindingOption, BindingPlan } from '../../config/pricing';
import {
  PACKAGING_FEE,
  ENVELOPE_PACKAGING_FEE,
  STORE_PICKUP_NOTE,
  POST_PARCEL_NOTE,
  estimateParcel,
  parcelFee,
  shippingFeesFor,
  type PickupMethod,
  type PickupPackaging,
} from '../../config/delivery';
import type { ProductKind } from '../../config/pricing';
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
}

/** A4·잉크 공통 — 어림 무게로 우체국/반값택배 요금을 계산하고, 고른 방법을 확정합니다 */
export function parcelChoice(
  product: ProductKind,
  requested: PickupMethod,
  packaging: PickupPackaging,
  sheets: number,
  copies: number,
  bindingVolumes: number,
): ParcelChoice {
  const parcel = estimateParcel(sheets, copies, bindingVolumes);
  const half = parcelFee('gs_half', parcel);
  const pickup: PickupMethod = requested === 'gs_half' && half === null ? 'delivery' : requested;
  return {
    pickup,
    grams: parcel.grams,
    boxes: parcel.boxes,
    perBoxGrams: parcel.perBoxGrams,
    fees: shippingFeesFor(product, pickup, packaging, parcel),
    methodFees: { delivery: parcelFee('delivery', parcel), gs_half: half, store: 0 },
  };
}

/** 무게별 택배(우체국 기본 · 반값택배 선택) + 포장비 안내 — 방문 수령은 택배비·포장비 0원 */
export function parcelShippingView(
  fees: { shippingFee: number; packagingFee: number; total: number },
  isStore: boolean,
  choice?: Pick<ParcelChoice, 'pickup' | 'grams' | 'boxes' | 'perBoxGrams' | 'methodFees'>,
): ShippingView {
  const isHalf = choice?.pickup === 'gs_half';
  const weight = choice ? ` · ${parcelSizeText(choice)}` : '';
  return {
    deliveryLabel: isHalf ? '택배비 (GS25 반값택배)' : '택배비 (우체국)',
    deliveryFee: fees.shippingFee,
    packagingLabel: isStore ? '포장재비 (박스)' : '포장비 (봉투·박스)',
    packagingFee: fees.packagingFee,
    total: fees.total,
    chip: `택배비 무게별 + 포장비 ${n(ENVELOPE_PACKAGING_FEE)}~${n(PACKAGING_FEE)}원`,
    deliveryNote: `${isHalf ? '' : `${POST_PARCEL_NOTE} `}택배비는 무게별 실제 요금 그대로${weight} · 포장비(안전봉투 ${n(ENVELOPE_PACKAGING_FEE)}원 · 상자마다 ${n(PACKAGING_FEE)}원) 따로 · 제주·도서산간은 별도 안내 · 퀵은 착불`,
    summaryNote: `${isHalf ? '반값택배는 접수 후 약 4일, 고르신 GS25에서 찾기' : '우체국 등기소포, 보통 다음 날 도착'}${weight} · 제주·도서산간은 별도 안내`,
    storeNote: STORE_PICKUP_NOTE,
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
      store: '매장에서 찾기 · 시간은 주문 뒤 문의로',
    },
  };
}
