/**
 * 상품별 작성 중인 옵션 보관소 (브라우저 메모리)
 *
 * 탭을 옮겼다가 돌아와도 그 상품에서 고른 값이 남아 있게 합니다.
 * 상품끼리는 키가 달라 서로 섞이지 않습니다.
 */

const drafts = new Map<string, unknown>();

export function readDraft<T>(productId: string, fallback: T): T {
  return drafts.has(productId) ? (drafts.get(productId) as T) : fallback;
}

export function writeDraft<T>(productId: string, value: T): void {
  drafts.set(productId, value);
}

export function clearDraft(productId: string): void {
  drafts.delete(productId);
}
