import type { CardProofLog, Order } from './storage/types';

/**
 * 명함 재주문 — 원래 주문에서 다시 쓸 수 있는 '보관된 시안'을 고릅니다.
 * 확정한 버전이 보관돼 있으면 그것을, 아니면 보관된 시안 중 가장 최근 버전을 씁니다.
 * (DB 트리거 copybox_check_reorder_of 와 같은 조건: 명함 · proof · retain · 파일 있음)
 */
export function reusableProof(order: Pick<Order, 'id' | 'product' | 'proofConfirmedVersion'>, logs: CardProofLog[]): CardProofLog | null {
  if (order.product !== 'card') return null;
  const kept = logs
    .filter((log) => log.orderId === order.id && log.kind === 'proof' && log.retain && log.proofUrl)
    .sort((a, b) => (b.version ?? 0) - (a.version ?? 0));
  return kept.find((log) => log.version === order.proofConfirmedVersion) ?? kept[0] ?? null;
}
