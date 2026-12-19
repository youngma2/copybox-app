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
 * - 제본: 없음(0원) / 스프링(1,500원~) — 와이어·무선 제본은 하지 않습니다(예전 와이어 주문은 기록만 남음)
 *   스프링의 사이즈별 금액은 추후 확정하며, 견적에는 최소 금액(1,500원)을 적용합니다.
 *
 * ⚠ 금액을 바꾸면 supabase/schema_batch7.sql 의 copybox_validate_new_order() 숫자도 같이 고쳐야 합니다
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

export interface BindingOption {
  id: BindingId;
  label: string;
  /** 견적에 적용하는 금액 — startingAt=true 이면 최소 금액 */
  price: number;
  /** '~부터' 표시 여부 (사이즈별 금액 추후 확정) */
  startingAt: boolean;
  note: string;
}

export const BINDING_OPTIONS: BindingOption[] = [
  { id: 'none', label: '제본 없음', price: 0, startingAt: false, note: '낱장으로 출력 · 추가 비용 없음' },
  { id: 'coil', label: '스프링', price: 1500, startingAt: true, note: '사이즈별 금액 추후 확정' },
];

/** 예전 주문 기록에만 남아 있는 제본 (새 주문에서는 고를 수 없음 — 2026-12-04 스프링만 하기로) */
export const LEGACY_BINDING_OPTIONS: BindingOption[] = [
  { id: 'wire', label: '와이어', price: 1500, startingAt: true, note: '지금은 받지 않는 제본' },
];

export const BINDING_NOTE =
  '스프링 제본은 1,500원부터 시작하며, 사이즈별 금액은 추후 확정해 안내드립니다. 견적서에는 최소 금액(1,500원)이 적용됩니다.';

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
 * ⚠ 바꾸면 supabase/schema_batch7.sql 의 copybox_validate_new_order() 숫자도 같이 고쳐야 합니다.
 */
export const COVER_PAPER_SURCHARGE = 0;

/** 한 주문에 올릴 수 있는 파일 수 (본문 + 표지) */
export const MAX_ORDER_FILES = 30;

/* ------------------------------------------------------------------ */
/* 스프링 제본 두께(장수)별 금액                                          */
/* ------------------------------------------------------------------ */

/**
 * ⚠ (받을 값) 스프링 사이즈별 금액 — 1부의 종이 장수(양면은 2쪽 = 1장, 표지 포함) 기준.
 * 지금은 한 구간(전부 1,500원)만 있습니다. 사장님이 정해 주시면 아래처럼 구간을 늘리면 됩니다.
 *   예) [{ maxSheets: 50, price: 1500 }, { maxSheets: 100, price: 2000 }, { maxSheets: 9999, price: 3000 }]
 * 마지막 구간의 maxSheets 는 반드시 9999 로 두세요(그 이상은 없음).
 * ⚠ 바꾸면 supabase/schema_batch7.sql 의 copybox_spring_price() 도 같은 숫자로 고쳐야 합니다.
 */
export const SPRING_TIERS: { maxSheets: number; price: number }[] = [{ maxSheets: 9999, price: 1500 }];

/** 1부의 종이 장수 — 양면이면 2쪽이 1장. 표지도 본문과 같은 면으로 셉니다. */
export function sheetsPerCopy(pages: number, coverPages: number, sides: Sides): number {
  const total = Math.max(1, pages + coverPages);
  return sides === 'double' ? Math.ceil(total / 2) : total;
}

/** 제본 1부 금액 — 제본 없음 0원, 스프링은 장수 구간별 금액 */
export function bindingUnitPrice(id: BindingId, sheets: number): number {
  if (id === 'none') return 0;
  if (id !== 'coil') return bindingById(id).price;
  return (SPRING_TIERS.find((tier) => sheets <= tier.maxSheets) ?? SPRING_TIERS[SPRING_TIERS.length - 1]).price;
}
