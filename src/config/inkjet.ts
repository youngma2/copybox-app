/**
 * 무한잉크(안료·피그먼트 잉크) 출력 단가 설정 — 이 상품만의 단가표
 *
 * A4 흑백 출력(config/pricing.ts)과 분리해 둡니다. 값만 고치면
 * 무한잉크 탭의 계산기·단가표·접수증이 함께 바뀝니다.
 *
 * 단가 기준 (2026-11-26 시장 조사 + 원가 계산):
 *   · 컬러: 무한잉크 출력소 A4 1면 시세가 문서 위주 60~100원(사당 온누리인쇄 60원,
 *     이미지·배경 많으면 120원, 통큰오피스 100원), 컬러 레이저·무인 출력은 139~250원.
 *     2026-11-26 엡손 L6460(4색 안료) 기준 A4 컬러 단면 실원가는 용지 10원 + 잉크 9~20원
 *     + 소모 3원 = 25~35원이어서, 단면 90~100원·양면 80~90원을 권장 구간으로 잡았습니다.
 *     → 단면 100원 · 양면 90원 (권장 구간의 위쪽, 경쟁 시세 60~100원 안)
 *   · 흑백: 잉크젯 흑백은 장당 잉크 원가가 10원 미만으로 낮아, 같은 매장의 A4 흑백
 *     출력(단면 50원·양면 40원)보다 조금 낮은 단면 40원·양면 35원으로 임시 적용했습니다.
 *   · 이 값은 임시 단가입니다. 기종(L6460·L6490·GX2090·GX6090)을 정한 뒤 이 파일에서 조정하세요.
 */

import type { Sides } from './pricing';

/** 무한잉크 출력 색상 — 흑백 / 컬러 */
export type InkColor = 'mono' | 'color';

/** A4 1페이지(1면)당 무한잉크 출력 단가 (원) */
export const INK_PAGE_PRICE: Record<InkColor, Record<Sides, number>> = {
  mono: { single: 40, double: 35 },
  color: { single: 100, double: 90 },
};

export const INK_COLOR_LABEL: Record<InkColor, string> = { mono: '흑백', color: '컬러' };

/** 단가를 정한 근거 — 단가표 아래에 그대로 보여 줍니다. */
export const INK_PRICE_BASIS = [
  '컬러 A4 1면 시세는 문서 위주 60~100원(이미지·배경이 많으면 120원)이고, 컬러 레이저·무인 출력은 139~250원이었습니다.',
  '4색 안료 잉크 기준 A4 컬러 단면 실원가는 용지·잉크·소모품을 합쳐 25~35원이어서, 단면 90~100원·양면 80~90원을 권장 구간으로 잡았습니다.',
  '그래서 무한잉크 출력은 컬러 단면 100원·양면 90원, 흑백 단면 40원·양면 35원으로 임시 적용했습니다. 기종을 정한 뒤 조정합니다.',
];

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
  {
    title: '낮은 장당 원가',
    body: '잉크를 병으로 보충하는 무한잉크 방식이라 컬러를 많이 뽑아도 장당 비용이 낮습니다. 그만큼 컬러 단가를 낮게 드립니다.',
  },
];

export const INK_NOTICE =
  '무한잉크 출력은 안료 잉크로 컬러·흑백 모두 뽑는 상품입니다. A4 한 가지 규격이며, 단면·양면과 페이지 수를 고르면 바로 금액이 계산됩니다.';

export const INK_LEAD_LABEL = '영업일 1~2일 내 출고';
export const INK_LEAD_SHORT = '1~2일 출고';

export function inkUnitPrice(color: InkColor, sides: Sides): number {
  return INK_PAGE_PRICE[color][sides];
}

export function isInkColor(value: unknown): value is InkColor {
  return value === 'mono' || value === 'color';
}
