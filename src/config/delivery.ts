/**
 * 수령 방법 · 택배비 · 포장비 · 출고 속도 설정 (설정·규칙층)
 *
 * 택배비 기준 (2026-12-23 영민님 확정, work-log 06_카피박스/2026-12-23_무게별_택배비.md):
 *   · 우체국 창구접수 등기소포가 기본(집 앞, 보통 다음 날), GS25 반값택배는 손님이 고르는 선택지
 *     (고른 GS25 편의점에서 찾음, 접수 후 약 4일, 5kg까지).
 *   · 둘 다 무게별 실제 요금을 그대로 받습니다 (아래 POST_PARCEL_TIERS · GS_HALF_TIERS).
 *   · 포장비(봉투·박스)는 택배비와 다른 줄로 따로 받습니다 (A4·잉크 PACKAGING_FEE).
 *   · 무게는 주문 내용으로 어림합니다 (estimateParcelGrams): A4 1장 5g · 제본 1권 50g · 봉투 30g(2kg 넘으면 박스 250g).
 *   · 제주·도서산간은 별도 안내. 퀵은 착불. 방문 수령은 받지 않습니다 ('store' 는 예전 주문 기록용).
 *
 * 명함은 인쇄소가 손님에게 바로 보내는 택배 배송 3,000원 그대로입니다.
 *
 * ⚠ 금액을 바꾸면 supabase/schema_batch11.sql 의 copybox_parcel_fee()·copybox_validate_new_order() 숫자도 같이 고쳐야 합니다
 *   (DB가 새 주문 금액을 다시 계산해 검증하므로, 둘이 다르면 주문이 거절됩니다).
 */

import type { ProductKind } from './pricing';

/** delivery = 우체국 등기소포(집 앞) · gs_half = GS25 반값택배(편의점 수령) · store = 예전 방문 수령 기록 */
export type PickupMethod = 'store' | 'delivery' | 'gs_half';
export type DeliverySpeed = 'normal' | 'eco';
/** 방문 수령 포장재 — 박스 있음(+1,000원) / 박스 없음(0원) */
export type PickupPackaging = 'box' | 'none';

export const PICKUP_LABEL: Record<PickupMethod, string> = {
  store: '매장 방문 수령',
  delivery: '택배 (집 앞 배송)',
  gs_half: 'GS25 반값택배 (편의점 수령)',
};

/** 주문서 버튼에 쓰는 짧은 이름 */
export const PICKUP_SHORT: Record<PickupMethod, string> = {
  store: '방문 수령',
  delivery: '우체국 택배',
  gs_half: '반값택배',
};

/** 무게 구간별 실제 요금 — 무게(g)가 maxGrams 이하이면 fee 원 */
export interface ParcelTier {
  maxGrams: number;
  fee: number;
}

/** 우체국 창구접수 등기소포 (3kg 구간은 세 변 합 80cm까지) */
export const POST_PARCEL_TIERS: ParcelTier[] = [
  { maxGrams: 3000, fee: 4000 },
  { maxGrams: 5000, fee: 4500 },
  { maxGrams: 7000, fee: 5000 },
  { maxGrams: 10000, fee: 6000 },
  { maxGrams: 15000, fee: 7000 },
  { maxGrams: 20000, fee: 8000 },
  { maxGrams: 25000, fee: 11000 },
  { maxGrams: 30000, fee: 13000 },
];

/** GS25 반값택배 (내륙끼리, 5kg · 세 변 합 80cm까지) */
export const GS_HALF_TIERS: ParcelTier[] = [
  { maxGrams: 500, fee: 1900 },
  { maxGrams: 1000, fee: 2300 },
  { maxGrams: 5000, fee: 2700 },
];

/** 반값택배 최대 무게 (g) — 넘으면 우체국만 고를 수 있습니다 */
export const GS_HALF_MAX_GRAMS = GS_HALF_TIERS[GS_HALF_TIERS.length - 1].maxGrams;

export const GS_HALF_NOTE =
  '반값택배는 접수 후 약 4일 걸리며, 고르신 GS25 편의점에서 찾으셔야 해요. 택배사 사정에 따라 기간이 바뀔 수 있어요.';
export const POST_PARCEL_NOTE = '우체국 등기소포로 집 앞까지 보내 드려요. 보통 접수 다음 날 도착해요.';

/** 포장비 (원) — A4 출력·잉크 방식, 택배비와 따로 받습니다 (2026-12-23 제안값, 영민님 확인 전) */
export const PACKAGING_FEE = 500;

/** 어림 무게 기준 (g) — DB copybox_parcel_grams() 와 같게 */
export const PARCEL_WEIGHT = {
  /** A4 80g 용지 1장 */
  sheet: 5,
  /** 제본 1권 (PP 커버 2장 + 링) */
  bindingVolume: 50,
  /** 안전봉투 */
  envelope: 30,
  /** 박스 (내용물이 boxOverGrams 를 넘을 때) */
  box: 250,
  boxOverGrams: 2000,
} as const;

/** 주문 1건의 어림 무게 (g, 포장 포함) */
export function estimateParcelGrams(sheetsPerCopy: number, copies: number, bindingVolumes: number): number {
  const contents =
    Math.max(1, Math.floor(sheetsPerCopy)) * Math.max(1, Math.floor(copies)) * PARCEL_WEIGHT.sheet +
    Math.max(0, Math.floor(bindingVolumes)) * Math.max(1, Math.floor(copies)) * PARCEL_WEIGHT.bindingVolume;
  return contents + (contents > PARCEL_WEIGHT.boxOverGrams ? PARCEL_WEIGHT.box : PARCEL_WEIGHT.envelope);
}

/**
 * 무게별 택배비. 우체국은 30kg을 넘으면 상자를 나눠(상자 수 = 올림(무게 ÷ 30kg), 고르게) 상자마다 받습니다.
 * 반값택배는 5kg을 넘으면 null (고를 수 없음).
 */
export function parcelFee(method: 'delivery' | 'gs_half', grams: number): number | null {
  const weight = Math.max(1, Math.ceil(grams));
  const tiers = method === 'gs_half' ? GS_HALF_TIERS : POST_PARCEL_TIERS;
  const max = tiers[tiers.length - 1].maxGrams;
  if (weight > max) {
    if (method === 'gs_half') return null;
    const boxes = Math.ceil(weight / max);
    const per = Math.ceil(weight / boxes);
    return (tiers.find((tier) => per <= tier.maxGrams) ?? tiers[tiers.length - 1]).fee * boxes;
  }
  return (tiers.find((tier) => weight <= tier.maxGrams) ?? tiers[tiers.length - 1]).fee;
}

/** 새 주문에서 고를 수 있는 수령 방법 — 우체국 기본, 반값택배 선택 (방문 수령은 2026-12-23부터 받지 않음) */
export const ORDER_PICKUP_METHODS: PickupMethod[] = ['delivery', 'gs_half'];

/** 가장 가벼운 주문의 우체국 택배비 (안내용) */
export const SHIPPING_FEE = POST_PARCEL_TIERS[0].fee;
/** 가장 가벼운 주문의 우체국 택배비 + 포장비 (안내용) */
export const SHIPPING_TOTAL = SHIPPING_FEE + PACKAGING_FEE;

/** 방문 수령 포장재(박스) 금액 (원) — 예전 주문 기록용 */
export const PICKUP_PACKAGING_FEE = 1000;

export const PICKUP_PACKAGING_OPTIONS: { id: PickupPackaging; label: string; fee: number }[] = [
  { id: 'box', label: `박스 있음 (+${PICKUP_PACKAGING_FEE.toLocaleString('ko-KR')}원)`, fee: PICKUP_PACKAGING_FEE },
  { id: 'none', label: '박스 없음 (0원)', fee: 0 },
];

export function pickupPackagingOption(id: PickupPackaging | string | null | undefined) {
  return PICKUP_PACKAGING_OPTIONS.find((option) => option.id === id) ?? PICKUP_PACKAGING_OPTIONS[0];
}

export function pickupPackagingFee(id: PickupPackaging | string | null | undefined): number {
  return pickupPackagingOption(id).fee;
}

/** 명함 배송비 (원) — 인쇄소가 바로 보내는 택배 배송이라 포장재비 없이 배송비만 받습니다. */
export const CARD_SHIPPING_FEE = 3000;
export const CARD_PACKAGING_FEE = 0;

export const CARD_SHIPPING_NOTE =
  '명함은 택배 배송으로 보내 드려 배송비 3,000원만 받습니다 (포장재비 없음, 방문 수령 없음) · 제주·도서산간은 별도 안내';

/**
 * 상품별 수령 비용 — 명함은 택배 배송비 3,000원,
 * A4·잉크 방식은 무게별 택배비(우체국/반값택배) + 포장비 500원 / 방문 수령(예전 기록)은 고른 박스값만.
 * 반값택배를 고를 수 없는 무게면 우체국 요금으로 계산합니다(화면에서 반값택배 버튼을 막음).
 */
export function shippingFeesFor(
  product: ProductKind,
  pickup: PickupMethod,
  packaging: PickupPackaging = 'none',
  grams = 0,
): { shippingFee: number; packagingFee: number; total: number } {
  if (product === 'card') {
    return { shippingFee: CARD_SHIPPING_FEE, packagingFee: CARD_PACKAGING_FEE, total: CARD_SHIPPING_FEE + CARD_PACKAGING_FEE };
  }
  if (pickup === 'store') {
    const boxFee = pickupPackagingFee(packaging);
    return { shippingFee: 0, packagingFee: boxFee, total: boxFee };
  }
  const shippingFee = (pickup === 'gs_half' ? parcelFee('gs_half', grams) : null) ?? (parcelFee('delivery', grams) as number);
  return { shippingFee, packagingFee: PACKAGING_FEE, total: shippingFee + PACKAGING_FEE };
}

const n = (value: number) => value.toLocaleString('ko-KR');

export const SHIPPING_NOTE = `택배비는 무게별 실제 요금 그대로(우체국 3kg까지 ${n(SHIPPING_FEE)}원 · 반값택배 500g까지 ${n(GS_HALF_TIERS[0].fee)}원) + 포장비 ${n(PACKAGING_FEE)}원 · 제주·도서산간은 별도 안내 · 매장 방문 수령은 받지 않습니다 · 퀵은 착불`;

/** 무게 구간 안내 한 줄 — "~3kg 4,000원 · ~5kg 4,500원 …" */
export function parcelTierText(tiers: ParcelTier[]): string {
  return tiers
    .map((tier) => `~${tier.maxGrams >= 1000 ? `${tier.maxGrams / 1000}kg` : `${tier.maxGrams}g`} ${n(tier.fee)}원`)
    .join(' · ');
}

export const SHIPPING_DETAIL = [
  { label: '우체국 택배 (집 앞, 보통 다음 날)', value: SHIPPING_FEE, note: `무게별 · ${parcelTierText(POST_PARCEL_TIERS.slice(0, 4))} …` },
  { label: 'GS25 반값택배 (편의점 수령, 약 4일)', value: GS_HALF_TIERS[0].fee, note: `무게별 · ${parcelTierText(GS_HALF_TIERS)} (5kg까지)` },
  { label: '포장비 (봉투·박스)', value: PACKAGING_FEE, note: '택배비와 따로 받습니다' },
];

export const SHIPPING_EXTRA_NOTE =
  '제주 +3,000~4,000원 · 도서산간 +4,000원은 따로 안내드립니다.';

/** 여유 제작 특가 할인율 — 출력비 + 제본비에서 10% (배송비·포장비 제외) */
export const ECO_DISCOUNT_RATE = 0.1;

export interface DeliverySpeedOption {
  id: DeliverySpeed;
  emoji: string;
  label: string;
  short: string;
  sub: string;
  /** 출고 기준 영업일 */
  businessDays: number;
  note: string;
}

export const DELIVERY_SPEED_OPTIONS: DeliverySpeedOption[] = [
  {
    id: 'normal',
    emoji: '🚀',
    label: '일반 출고 (1~2일)',
    short: '일반 출고',
    sub: '영업일 1~2일 내 출고',
    businessDays: 2,
    note: '접수 순서대로 바로 작업합니다. 추가 할인은 없습니다.',
  },
  {
    id: 'eco',
    emoji: '🌿',
    label: '여유 제작 특가 (영업일 4일 내 출고 · 출력·제본비 10% 할인)',
    short: '여유 제작 특가',
    sub: '영업일 4일 내 출고 · 출력·제본비 10% 할인',
    businessDays: 4,
    note: '급하지 않은 주문을 모아 정성껏 인쇄합니다. 할인은 배송비(포장·배송비)를 뺀 출력비·제본비에만 적용되고, 작업 일정에 따라 조기 출고될 수 있습니다.',
  },
];

export function deliverySpeedOption(speed: DeliverySpeed): DeliverySpeedOption {
  return DELIVERY_SPEED_OPTIONS.find((option) => option.id === speed) ?? DELIVERY_SPEED_OPTIONS[0];
}

/** 주말(토·일)을 빼고 영업일을 더합니다. 공휴일은 아직 반영하지 않습니다(추후 설정에서 추가). */
export function addBusinessDays(base: Date, days: number): Date {
  const result = new Date(base.getTime());
  let added = 0;
  while (added < days) {
    result.setDate(result.getDate() + 1);
    const day = result.getDay();
    if (day !== 0 && day !== 6) added += 1;
  }
  return result;
}

/** 출고 마감일 (영업일 기준) */
export function dueShipDate(createdAt: Date | string, speed: DeliverySpeed): Date {
  const base = typeof createdAt === 'string' ? new Date(createdAt) : createdAt;
  return addBusinessDays(base, deliverySpeedOption(speed).businessDays);
}

/**
 * 명함 출고 마감일 — 시안 확정일(확정 전이면 오늘)부터 영업일 2~3일.
 * 확정 전에는 "시안 확정 후 영업일 2~3일 출고"로만 안내합니다.
 */
export function cardDueShipDate(from: Date | string, businessDays = 3): Date {
  const base = typeof from === 'string' ? new Date(from) : from;
  return addBusinessDays(base, businessDays);
}

/** 출고·배송 완료 후 PDF 원본을 파기하는 날 (14일 뒤) */
export const PDF_RETENTION_DAYS = 14;

export function pdfPurgeDate(baseIso: string | null): Date | null {
  if (!baseIso) return null;
  const base = new Date(baseIso);
  if (Number.isNaN(base.getTime())) return null;
  const purge = new Date(base.getTime());
  purge.setDate(purge.getDate() + PDF_RETENTION_DAYS);
  return purge;
}

/** 전자상거래법상 결제·계약 기록 보관 기간 (5년) */
export const PAYMENT_RECORD_YEARS = 5;

export function paymentRecordUntil(baseIso: string): Date {
  const base = new Date(baseIso);
  const until = new Date(base.getTime());
  until.setFullYear(until.getFullYear() + PAYMENT_RECORD_YEARS);
  return until;
}
