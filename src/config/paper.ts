/**
 * A4 흑백 본문 용지 (2026-12-25 영민님) — 백색 80g/㎡ 기본, 미색 80g/㎡ 는 백색보다 15%쯤 비싸게(5원 단위).
 * 표지와 제본비에는 더하지 않습니다. 택배 무게는 둘 다 80g/㎡ 라 같습니다.
 *
 * ⚠ 금액을 바꾸면 supabase/schema_batch24.sql 의 copybox_validate_new_order() 숫자도 같이 고쳐야 합니다.
 */
import { INK_PAPER_TEXT } from './inkjet';
import type { ProductKind, Sides } from './pricing';

export type BodyPaper = 'white80' | 'ivory80';

export const BODY_PAPERS: BodyPaper[] = ['white80', 'ivory80'];

export const BODY_PAPER_WEIGHT = '80g/㎡';

export const BODY_PAPER_LABEL: Record<BodyPaper, string> = { white80: '백색', ivory80: '미색' };

/** "백색 80g/㎡" — 안료 잉크는 용지가 하나라 "일반 A4 용지" (미색을 고를 수 있던 때의 주문은 그대로) */
export function bodyPaperText(paper: BodyPaper, product?: ProductKind): string {
  if (product === 'ink' && paper === 'white80') return INK_PAPER_TEXT;
  return `${BODY_PAPER_LABEL[paper]} ${BODY_PAPER_WEIGHT}`;
}

export function asBodyPaper(value: unknown): BodyPaper | null {
  return value === 'white80' || value === 'ivory80' ? value : null;
}

/** 미색 A4 1페이지(1면)당 단가 (원) — 백색 단가는 pricing.ts */
export const IVORY_PAGE_PRICE: Record<'laserMono', Record<Sides, number>> = {
  laserMono: { single: 60, double: 45 },
};
