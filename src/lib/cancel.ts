import type { CancelReason, Order } from './storage/types';

/** 손님이 바로 취소할 수 있는지 — null 이면 됨, 아니면 보여 줄 이유. DB copybox_cancel_block (44차)과 같은 규칙 */
export function cancelBlock(order: Pick<Order, 'status' | 'acceptedAt'>): string | null {
  if (order.status === 'canceled') return '이미 취소한 주문이에요.';
  if (order.acceptedAt) return '접수한 주문이라 바로 취소할 수 없어요. 취소 요청을 보내 주세요.';
  return null;
}

/** 접수 뒤 [취소 요청] — 보내기 전 · 답을 기다림 · 거절함. 보낼 수 없으면 null */
export function cancelRequestState(
  order: Pick<Order, 'status' | 'acceptedAt' | 'cancelRequestedAt' | 'cancelRefusedAt'>,
): 'open' | 'waiting' | 'refused' | null {
  if (order.status === 'canceled' || !order.acceptedAt) return null;
  if (order.cancelRefusedAt) return 'refused';
  if (order.cancelRequestedAt) return 'waiting';
  return order.status === 'printing' || order.status === 'done' ? 'open' : null;
}

export const CANCEL_REASON_LABEL: Record<CancelReason, string> = {
  change_mind: '손님이 취소함',
  requested: '취소 요청을 받아 줌',
  rejected: '만들 수 없는 주문',
  fault: '카피박스 잘못(불량·오타·누락)',
};

/** 취소한 뒤 알림 글 */
export const CANCEL_DONE_TEXT = {
  done: '주문을 취소하고 결제한 금액을 모두 환불했어요. 카드사에 따라 며칠 걸릴 수 있어요.',
  pending: '주문을 취소했어요. 환불은 처리하는 중이에요.',
  none: '주문을 취소했어요.',
} as const;
