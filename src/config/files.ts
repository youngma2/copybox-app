/**
 * 파일 업로드 설정 (설정·규칙층)
 *
 * · 한 파일 최대 200MB — Worker(worker/src/index.ts 의 MAX_FILE_BYTES)와 같은 값이어야 합니다.
 * · 운영 모드에서 VITE_FILES_API_URL(카피박스 파일 Worker 주소)이 있으면
 *   손님 파일이 Cloudflare R2 에 실제로 저장되고 주문자·주문 기록(order_files)에 연결됩니다.
 *   없으면 파일 이름·크기·페이지 수만 기록합니다.
 */

export const MAX_FILE_MB = 200;
export const MAX_FILE_BYTES = MAX_FILE_MB * 1024 * 1024;

export const FILES_API_URL = (import.meta.env.VITE_FILES_API_URL ?? '').trim().replace(/\/+$/, '');

/**
 * 파일 보관 동의 — 모든 상품 주문서에서 손님이 (선택)으로 고릅니다.
 * 특정 상품에서 빼려면 여기서 지우고 DB(schema_batch6.sql)에도 같은 규칙을 넣어 주세요.
 */
export const RETENTION_PRODUCTS = ['print', 'ink', 'card', 'envelope', 'flyer'] as const;

export function offersFileRetention(product: string): boolean {
  return (RETENTION_PRODUCTS as readonly string[]).includes(product);
}
