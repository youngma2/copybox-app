/**
 * 단가·제본·판형 설정 (설정·규칙층)
 *
 * 가격이나 메뉴를 바꿀 때는 이 파일만 고치면 됩니다.
 * 화면(products)과 저장소(lib/storage)는 이 값을 그대로 가져다 씁니다.
 *
 * - 판형: A4 한 가지
 * - A4 출력: **흑백 전용** — 단면 50원/페이지, 양면 40원/페이지 (컬러 선택·컬러 단가 없음)
 *   컬러 출력은 별도 상품인 `안료 잉크`(config/inkjet.ts)가 맡습니다.
 * - 알뜰 출고: A4 흑백 화면 안의 출고 옵션입니다(독립 탭 없음).
 *   출력비+제본비에서 10% 할인하고 배송비는 그대로 둡니다.
 * - 제본 (2026-12-23 영민 확정 B안, PP 커버 앞뒤 2장 포함 · 1권 금액):
 *     크리스탈링 ~60장 2,500 / ~110장 3,000 / 그 위 4,000원
 *     와이어링   ~60장 3,000 / ~110장 3,500 / 그 위 4,500원
 *   장수 = 1부의 종이 장수(본문 장수 + 표지 장수, 양면이면 반으로 올림).
 *   한 권은 BINDING_BOOK_MAX(162장)까지. 넘으면 분권: 권수 = 올림(장수 ÷ 162), 권마다 고르게 나누고 제본비·커버를 권마다 받습니다.
 *   손님이 [한 권으로 만들기]를 고르면 링에 들어가는 한계(ringMax)까지는 한 권으로 만들고 가장 높은 구간 금액을 한 번 받습니다.
 *   ⚠ 한 권 최대 장수를 바꿀 때: 아래 BINDING_BOOK_MAX 와 schema_batch24.sql 의 copybox_binding_basis() book_max, 두 숫자만 같이 고칩니다.
 *
 * ⚠ 금액을 바꾸면 supabase/schema_batch24.sql 의 copybox_validate_new_order()·copybox_binding_price() 숫자도 같이 고쳐야 합니다
 *   (DB가 새 주문 금액을 다시 계산해 검증하므로, 둘이 다르면 주문이 거절됩니다).
 */

import { IVORY_PAGE_PRICE, type BodyPaper } from './paper';
import { isGoods, type GoodsKind } from './goods';

export type PaperSize = 'A4';
/** 'mixed' = 안료 잉크의 혼합(컬러·흑백 페이지 자동 판별) — A4 출력은 항상 'mono' 입니다. */
export type ColorMode = 'mono' | 'color' | 'mixed';
export type Sides = 'single' | 'double';
export type BindingId = 'none' | 'coil' | 'wire';
/** 상품 종류 — A4 흑백 출력 / 명함 / 안료 잉크 / 봉투 · 전단지 / (예전 주문 기록용) 알뜰 출고 */
export type ProductKind = 'print' | 'card' | 'ink' | 'eco' | GoodsKind;

/** A4 흑백 1페이지(1면)당 인쇄 단가 (원) — 흑백 전용 */
export const A4_MONO_PRICE: Record<Sides, number> = { single: 50, double: 40 };

export const MIN_PAGES = 1;
export const MAX_PAGES = 2000;
export const MIN_COPIES = 1;
export const MAX_COPIES = 999;

/** 한 권 기본 최대 장수 — 이보다 두꺼우면 무거워서 넘기기 힘들어 나눠 만듭니다 (2026-12-25 영민님, 매장에서 두께를 재 보고 바꿀 수 있음) */
export const BINDING_BOOK_MAX = 162;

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
  /** 장수 구간 (오름차순, 마지막 구간 금액은 [한 권으로 만들기]로 더 두꺼워져도 같음) */
  tiers: BindingTier[];
  /** 링에 들어가는 한계 장수 — 손님이 원해도 이보다 두꺼운 한 권은 못 만듭니다 */
  ringMax: number;
}

export const BINDING_OPTIONS: BindingOption[] = [
  { id: 'none', label: '제본 없음', price: 0, startingAt: false, note: '낱장으로 출력 · 추가 비용 없음', tiers: [], ringMax: 0 },
  {
    id: 'coil',
    label: '크리스탈링',
    price: 2500,
    startingAt: true,
    note: '투명 플라스틱 링',
    tiers: [
      { maxSheets: 60, price: 2500 },
      { maxSheets: 110, price: 3000 },
      { maxSheets: BINDING_BOOK_MAX, price: 4000 },
    ],
    ringMax: 252,
  },
  {
    id: 'wire',
    label: '와이어링',
    price: 3000,
    startingAt: true,
    note: '금속 와이어 링',
    tiers: [
      { maxSheets: 60, price: 3000 },
      { maxSheets: 110, price: 3500 },
      { maxSheets: BINDING_BOOK_MAX, price: 4500 },
    ],
    ringMax: 225,
  },
];

/** 예전 주문 기록에만 남아 있는 제본 — 지금은 없음 (와이어링은 2026-12-23부터 다시 받습니다) */
export const LEGACY_BINDING_OPTIONS: BindingOption[] = [];

export const BINDING_NOTE = `1권 값이고, 앞(반투명 백색)과 뒤(검정)에 PP 커버가 들어 있어요. 종이가 ${BINDING_BOOK_MAX}장이 넘으면 여러 권으로 나누고 권마다 제본비를 받아요.`;

/** 책 한 부의 본문과 표지 — 장수·무게·분권 계산에 씁니다 */
export interface Book {
  pages: number;
  sides: Sides;
  coverPages: number;
  /** 표지 단면·양면, 표지 용지 — 표지가 없으면 null */
  coverSides: Sides | null;
  coverPaper: CoverPaper | null;
}

/** 쪽수 → 종이 장수 (양면이면 2쪽 = 1장, 올림) */
export function sheetsOf(pages: number, sides: Sides | null): number {
  return sides === 'double' ? Math.ceil(pages / 2) : pages;
}

/** 표지 장수 — 표지는 본문과 따로 인쇄하므로 본문과 한 장에 섞지 않습니다 */
export function coverSheets(book: Book): number {
  return sheetsOf(book.coverPages, book.coverSides);
}

/** 1부의 종이 장수 — 본문 + 표지 */
export function sheetsPerCopy(book: Book): number {
  return Math.max(1, sheetsOf(book.pages, book.sides) + coverSheets(book));
}

/** 1부에 들어가는 두꺼운 표지(아트지) 장수 — 택배 무게용 */
export function artCoverSheets(book: Book): number {
  return book.coverPaper === 'art200' ? coverSheets(book) : 0;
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
  /** 나눠야 할 두께인데 손님이 원해서 한 권으로 만드는지 */
  singleVolume: boolean;
}

/** 한 권 최대를 넘지만 링에는 들어가서 손님이 [한 권으로 만들기]를 고를 수 있는지 */
export function canBindSingle(option: BindingOption, sheets: number): boolean {
  return option.tiers.length > 0 && sheets > BINDING_BOOK_MAX && sheets <= option.ringMax;
}

/** 장수에 맞는 제본비와 분권 (single = 손님이 [한 권으로 만들기]를 체크) — DB 함수 copybox_binding_price() 와 같은 계산 */
export function bindingPlan(binding: BindingOption | BindingId, sheets: number, single = false): BindingPlan {
  const option = typeof binding === 'string' ? bindingById(binding) : binding;
  const total = Math.max(1, Math.floor(sheets));
  if (option.tiers.length === 0) return { volumes: 1, sheetsPerVolume: total, pricePerVolume: 0, unitPrice: 0, singleVolume: false };
  const singleVolume = single && canBindSingle(option, total);
  const volumes = singleVolume ? 1 : Math.ceil(total / BINDING_BOOK_MAX);
  const sheetsPerVolume = Math.ceil(total / volumes);
  const pricePerVolume = (option.tiers.find((tier) => sheetsPerVolume <= tier.maxSheets) ?? option.tiers[option.tiers.length - 1]).price;
  return { volumes, sheetsPerVolume, pricePerVolume, unitPrice: pricePerVolume * volumes, singleVolume };
}

/** 제본 구간 안내 한 줄 — "~60장 2,500원 · ~110장 3,000원 · ~162장 4,000원" */
export function bindingTierText(option: BindingOption): string {
  return option.tiers.map((tier) => `~${tier.maxSheets}장 ${tier.price.toLocaleString('ko-KR')}원`).join(' · ');
}

export const PAPER_NOTE: Record<PaperSize, string> = {
  A4: '가장 일반적인 문서 크기 · A4 한 가지 규격',
};

export const COLOR_LABEL: Record<ColorMode, string> = { mono: '흑백', color: '컬러', mixed: '혼합' };
export const SIDES_LABEL: Record<Sides, string> = { single: '단면', double: '양면' };

export function isProductKind(value: unknown): value is ProductKind {
  return value === 'print' || value === 'card' || value === 'ink' || value === 'eco' || isGoods(value);
}

export function bindingById(id: BindingId): BindingOption {
  return [...BINDING_OPTIONS, ...LEGACY_BINDING_OPTIONS].find((option) => option.id === id) ?? BINDING_OPTIONS[0];
}

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.floor(value)));
}

/** A4 흑백 1페이지(1면) 단가 */
export function a4MonoUnitPrice(sides: Sides, paper: BodyPaper = 'white80'): number {
  return paper === 'ivory80' ? IVORY_PAGE_PRICE.laserMono[sides] : A4_MONO_PRICE[sides];
}

/* ------------------------------------------------------------------ */
/* 표지 (본문과 따로 올리는 표지 파일)                                    */
/* ------------------------------------------------------------------ */

/** 표지 인쇄 — none(표지 따로 안 넣음) / 컬러 / 흑백 */
export type CoverColor = 'none' | 'color' | 'mono';

export const COVER_COLOR_LABEL: Record<CoverColor, string> = { none: '표지 없음', color: '컬러 표지', mono: '흑백 표지' };

/** 표지 용지 — 일반 종이 80g/㎡ / 아트지 200g/㎡ (이름·단가는 cover.ts) */
export type CoverPaper = 'plain80' | 'art200';

/** 한 주문에 올릴 수 있는 파일 수 (본문 + 표지) */
export const MAX_ORDER_FILES = 30;
