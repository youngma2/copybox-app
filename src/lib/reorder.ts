import type { CardProofLog, Order } from './storage/types';

/**
 * 명함 재주문 — 원래 주문에서 다시 쓸 수 있는 '보관된 시안'을 고릅니다.
 * 확정한 시안(AI 시안은 한 회차에 여러 장이라 손님이 고른 번호까지)이 보관돼 있으면 그것을,
 * 아니면 보관된 시안 중 가장 최근 버전을 씁니다.
 * (DB 트리거 copybox_check_reorder_of 와 같은 조건: 명함 · proof · retain · 파일 있음 — schema_batch17.sql)
 */
export function reusableProof(order: Pick<Order, 'id' | 'product' | 'proofConfirmedVersion'>, logs: CardProofLog[]): CardProofLog | null {
  if (order.product !== 'card') return null;
  const kept = logs
    .filter((log) => log.orderId === order.id && log.kind === 'proof' && log.retain && log.proofUrl)
    .sort((a, b) => (b.version ?? 0) - (a.version ?? 0));
  const confirmed = confirmedProof(order, logs);
  return (
    kept.find((log) => log.id === confirmed?.id) ??
    kept.find((log) => log.version === order.proofConfirmedVersion) ??
    kept[0] ??
    null
  );
}

/** 손님이 확정한 바로 그 시안 (버전 + AI 시안 번호) */
export function confirmedProof(order: Pick<Order, 'id'>, logs: CardProofLog[]): CardProofLog | null {
  const confirm = [...logs].reverse().find((log) => log.orderId === order.id && log.kind === 'confirm');
  if (!confirm) return null;
  return (
    logs.find(
      (log) =>
        log.orderId === order.id &&
        log.kind === 'proof' &&
        log.version === confirm.version &&
        (log.variant ?? 1) === (confirm.variant ?? 1),
    ) ?? null
  );
}

/** 'v2' 또는 AI 시안이면 'v2 · 3번' */
export function proofShortLabel(proof: Pick<CardProofLog, 'version' | 'variant'>): string {
  return `v${proof.version ?? '?'}${proof.variant ? ` · ${proof.variant}번` : ''}`;
}
