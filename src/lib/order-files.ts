import type { OrderFile, OrderFileRole } from './storage/types';

/** 저장 이름 앞에 붙는 순서 — 본문 01, 02… / 표지 cover-01… (Worker 의 저장 경로 규칙과 같음) */
export function orderFilePrefix(role: OrderFileRole, sortOrder: number): string {
  const seq = String(Math.max(1, sortOrder)).padStart(2, '0');
  return role === 'cover' ? `cover-${seq}` : seq;
}

/** 화면에 보이는 순서 표시 — "본문 1" / "표지" */
export function orderFileLabel(file: Pick<OrderFile, 'role' | 'sortOrder'>, coverCount = 1): string {
  if (file.role === 'cover') return coverCount > 1 ? `표지 ${file.sortOrder}` : '표지';
  return `본문 ${file.sortOrder}`;
}

/** 표지 먼저, 그다음 본문 순서대로 — 한 권으로 묶는 순서 */
export function sortOrderFiles<T extends Pick<OrderFile, 'role' | 'sortOrder'>>(files: T[]): T[] {
  return [...files].sort((a, b) =>
    a.role === b.role ? a.sortOrder - b.sortOrder : a.role === 'cover' ? -1 : 1,
  );
}
