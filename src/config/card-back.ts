import type { CardPaper } from './business-card';
import { cardUnitPrice } from './business-card';

/**
 * 단면 손님에게 보여 주는 추천 뒷면 (영민님 의견 2026-12-25)
 * - 미리 골라 두지 않습니다. [이 뒷면 넣기]를 눌러야 양면으로 바뀌고 금액이 더해집니다.
 * - 금액은 새로 정하지 않고 단면·양면 차이(business-card.ts priceDelta)를 그대로 씁니다.
 */
export type CardBackId = 'pattern' | 'solid' | 'center';

export const CARD_BACKS: { id: CardBackId; label: string }[] = [
  { id: 'pattern', label: '로고 무늬' },
  { id: 'solid', label: '색 바탕' },
  { id: 'center', label: '가운데 로고' },
];

export function isCardBack(value: unknown): value is CardBackId {
  return CARD_BACKS.some((back) => back.id === value);
}

export function cardBackLabel(id: CardBackId): string {
  return CARD_BACKS.find((back) => back.id === id)?.label ?? '';
}

/** 단면을 양면으로 바꿀 때 더하는 금액 */
export function cardBackPrice(paper: CardPaper, units: number): number {
  return (cardUnitPrice(paper, 'double4') - cardUnitPrice(paper, 'single4')) * units;
}
