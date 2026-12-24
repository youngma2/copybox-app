/** 첫 주문 할인 금액 줄 — A4 흑백 · 잉크 방식 계산기가 함께 씁니다. */

import { FIRST_ORDER } from '../../config/first-order';
import { won } from '../../lib/format';
import type { QuoteLine } from '../types';

export interface FirstOrderQuote {
  /** 할인 금액 (조건이 안 맞으면 0) */
  amount: number;
  lines: QuoteLine[];
  /** 할인이 열려 있는데 아직 조건이 안 맞을 때의 안내 */
  hint?: string;
}

/** base = 출력비 + 표지 + 제본비 */
export function firstOrderQuote(open: boolean, base: number, isEco: boolean): FirstOrderQuote {
  if (!open) return { amount: 0, lines: [] };
  if (isEco) return { amount: 0, lines: [], hint: '첫 주문 할인은 여유 제작 특가와 함께 쓸 수 없어요.' };
  if (base < FIRST_ORDER.minAmount) {
    return {
      amount: 0,
      lines: [],
      hint: `첫 주문은 출력·제본비가 ${won(FIRST_ORDER.minAmount)} 이상이면 ${won(FIRST_ORDER.amount)} 할인돼요.`,
    };
  }
  return {
    amount: FIRST_ORDER.amount,
    lines: [
      {
        label: '첫 주문 할인',
        detail: `출력·제본비 ${won(FIRST_ORDER.minAmount)} 이상 · 가족마다 첫 주문 한 번`,
        amount: FIRST_ORDER.amount,
        tone: 'discount',
        testId: 'first-order-discount',
      },
    ],
  };
}
