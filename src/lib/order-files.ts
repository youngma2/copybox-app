import type { OrderFile, OrderFileRole } from './storage/types';
import { isGoods, needsProof, proofProductName } from '../config/goods';

/** 저장 이름 앞에 붙는 순서 — 본문 01, 02… / 표지 cover-01… (Worker 의 저장 경로 규칙과 같음) */
export function orderFilePrefix(role: OrderFileRole, sortOrder: number): string {
  const seq = String(Math.max(1, sortOrder)).padStart(2, '0');
  if (role === 'body') return seq;
  return `${role}-${seq}`;
}

/** 인쇄용으로 한 권에 묶는 파일인지 (본문·표지). 로고·기존 명함 사진·확정 파일(인쇄용·시안용)은 따로 보여 줍니다. */
export function isBookFile(file: Pick<OrderFile, 'role'>): boolean {
  return file.role === 'body' || file.role === 'cover';
}

export const ORDER_FILE_ROLE_LABEL: Record<OrderFileRole, string> = {
  body: '본문',
  cover: '표지',
  logo: '로고',
  sample: '기존 명함 사진',
  back: '추천 뒷면',
  print: '인쇄용 PDF',
  design: '시안용 PDF',
};

/** 로고·명함 사진은 하나씩만 받으므로 두 번째 파일은 그림으로 바꾸기 전 원본(PDF·AI·SVG)입니다. */
const isPicture = (file: Pick<OrderFile, 'role'>) => file.role === 'logo' || file.role === 'sample';

/** 화면에 보이는 순서 표시 — "본문 1" / "표지" */
export function orderFileLabel(file: Pick<OrderFile, 'role' | 'sortOrder'>, coverCount = 1, product?: string): string {
  // 시안을 확인하는 상품의 body 는 손님이 올린 완성된 파일입니다.
  if (product && needsProof(product) && file.role === 'body') return `${proofProductName(product)} 파일`;
  if (isGoods(product) && file.role === 'sample') return '넣을 사진';
  if (file.role === 'cover') return coverCount > 1 ? `표지 ${file.sortOrder}` : '표지';
  if (file.role !== 'body') return file.sortOrder > 1 ? `${ORDER_FILE_ROLE_LABEL[file.role]} ${isPicture(file) ? '원본' : file.sortOrder}` : ORDER_FILE_ROLE_LABEL[file.role];
  return `본문 ${file.sortOrder}`;
}

/** 표지 먼저, 그다음 본문 순서대로 — 한 권으로 묶는 순서 */
export function sortOrderFiles<T extends Pick<OrderFile, 'role' | 'sortOrder'>>(files: T[]): T[] {
  const rank: Record<OrderFileRole, number> = { cover: 0, body: 1, logo: 2, sample: 3, back: 4, print: 5, design: 6 };
  return [...files].sort((a, b) => (a.role === b.role ? a.sortOrder - b.sortOrder : rank[a.role] - rank[b.role]));
}
