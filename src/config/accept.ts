/**
 * [접수] — 사장님이 접수를 눌러야 인쇄 파일이 나옵니다 (2026-12-26 영민님).
 * 화면과 파일 Worker 가 같이 씁니다.
 */
import { needsProof } from './goods';

/**
 * 사장님이 손님 파일을 내려받지 못하는 때.
 * 시안을 만드는 상품은 시안을 만들려면 손님 파일이 필요하므로, 시안을 확정한 뒤부터 접수할 때까지만 막습니다.
 */
export function filesLocked(order: { product: string; proofStatus: string; acceptedAt: string | null }): boolean {
  if (order.acceptedAt) return false;
  return !needsProof(order.product) || order.proofStatus === 'confirmed';
}

export const FILES_LOCKED_TEXT = '[접수]를 누르면 파일을 받을 수 있어요.';
