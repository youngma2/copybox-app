/**
 * 상품별 작성 중인 옵션 보관소 (브라우저 메모리)
 *
 * 탭을 옮겼다가 돌아와도 그 상품에서 고른 값이 남아 있게 합니다.
 * 상품끼리는 키가 달라 서로 섞이지 않습니다.
 */

import type { ListedFile } from '../components/FileListUploader';

const drafts = new Map<string, unknown>();

export function readDraft<T>(productId: string, fallback: T): T {
  return drafts.has(productId) ? (drafts.get(productId) as T) : fallback;
}

export function writeDraft<T>(productId: string, value: T): void {
  drafts.set(productId, value);
}

/** 안료 잉크에서 A4 흑백으로 넘어갈 때 함께 가져가는 파일 — 받은 화면이 한 번 쓰고 비웁니다. */
export interface MovedFiles {
  body: ListedFile[];
  cover: ListedFile[];
}

let movedFiles: MovedFiles | null = null;

export function readMovedFiles(): MovedFiles | null {
  return movedFiles;
}

export function setMovedFiles(files: MovedFiles | null): void {
  movedFiles = files;
}

