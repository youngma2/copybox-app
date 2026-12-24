/**
 * 표지 용지와 한 쪽 단가 (설정 한 곳, 2026-12-25 영민님)
 * 표지 용지는 일반 종이(본문과 같은 80g/㎡)가 기본이고, 두꺼운 종이는 아트지 200g/㎡ 입니다.
 * ⚠ 금액을 바꾸면 supabase/schema_batch24.sql 의 copybox_cover_price() 도 같이 고쳐야 합니다.
 */
import { A4_MONO_PRICE, COVER_COLOR_LABEL, SIDES_LABEL, type CoverColor, type CoverPaper, type ProductKind, type Sides } from './pricing';
import { INK_PAGE_PRICE } from './inkjet';

const COVER_PAPERS: CoverPaper[] = ['plain80', 'art200'];

/** 고를 수 있는 표지 용지 — 안료 잉크는 프린터가 잉크젯이라 두꺼운 종이를 못 씁니다 (2026-12-25 영민님) */
export function coverPapers(product: ProductKind): CoverPaper[] {
  return product === 'ink' ? ['plain80'] : COVER_PAPERS;
}

export const COVER_PAPER_LABEL: Record<CoverPaper, { name: string; weight: string }> = {
  plain80: { name: '일반 종이', weight: '80g/㎡' },
  art200: { name: '아트지', weight: '200g/㎡' },
};

type SidesPrice = Record<Sides, number>;

/** 표지 한 쪽 단가 (원) — 용지 × 컬러·흑백. 일반 종이 흑백은 그 상품의 백색 본문 흑백 단가와 같습니다. */
const PLAIN_COLOR: SidesPrice = { single: 300, double: 300 };
const PRINT_COVER_PRICE: Record<CoverPaper, Record<'color' | 'mono', SidesPrice>> = {
  plain80: { color: PLAIN_COLOR, mono: A4_MONO_PRICE },
  art200: { color: { single: 500, double: 500 }, mono: { single: 300, double: 300 } },
};
const INK_COVER_PRICE: Record<'color' | 'mono', SidesPrice> = { color: PLAIN_COLOR, mono: INK_PAGE_PRICE.mono };

export function coverUnitPrice(product: ProductKind, color: 'color' | 'mono', sides: Sides, paper: CoverPaper): number {
  return (product === 'ink' ? INK_COVER_PRICE : PRINT_COVER_PRICE[paper])[color][sides];
}

/** "아트지 200g/㎡" */
function coverPaperText(paper: CoverPaper): string {
  return `${COVER_PAPER_LABEL[paper].name} ${COVER_PAPER_LABEL[paper].weight}`;
}

/** "컬러 표지 · 단면 · 아트지 200g/㎡" — 표지 옵션을 고르기 전의 옛 주문은 이름만 */
export function coverText(color: CoverColor, paper: CoverPaper | null | undefined, sides: Sides | null | undefined): string {
  return [COVER_COLOR_LABEL[color], sides && SIDES_LABEL[sides], paper && coverPaperText(paper)].filter(Boolean).join(' · ');
}

export function asCoverPaper(value: unknown): CoverPaper | null {
  return value === 'plain80' || value === 'art200' ? value : null;
}

export function asCoverSides(value: unknown): Sides | null {
  return value === 'single' || value === 'double' ? value : null;
}
