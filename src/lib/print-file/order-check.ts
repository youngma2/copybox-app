/**
 * 주문서와 원본 맞춰 보기 — 컬러 쪽 번호와 쪽수는 손님 브라우저가 적어 보낸 값이라,
 * 인쇄하기 전에 원본에서 색 있는 쪽을 다시 셉니다. (DB는 파일을 볼 수 없습니다)
 */
import { scanPdfColors } from '../pdf';
import type { Order } from '../storage';

export interface OrderGap {
  /** 주문서에 없는 컬러 쪽. 쪽 번호 없이 쪽수만 적힌 주문이면 색 있는 쪽 전부 */
  colorPages: number[];
  /** 원본의 색 있는 쪽수 · 원본 전체 쪽수 */
  foundColor: number;
  foundPages: number;
}

type OrderPages = Pick<Order, 'pages' | 'colorPages' | 'colorPageList' | 'grayPageList'>;

/** 원본이 주문서보다 많으면 어디가 많은지, 아니면 null */
export function findOrderGap(order: OrderPages, colored: number[], foundPages: number): OrderGap | null {
  let colorPages: number[] = [];
  if (order.colorPageList) {
    const known = new Set([...order.colorPageList, ...(order.grayPageList ?? [])]);
    colorPages = colored.filter((page) => !known.has(page));
  } else if (colored.length > (order.colorPages ?? 0)) {
    colorPages = colored;
  }
  if (colorPages.length === 0 && foundPages <= order.pages) return null;
  return { colorPages, foundColor: colored.length, foundPages };
}

/** 본문 파일을 순서대로 이어 색 있는 쪽 번호와 파일마다의 실제 쪽수를 셉니다. */
export async function scanOriginals(files: File[], onProgress?: (done: number, total: number) => void) {
  const colored: number[] = [];
  const pageCounts: number[] = [];
  let start = 0;
  for (const file of files) {
    const from = start;
    const found = await scanPdfColors(file, ({ done, total }) => onProgress?.(from + done, from + total));
    colored.push(...found.colorPageNumbers.map((page) => from + page));
    pageCounts.push(found.pages);
    start += found.pages;
  }
  return { colored, pageCounts, pages: start };
}
