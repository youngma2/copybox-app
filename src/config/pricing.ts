/**
 * 단가·제본·판형 설정 (설정·규칙층)
 *
 * 가격이나 메뉴를 바꿀 때는 이 파일만 고치면 됩니다.
 * 화면(products)과 저장소(lib/storage)는 이 값을 그대로 가져다 씁니다.
 *
 * - 판형: A4 한 가지
 * - A4 출력: **흑백 전용** — 단면 50원/페이지, 양면 40원/페이지 (컬러 선택·컬러 단가 없음)
 *   컬러 출력은 별도 상품인 `잉크 방식`(config/inkjet.ts)이 맡습니다.
 * - 여유 제작 특가: A4 흑백 화면 안의 출고 옵션입니다(독립 탭 없음).
 *   출력비+제본비에서 10% 할인하고 배송비는 그대로 둡니다.
 * - 제본 (2026-12-23 영민 확정 B안, PP 커버 앞뒤 2장 포함 · 1권 금액):
 *     크리스탈링 ~60장 2,500 / ~110장 3,000 / ~252장 4,000원
 *     와이어링   ~60장 3,000 / ~110장 3,500 / ~225장 4,500원
 *   장수 = 1부의 종이 장수(본문+표지 쪽수, 양면이면 반으로 올림).
 *   최대 장수를 넘으면 분권: 권수 = 올림(장수 ÷ 최대), 권마다 고르게 나누고 제본비·커버를 권마다 받습니다.
 *
 * ⚠ 금액을 바꾸면 supabase/schema_batch11.sql 의 copybox_validate_new_order()·copybox_binding_price() 숫자도 같이 고쳐야 합니다
 *   (DB가 새 주문 금액을 다시 계산해 검증하므로, 둘이 다르면 주문이 거절됩니다).
 */

export type PaperSize = 'A4';
/** 'mixed' = 잉크 방식의 혼합(컬러·흑백 페이지 자동 판별) — A4 출력은 항상 'mono' 입니다. */
export type ColorMode = 'mono' | 'color' | 'mixed';
export type Sides = 'single' | 'double';
export type BindingId = 'none' | 'coil' | 'wire';
/** 상품 종류 — A4 흑백 출력 / 명함 / 잉크 방식 / (예전 주문 기록용) 여유 제작 특가 */
export type ProductKind = 'print' | 'card' | 'ink' | 'eco';

/** A4 흑백 1페이지(1면)당 인쇄 단가 (원) — 흑백 전용 */
export const A4_MONO_PRICE: Record<Sides, number> = { single: 50, double: 40 };

export const MIN_PAGES = 1;
export const MAX_PAGES = 2000;
export const MIN_COPIES = 1;
export const MAX_COPIES = 999;

/** 제본 구간 — 1권의 장수가 maxSheets 이하이면 price 원 */
export interface BindingTier {
  maxSheets: number;
  price: number;
}

export interface BindingOption {
  id: BindingId;
  label: string;
  /** 가장 낮은 구간 금액 (1권) — 목록에 "~원부터"로 보여 줍니다 */
  price: number;
  /** 장수에 따라 금액이 달라지는지 ("~" 표시) */
  startingAt: boolean;
  note: string;
  /** 장수 구간 (오름차순, 마지막 구간의 maxSheets = 1권 최대 장수) */
  tiers: BindingTier[];
}

export const BINDING_OPTIONS: BindingOption[] = [
  { id: 'none', label: '제본 없음', price: 0, startingAt: false, note: '낱장으로 출력 · 추가 비용 없음', tiers: [] },
  {
    id: 'coil',
    label: '크리스탈링',
    price: 2500,
    startingAt: true,
    note: '투명 플라스틱 링 · 1권 최대 252장',
    tiers: [
      { maxSheets: 60, price: 2500 },
      { maxSheets: 110, price: 3000 },
      { maxSheets: 252, price: 4000 },
    ],
  },
  {
    id: 'wire',
    label: '와이어링',
    price: 3000,
    startingAt: true,
    note: '금속 와이어 링 · 1권 최대 225장',
    tiers: [
      { maxSheets: 60, price: 3000 },
      { maxSheets: 110, price: 3500 },
      { maxSheets: 225, price: 4500 },
    ],
  },
];

/** 예전 주문 기록에만 남아 있는 제본 — 지금은 없음 (와이어링은 2026-12-23부터 다시 받습니다) */
export const LEGACY_BINDING_OPTIONS: BindingOption[] = [];

export const BINDING_NOTE =
  '제본비는 1권 기준이며 앞(반투명 백색)·뒤(검정) PP 커버가 포함됩니다. 장수(양면은 2쪽 = 1장)에 따라 ~60장 · ~110장 · 그 이상으로 나뉘고, 1권 최대 장수(크리스탈링 252장 · 와이어링 225장)를 넘으면 여러 권으로 고르게 나눠 권마다 제본비를 받습니다.';

/** 1부의 종이 장수 — 본문 + 표지 쪽수, 양면이면 2쪽 = 1장 (올림) */
export function sheetsPerCopy(pages: number, coverPages: number, sides: Sides): number {
  const faces = Math.max(1, Math.floor(pages) + Math.max(0, Math.floor(coverPages)));
  return sides === 'double' ? Math.ceil(faces / 2) : faces;
}

export interface BindingPlan {
  /** 1부를 몇 권으로 나누는지 (제본 없음이면 1) */
  volumes: number;
  /** 1권당 장수 (가장 두꺼운 권 기준) */
  sheetsPerVolume: number;
  /** 1권 제본비 */
  pricePerVolume: number;
  /** 1부 제본비 = 1권 제본비 × 권수 */
  unitPrice: number;
}

/** 장수에 맞는 제본비와 분권 — DB 함수 copybox_binding_price() 와 같은 계산 */
export function bindingPlan(binding: BindingOption | BindingId, sheets: number): BindingPlan {
  const option = typeof binding === 'string' ? bindingById(binding) : binding;
  const total = Math.max(1, Math.floor(sheets));
  if (option.tiers.length === 0) return { volumes: 1, sheetsPerVolume: total, pricePerVolume: 0, unitPrice: 0 };
  const max = option.tiers[option.tiers.length - 1].maxSheets;
  const volumes = Math.ceil(total / max);
  const sheetsPerVolume = Math.ceil(total / volumes);
  const pricePerVolume = (option.tiers.find((tier) => sheetsPerVolume <= tier.maxSheets) ?? option.tiers[option.tiers.length - 1]).price;
  return { volumes, sheetsPerVolume, pricePerVolume, unitPrice: pricePerVolume * volumes };
}

/** 제본 구간 안내 한 줄 — "~60장 2,500원 · ~110장 3,000원 · ~252장 4,000원" */
export function bindingTierText(option: BindingOption): string {
  return option.tiers.map((tier) => `~${tier.maxSheets}장 ${tier.price.toLocaleString('ko-KR')}원`).join(' · ');
}

export const PAPER_NOTE: Record<PaperSize, string> = {
  A4: '가장 일반적인 문서 크기 · A4 한 가지 규격',
};

export const COLOR_LABEL: Record<ColorMode, string> = { mono: '흑백', color: '컬러', mixed: '혼합' };
export const SIDES_LABEL: Record<Sides, string> = { single: '단면', double: '양면' };

export function isProductKind(value: unknown): value is ProductKind {
  return value === 'print' || value === 'card' || value === 'ink' || value === 'eco';
}

export function bindingById(id: BindingId): BindingOption {
  return [...BINDING_OPTIONS, ...LEGACY_BINDING_OPTIONS].find((option) => option.id === id) ?? BINDING_OPTIONS[0];
}

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.floor(value)));
}

/** A4 흑백 1페이지(1면) 단가 */
export function a4MonoUnitPrice(sides: Sides): number {
  return A4_MONO_PRICE[sides];
}

/* ------------------------------------------------------------------ */
/* 표지 (본문과 따로 올리는 표지 파일)                                    */
/* ------------------------------------------------------------------ */

/** 표지 색 — none(표지 따로 안 넣음) / 컬러 / 흑백 */
export type CoverColor = 'none' | 'color' | 'mono';

export const COVER_COLOR_LABEL: Record<CoverColor, string> = { none: '표지 없음', color: '컬러 표지', mono: '흑백 표지' };

/**
 * 표지 단가 — 본문과 같은 장당 단가로 표지 쪽수만큼 받습니다 (2026-12-04 사장님 결정).
 *   · 흑백 표지: 그 상품의 흑백 단가 (A4 출력 단면 50 · 양면 40 / 잉크 단면 40 · 양면 35)
 *   · 컬러 표지: 잉크 컬러 단가 (단면 100 · 양면 90) — A4 출력은 흑백 전용이라 컬러 표지는 잉크로 출력합니다.
 *   · 종이: 지금은 본문과 같은 A4 용지(추가금 0원). 나중에 표지 용지를 고르게 되면
 *     COVER_PAPER_SURCHARGE 에 표지 1쪽당 추가금을 넣으세요.
 *
 * ⚠ 바꾸면 supabase/schema_batch11.sql 의 copybox_validate_new_order()·copybox_binding_price() 숫자도 같이 고쳐야 합니다.
 */
export const COVER_PAPER_SURCHARGE = 0;

/** 한 주문에 올릴 수 있는 파일 수 (본문 + 표지) */
export const MAX_ORDER_FILES = 30;
