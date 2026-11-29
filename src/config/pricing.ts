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
 * - 제본: 없음(0원) / 스프링(1,500원~) / 와이어(1,500원~)
 *   스프링·와이어의 사이즈별 금액은 추후 확정하며, 견적에는 최소 금액(1,500원)을 적용합니다.
 */

export type PaperSize = 'A4';
/** 'mixed' = 잉크 방식의 혼합(컬러·흑백 페이지 자동 판별) — A4 출력은 항상 'mono' 입니다. */
export type ColorMode = 'mono' | 'color' | 'mixed';
export type Sides = 'single' | 'double';
export type BindingId = 'none' | 'coil' | 'wire';
/** 상품 종류 — A4 흑백 출력 / 명함 / 잉크 방식 / (예전 주문 기록용) 여유 제작 특가 */
export type ProductKind = 'print' | 'card' | 'ink' | 'eco';

export const PAPER_SIZES: PaperSize[] = ['A4'];
export const DEFAULT_SIZE: PaperSize = 'A4';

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
  { id: 'wire', label: '와이어', price: 1500, startingAt: true, note: '사이즈별 금액 추후 확정' },
];

export const BINDING_NOTE =
  '스프링·와이어는 1,500원부터 시작하며, 사이즈별 금액은 추후 확정해 안내드립니다. 견적서에는 최소 금액(1,500원)이 적용됩니다.';

export const PAPER_NOTE: Record<PaperSize, string> = {
  A4: '가장 일반적인 문서 크기 · A4 한 가지 규격',
};

export const COLOR_LABEL: Record<ColorMode, string> = { mono: '흑백', color: '컬러', mixed: '혼합' };
export const SIDES_LABEL: Record<Sides, string> = { single: '단면', double: '양면' };

export const PRODUCT_LABEL: Record<ProductKind, string> = {
  print: 'A4 흑백 출력',
  card: '명함',
  ink: '잉크 방식',
  // 'eco' 는 3차까지의 주문 기록을 그대로 보여 주기 위한 이름입니다(지금은 A4 흑백 안의 출고 옵션).
  eco: '여유 제작 특가',
};

export function isBindingId(value: unknown): value is BindingId {
  return value === 'none' || value === 'coil' || value === 'wire';
}

export function isSides(value: unknown): value is Sides {
  return value === 'single' || value === 'double';
}

export function isProductKind(value: unknown): value is ProductKind {
  return value === 'print' || value === 'card' || value === 'ink' || value === 'eco';
}

export function bindingById(id: BindingId): BindingOption {
  return BINDING_OPTIONS.find((option) => option.id === id) ?? BINDING_OPTIONS[0];
}

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.floor(value)));
}

/** A4 흑백 1페이지(1면) 단가 */
export function a4MonoUnitPrice(sides: Sides): number {
  return A4_MONO_PRICE[sides];
}
