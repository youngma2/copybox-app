/**
 * 안료 잉크 출력 단가 설정 — 이 상품만의 단가표
 *
 * 프린터가 잉크젯이라 일반 A4 용지만 씁니다 (미색·두꺼운 종이 없음, 2026-12-25 영민님).
 * A4 흑백 출력(config/pricing.ts)과 분리해 둡니다. 값만 고치면
 * 안료 잉크 탭의 계산기·단가표·주문 확인서이 함께 바뀝니다.
 *
 * ⚠ 금액을 바꾸면 supabase/schema_batch24.sql 의 copybox_validate_new_order()·schema_batch11.sql 의 copybox_binding_price() 숫자도 같이 고쳐야 합니다
 *   (DB가 새 주문 금액을 다시 계산해 검증하므로, 둘이 다르면 주문이 거절됩니다).
 */

import type { Sides } from './pricing';

/** 안료 잉크 색상 메뉴 — 컬러 / 혼합(페이지별 자동 판별). 흑백만 있는 문서는 A4 흑백(레이저)이 맡습니다 (2026-12-25 영민님) */
export type InkColor = 'color' | 'mixed';

/** 실제로 단가가 매겨지는 색 — 혼합은 이 두 단가를 쪽수별로 합산합니다. */
export type InkChargeColor = 'mono' | 'color';

/** A4 1페이지(1면)당 안료 잉크 출력 단가 (원) — 흑백은 혼합의 흑백 쪽에만 씁니다 */
export const INK_PAGE_PRICE: Record<InkChargeColor, Record<Sides, number>> = {
  mono: { single: 40, double: 35 },
  color: { single: 100, double: 90 },
};

export const INK_COLOR_LABEL: Record<InkColor, string> = { color: '컬러', mixed: '혼합' };

/** 컬러 쪽 기준 — 손님이 가장 헷갈리는 곳이라 색상 고르는 칸에 보여 줍니다 (2026-12-25 영민님) */
export const INK_COLOR_RULE = '빨간 점이나 파란 밑줄처럼 색이 조금만 있어도 컬러 쪽이에요. 컬러 잉크를 쓰기 때문이에요.';

/** 혼합 안내 — 옵션·견적·주문 확인에 같은 글 */
export const INK_MIXED_NOTICE =
  `${INK_COLOR_RULE} 자동으로 센 쪽수가 다르면 [직접 입력]으로 고쳐 주세요. 주문하신 뒤에는 이 쪽수대로 인쇄하고 계산해요.`;

/** 손님이 색이 있는 쪽을 흑백으로 뽑기로 했을 때 — 결제 전에 보입니다 */
export const INK_GRAY_NOTICE = '흑백으로 뽑기로 고르신 쪽은 색 없이 인쇄해요. 인쇄한 뒤에는 컬러로 바꿔 드릴 수 없어요.';

/** 용지 — 고를 것이 없어 이름만 보여 줍니다. */
export const INK_PAPER_TEXT = '일반 A4 용지';

/** 상품 설명에 그대로 씁니다. */
export const INK_FEATURES: { title: string; body: string }[] = [
  { title: '물에 잘 번지지 않아요', body: '물방울이나 형광펜이 닿아도 글자가 잘 번지지 않아요.' },
  { title: '색이 선명해요', body: '사진·도표·로고가 섞인 문서도 또렷하게 나와요.' },
  { title: '색이 덜 바래요', body: '오래 두고 보는 교재나 자료에 좋아요.' },
];

export const INK_LEAD_LABEL = '영업일 1~2일 내 출고';
export function inkUnitPrice(color: InkChargeColor, sides: Sides): number {
  return INK_PAGE_PRICE[color][sides];
}
