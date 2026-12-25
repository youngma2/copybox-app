/**
 * 인쇄용 파일과 원본 비교 — 네 가지가 모두 맞아야 통과입니다.
 *
 *  1. 쪽수·순서·종이 크기·돌림
 *  2. 글자 (흑백으로 바꾼 쪽은 그림이라 3번으로 봅니다)
 *  3. 쪽마다 찍은 그림
 *  4. 색 — 흑백 쪽에 색이 하나도 없고, 컬러 쪽의 색은 원본과 같은지
 *
 * 같은 비교를 서로 다른 두 프로그램(pdf.js · PDFium)으로 한 번씩 합니다.
 * 한 프로그램이 원본을 잘못 읽어 잘못 바꿨다면 다른 프로그램의 그림과 달라져 걸립니다.
 */

/** 그대로 둔 쪽을 비교할 때 그리는 촘촘함 */
export const COMPARE_DPI = 150;
/** 흑백으로 바꾼 쪽은 획 하나까지 보려고 더 촘촘하게 그립니다. */
export const GRAY_COMPARE_DPI = 300;

export type CheckKind = 'pages' | 'text' | 'picture' | 'color';

export interface CheckFailure {
  /** 이어 붙인 뒤의 쪽 번호 — 파일 전체 문제면 null */
  page: number | null;
  kind: CheckKind;
}

export interface Picture {
  width: number;
  height: number;
  /** RGBA */
  data: Uint8Array | Uint8ClampedArray;
}

/** 두 프로그램이 똑같이 내주는 쪽 정보 */
export interface ReadablePdf {
  pageCount: number;
  /** 보이는 칸과 돌림 — 숫자가 같으면 종이 크기·방향이 같음 */
  shape(page: number): Promise<number[]>;
  text(page: number): Promise<string>;
  picture(page: number, dpi: number): Promise<Picture>;
}

/** 원본의 한 쪽을 흑백으로 바꾼 것과 바꾼 파일의 그 쪽이 같은 그림인지 — 프로그램마다 보는 방법이 다릅니다. */
export type GrayCheck = (original: { source: ReadablePdf; page: number }, changed: ReadablePdf, page: number) => Promise<boolean>;

/** 그대로 둔 쪽은 똑같이 그려져야 합니다. 이만큼까지는 계산 끝자리 차이로 봅니다. */
const SAME_CHANNEL_GAP = 4;
/**
 * 흑백 쪽 — 글자 테두리의 번짐은 프로그램마다 조금씩 달라, 가로세로 1mm쯤(150dpi 3×3)의 평균끼리 비교합니다.
 * 바르게 바꾼 쪽은 이 값을 넘는 칸이 없고, 글자 하나만 달라도 20칸 넘게 나옵니다 (scripts/verify-print-file.cjs).
 */
const GRAY_BLOCK_GAP = 56;
const GRAY_BLOCK_MIN = 6;

export function samePicture(a: Picture, b: Picture): boolean {
  if (a.width !== b.width || a.height !== b.height) return false;
  for (let index = 0; index < a.data.length; index += 1) {
    if (Math.abs(a.data[index] - b.data[index]) > SAME_CHANNEL_GAP) return false;
  }
  return true;
}

export function isColorless({ data }: Picture): boolean {
  for (let index = 0; index < data.length; index += 4) {
    if (data[index] !== data[index + 1] || data[index] !== data[index + 2]) return false;
  }
  return true;
}

/** 색 그림을 밝기만 남긴 그림으로 */
export function toGray({ data }: Picture): Uint8Array {
  const gray = new Uint8Array(data.length / 4);
  for (let index = 0, at = 0; index < gray.length; index += 1, at += 4) {
    gray[index] = (data[at] * 30 + data[at + 1] * 59 + data[at + 2] * 11) / 100;
  }
  return gray;
}

/**
 * 밝기 그림 두 장이 같은지 — factor 는 한 칸(150dpi 1픽셀)에 들어가는 픽셀 수입니다.
 * 흑백으로 바꾼 쪽과 원본을 같은 크기로 그려 넣습니다.
 */
export function sameGray(a: Uint8Array, b: Uint8Array, width: number, factor: number): boolean {
  if (a.length !== b.length) return false;
  const columns = Math.floor(width / factor);
  const lines = Math.floor(a.length / width / factor);
  const limit = GRAY_BLOCK_GAP * factor * factor * 9;
  let blocks = 0;
  let top = new Int32Array(columns);
  let middle = new Int32Array(columns);
  let bottom = new Int32Array(columns);
  for (let y = 0; y < lines; y += 1) {
    bottom.fill(0);
    for (let line = y * factor; line < (y + 1) * factor; line += 1) {
      let at = line * width;
      for (let x = 0; x < columns; x += 1) {
        for (const end = at + factor; at < end; at += 1) bottom[x] += a[at] - b[at];
      }
    }
    let sum = 0;
    for (let x = 0; x < columns; x += 1) {
      sum += top[x] + middle[x] + bottom[x];
      if (x > 2) sum -= top[x - 3] + middle[x - 3] + bottom[x - 3];
      if (sum > limit || sum < -limit) {
        blocks += 1;
        if (blocks >= GRAY_BLOCK_MIN) return false;
      }
    }
    [top, middle, bottom] = [middle, bottom, top];
  }
  return true;
}

/** 원본(여러 파일이면 이어 붙인 순서)의 page 쪽 — 어느 파일 몇 쪽인지 */
export function locate(originals: ReadablePdf[], page: number): { source: ReadablePdf; page: number } | null {
  let left = page;
  for (const source of originals) {
    if (left <= source.pageCount) return { source, page: left };
    left -= source.pageCount;
  }
  return null;
}

export async function compareWithOriginal(
  originals: ReadablePdf[],
  changed: ReadablePdf,
  grayPages: number[],
  sameGrayPage: GrayCheck,
  onProgress?: (done: number, total: number) => void,
): Promise<CheckFailure[]> {
  const total = originals.reduce((sum, source) => sum + source.pageCount, 0);
  if (changed.pageCount !== total) return [{ page: null, kind: 'pages' }];
  const gray = new Set(grayPages);
  const failures: CheckFailure[] = [];
  for (let page = 1; page <= total; page += 1) {
    const at = locate(originals, page)!;
    const [before, after] = [await at.source.shape(at.page), await changed.shape(page)];
    if (before.length !== after.length || before.some((value, index) => Math.abs(value - after[index]) > 0.01)) {
      failures.push({ page, kind: 'pages' });
      continue;
    }
    const result = await changed.picture(page, COMPARE_DPI);
    if (gray.has(page)) {
      if (!isColorless(result)) failures.push({ page, kind: 'color' });
      if (!(await sameGrayPage(at, changed, page))) failures.push({ page, kind: 'picture' });
    } else {
      if ((await at.source.text(at.page)) !== (await changed.text(page))) failures.push({ page, kind: 'text' });
      if (!samePicture(await at.source.picture(at.page, COMPARE_DPI), result)) failures.push({ page, kind: 'picture' });
    }
    onProgress?.(page, total);
  }
  return failures;
}
