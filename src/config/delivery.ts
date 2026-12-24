/**
 * 수령 방법 · 택배비 · 포장비 · 출고 속도 설정 (설정·규칙층)
 *
 * 택배비 기준 (2026-12-23 영민님 확정, work-log 06_카피박스/2026-12-23_무게별_택배비.md):
 *   · 우체국 창구접수 등기소포가 기본(집 앞, 보통 다음 날), GS25 반값택배는 손님이 고르는 선택지
 *     (고른 GS25 편의점에서 찾음, 접수 후 약 4일, 5kg까지).
 *   · 둘 다 무게별 실제 요금을 그대로 받습니다 (아래 POST_PARCEL_TIERS · GS_HALF_TIERS).
 *     A4 2,500장(1상자)을 넘으면 상자를 나눠 상자마다 받습니다 (estimateParcel · PARCEL_BASIS).
 *   · 포장비(봉투·박스)는 택배비와 다른 줄로 따로 받습니다 (A4·잉크 PACKAGING_FEE).
 *   · 무게는 주문 내용으로 어림합니다 (estimateParcelGrams): A4 1장 5g · 제본 1권 80g(PP 커버 2장 약 56g + 링) ·
 *     여기에 8% 여유를 더하고(구간 경계에서 실제가 더 나가 모자라지 않게) 봉투 30g(2kg 넘으면 박스 250g).
 *   · 매장 방문 수령(store)도 받습니다 (12-23 영민님 "방문 수령 받자"): 택배비·포장비 0원,
 *     매장에 늘 있지 않아 찾으러 오실 시간은 카톡으로 맞춥니다.
 *   · 제주·도서산간은 별도 안내. 퀵은 착불.
 *
 * 명함은 인쇄소가 손님에게 바로 보내는 택배 배송 3,000원 그대로입니다.
 *
 * ⚠ 금액을 바꾸면 supabase/schema_batch11.sql 의 copybox_parcel_fee()·schema_batch24.sql 의 copybox_validate_new_order() 숫자도 같이 고쳐야 합니다
 *   (DB가 새 주문 금액을 다시 계산해 검증하므로, 둘이 다르면 주문이 거절됩니다).
 */

import type { ProductKind } from './pricing';

/** delivery = 우체국 등기소포(집 앞) · gs_half = GS25 반값택배(편의점 수령) · store = 매장 방문 수령 */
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


/**
 * ── 택배 어림 기준값 (한 곳) ──────────────────────────────────────────────
 * 무게·상자 예측에 쓰는 숫자는 모두 여기에만 둡니다. 고치면 손님 택배비가 바뀌므로 영민님 확인 뒤에만 바꾸고,
 * DB 쪽 같은 숫자(supabase/schema_batch24.sql copybox_parcel_basis())도 함께 고칩니다.
 * 나중에 실제 무게 기록이 쌓이면 이 값을 얼마로 고칠지 제안하는 데 씁니다.
 */
export const PARCEL_BASIS = {
  /** A4 80g 용지 1장 (g) */
  sheetGrams: 5,
  /** 표지 아트지 200g A4 1장 (g) — 2026-12-25 */
  artCoverSheetGrams: 12.5,
  /** 제본 1권 (PP 커버 0.5mm 2장 약 56g + 링, g) */
  bindingVolumeGrams: 80,
  /** 어림 여유 % (12-25 영민님 5 → 8) — 와이어 철·PP 커버·상자 때문에 실제가 더 나가 구간 경계에서 모자라지 않게 */
  marginPercent: 8,
  /** 안전봉투 (g) */
  envelopeGrams: 30,
  /** 박스 1개 (g) — 상자 1개 내용물이 boxOverGrams 를 넘거나 상자가 2개 이상일 때 */
  boxGrams: 250,
  boxOverGrams: 2000,
  /** 상자 1개에 들어가는 양 = A4 용지 1상자 2,500장 (12-23 영민님) — 단위: 낱장 1장 두께 */
  boxCapacitySheets: 2500,
  /** 제본한 책 1권 두께 = 올림(장수 × bookFactorPercent / 100) + bookExtraSheets (링·커버 때문에 더 두꺼움; 252장 1권 ≈ 408장분 → 한 상자 6권) */
  bookFactorPercent: 130,
  bookExtraSheets: 80,
  /** 포장비 (원) — 상자마다 1,000원 (12-23 영민님 "상자 하나에 1,000원씩"). 상자 2개면 2,000원 */
  packagingBoxFee: 1000,
  /** 포장비 (원) — 뽁뽁이 안전봉투로 보내는 주문(상자 1개·내용물 2kg 이하) 800원 (12-23 영민님 "800원으로 해봐 일단") */
  packagingEnvelopeFee: 800,
} as const;

/** 포장비 (원, 상자 1개) — A4 출력·잉크 방식, 택배비와 따로 받습니다. 상자가 여러 개면 상자마다 */
export const PACKAGING_FEE = PARCEL_BASIS.packagingBoxFee;
/** 포장비 (원, 안전봉투) */
export const ENVELOPE_PACKAGING_FEE = PARCEL_BASIS.packagingEnvelopeFee;

/** 주문의 포장비 = 봉투면 봉투값, 아니면 상자 수 × 상자값 */
export function packagingFeeFor(parcel: ParcelEstimate): number {
  return parcel.envelope ? PARCEL_BASIS.packagingEnvelopeFee : PARCEL_BASIS.packagingBoxFee * parcel.boxes;
}

export interface ParcelEstimate {
  /** 상자 수 (1이면 봉투 또는 상자 1개) */
  boxes: number;
  /** 상자 1개의 어림 무게 (g, 포장 포함 — 가장 무거운 상자 기준) */
  perBoxGrams: number;
  /** 전체 어림 무게 (g) */
  grams: number;
  /** 안전봉투로 보냄 (상자 1개 · 내용물 2kg 이하) */
  envelope: boolean;
}

/** 주문 1건의 어림 무게·상자 수 — 종이 장수(그중 아트지 표지 장수는 더 무겁게) + 제본(링·커버) + 8% 여유 + 포장 */
export function estimateParcel(sheetsPerCopy: number, copies: number, bindingVolumes: number, artCoverSheets = 0): ParcelEstimate {
  const B = PARCEL_BASIS;
  const sheets = Math.max(1, Math.floor(sheetsPerCopy));
  const count = Math.max(1, Math.floor(copies));
  const volumes = Math.max(0, Math.floor(bindingVolumes));
  const contents =
    sheets * count * B.sheetGrams +
    artCoverSheets * count * (B.artCoverSheetGrams - B.sheetGrams) +
    volumes * count * B.bindingVolumeGrams;
  const padded = Math.ceil((contents * (100 + B.marginPercent)) / 100);
  const units =
    volumes === 0
      ? sheets * count
      : (Math.ceil((Math.ceil(sheets / volumes) * B.bookFactorPercent) / 100) + B.bookExtraSheets) * volumes * count;
  const boxes = Math.max(1, Math.ceil(units / B.boxCapacitySheets));
  if (boxes === 1) {
    const envelope = padded <= B.boxOverGrams;
    const grams = padded + (envelope ? B.envelopeGrams : B.boxGrams);
    return { boxes, perBoxGrams: grams, grams, envelope };
  }
  const perBoxGrams = Math.ceil(padded / boxes) + B.boxGrams;
  return { boxes, perBoxGrams, grams: perBoxGrams * boxes, envelope: false };
}

/** 예전 이름 — 전체 어림 무게만 (g) */
export function estimateParcelGrams(sheetsPerCopy: number, copies: number, bindingVolumes: number): number {
  return estimateParcel(sheetsPerCopy, copies, bindingVolumes).grams;
}

/** 상자 1개 무게 구간 요금 (구간을 넘으면 마지막 구간) */
function tierFee(tiers: ParcelTier[], grams: number): number {
  const weight = Math.max(1, Math.ceil(grams));
  return (tiers.find((tier) => weight <= tier.maxGrams) ?? tiers[tiers.length - 1]).fee;
}

/**
 * 무게별 택배비 = 상자 1개 무게 구간 요금 × 상자 수.
 * 반값택배는 상자 1개 · 5kg까지만 (넘으면 null = 고를 수 없음).
 */
export function parcelFee(method: 'delivery' | 'gs_half', estimate: ParcelEstimate | number): number | null {
  const parcel = typeof estimate === 'number' ? { boxes: 1, perBoxGrams: estimate, grams: estimate, envelope: false } : estimate;
  if (method === 'gs_half') {
    if (parcel.boxes > 1 || parcel.perBoxGrams > GS_HALF_MAX_GRAMS) return null;
    return tierFee(GS_HALF_TIERS, parcel.perBoxGrams);
  }
  return tierFee(POST_PARCEL_TIERS, parcel.perBoxGrams) * parcel.boxes;
}

/** 받는 방법 옆에 늘 붙이는 한 줄 — 결제 전에 알아야 하는 추가 금액 */
export const PARCEL_FEE_NOTE = `포장비는 따로예요(안전봉투 ${ENVELOPE_PACKAGING_FEE.toLocaleString('ko-KR')}원, 상자마다 ${PACKAGING_FEE.toLocaleString('ko-KR')}원). 제주·도서산간은 3,000~4,000원 더 들어요.`;

/** 새 주문에서 고를 수 있는 수령 방법 — 우체국 기본, 반값택배·방문 수령 선택 */
export const ORDER_PICKUP_METHODS: PickupMethod[] = ['delivery', 'gs_half', 'store'];

/** 방문 수령 안내 — 택배비·포장비 0원, 시간은 카톡으로 */
export const STORE_PICKUP_NOTE =
  '매장에서 직접 찾아가시면 택배비·포장비가 없어요. 매장에 늘 있지 않아서, 찾으러 오실 시간은 카톡으로 맞춰요.';

/** 가장 가벼운 주문의 우체국 택배비 (안내용) */
export const SHIPPING_FEE = POST_PARCEL_TIERS[0].fee;
/** 가장 가벼운 주문의 우체국 택배비 + 포장비(봉투) (안내용) */
export const SHIPPING_TOTAL = SHIPPING_FEE + ENVELOPE_PACKAGING_FEE;

/** 방문 수령 포장재(박스) 금액 (원) — 예전 주문 기록용 (지금 방문 수령은 포장비 0원) */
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
 * A4·잉크 방식은 무게별 택배비(우체국/반값택배) + 포장비(안전봉투 800원 · 상자마다 1,000원) / 방문 수령은 택배비·포장비 0원.
 * 반값택배를 고를 수 없는 무게면 우체국 요금으로 계산합니다(화면에서 반값택배 버튼을 막음).
 */
export function shippingFeesFor(
  product: ProductKind,
  pickup: PickupMethod,
  _packaging: PickupPackaging = 'none',
  parcel: ParcelEstimate | number = 0,
): { shippingFee: number; packagingFee: number; total: number } {
  if (product === 'card') {
    return { shippingFee: CARD_SHIPPING_FEE, packagingFee: CARD_PACKAGING_FEE, total: CARD_SHIPPING_FEE + CARD_PACKAGING_FEE };
  }
  if (pickup === 'store') {
    return { shippingFee: 0, packagingFee: 0, total: 0 };
  }
  const shippingFee = (pickup === 'gs_half' ? parcelFee('gs_half', parcel) : null) ?? (parcelFee('delivery', parcel) as number);
  const packagingFee = typeof parcel === 'number' ? PACKAGING_FEE : packagingFeeFor(parcel);
  return { shippingFee, packagingFee, total: shippingFee + packagingFee };
}

const n = (value: number) => value.toLocaleString('ko-KR');

export const SHIPPING_NOTE = `택배비는 무게별 실제 요금 그대로(우체국 3kg까지 ${n(SHIPPING_FEE)}원 · 반값택배 500g까지 ${n(GS_HALF_TIERS[0].fee)}원) + 포장비(안전봉투 ${n(ENVELOPE_PACKAGING_FEE)}원 · 상자마다 ${n(PACKAGING_FEE)}원) · 매장 방문 수령은 0원(시간은 카톡으로) · 제주·도서산간은 별도 안내 · 퀵은 착불`;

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

/** 알뜰 출고 할인율 — 출력비 + 제본비에서 10% (배송비·포장비 제외) */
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
    label: '알뜰 출고 (영업일 4일 내 출고 · 출력·제본비 10% 할인)',
    short: '알뜰 출고',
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
