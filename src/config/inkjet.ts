/**
 * 잉크 방식(안료·피그먼트 잉크) 출력 단가 설정 — 이 상품만의 단가표
 *
 * A4 흑백 출력(config/pricing.ts)과 분리해 둡니다. 값만 고치면
 * 잉크 방식 탭의 계산기·단가표·접수증이 함께 바뀝니다.
 *
 * ⚠ 금액을 바꾸면 supabase/schema_batch24.sql 의 copybox_validate_new_order()·schema_batch11.sql 의 copybox_binding_price() 숫자도 같이 고쳐야 합니다
 *   (DB가 새 주문 금액을 다시 계산해 검증하므로, 둘이 다르면 주문이 거절됩니다).
 */

import { IVORY_PAGE_PRICE, type BodyPaper } from './paper';
import type { Sides } from './pricing';

/** 잉크 방식 색상 메뉴 — 컬러 / 흑백 / 혼합(페이지별 자동 판별) */
export type InkColor = 'mono' | 'color' | 'mixed';

/** 실제로 단가가 매겨지는 색 — 혼합은 이 두 단가를 쪽수별로 합산합니다. */
export type InkChargeColor = 'mono' | 'color';

/** A4 1페이지(1면)당 잉크 방식 출력 단가 (원) */
export const INK_PAGE_PRICE: Record<InkChargeColor, Record<Sides, number>> = {
  mono: { single: 40, double: 35 },
  color: { single: 100, double: 90 },
};

export const INK_COLOR_LABEL: Record<InkColor, string> = { mono: '흑백', color: '컬러', mixed: '혼합' };

/** 세 가지 메뉴 설명 — 옵션 화면·단가표에 그대로 씁니다. */
export const INK_MODE_GUIDE: { id: InkColor; label: string; body: string }[] = [
  { id: 'color', label: '컬러', body: '문서 전체를 컬러로 인쇄합니다. 사진·도표·로고가 많은 자료에 맞습니다.' },
  { id: 'mono', label: '흑백', body: '문서 전체를 흑백으로 인쇄합니다. 글자 위주 문서에 맞고 단가가 가장 낮습니다.' },
  {
    id: 'mixed',
    label: '혼합',
    body: 'PDF를 올리면 페이지마다 색을 검사해 컬러 쪽수·흑백 쪽수를 자동으로 나누고, 각각의 단가로 합산합니다.',
  },
];

/** 혼합 판별 안내 — 미세 색 오차·직접 입력 안내 */
export const INK_MIXED_NOTICE =
  '자동 판별은 페이지를 낮은 해상도로 훑어 옅은 색까지 살피되, 미세한 색 오차는 보정합니다. 판별 결과가 실제와 다르면 컬러·흑백 쪽수를 직접 고쳐 주세요. 접수 후에는 판별된 쪽수 기준으로 인쇄·정산됩니다.';

/** 안료(피그먼트) 잉크 특징 — 상품 설명에 그대로 씁니다. */
export const INK_FEATURES: { title: string; body: string }[] = [
  {
    title: '물에 번지지 않는 안료 잉크',
    body: '염료 잉크와 달리 색소가 종이 표면에 앉아 물방울·형광펜에 번지지 않습니다. 손에 쥐고 보는 교재·회의 자료에 좋습니다.',
  },
  {
    title: '선명한 발색',
    body: '4색(CMYK) 안료 잉크로 사진·도표·로고의 색을 맑게 올립니다. 문서에 컬러 그림이 섞여 있어도 색이 뭉개지지 않습니다.',
  },
  {
    title: '내수성 · 보존성',
    body: '습기나 오랜 보관에도 색이 바래기 어려워, 오래 두고 보는 자료·포트폴리오에 적합합니다.',
  },
];

export const INK_LEAD_LABEL = '영업일 1~2일 내 출고';
export function inkUnitPrice(color: InkChargeColor, sides: Sides, paper: BodyPaper = 'white80'): number {
  return paper === 'ivory80' ? IVORY_PAGE_PRICE[color === 'color' ? 'inkColor' : 'inkMono'][sides] : INK_PAGE_PRICE[color][sides];
}

