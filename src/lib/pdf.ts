/**
 * PDF 페이지별 컬러/흑백 자동 판별 (브라우저 pdf.js)
 *
 * 안료 잉크의 '혼합' 견적을 위해 PDF를 그려 보고,
 * 페이지마다 RGB 값을 검사해 컬러 쪽수와 흑백 쪽수를 나눕니다.
 *
 * - 빨간 점·파란 밑줄처럼 뚜렷한 색은 조금만 있어도, 옅은 색은 어느 정도 넓게 있으면 컬러 페이지로 봅니다.
 *   스캔·JPEG 압축에서 생기는 미세한 색 오차는 아래 기준값으로 걸러 냅니다.
 * - 파일은 서버로 보내지 않고 브라우저 메모리 안에서만 읽습니다.
 */

import { openPdfDocument } from './pdfjs';

/** 1mm 남짓한 점도 보이게 A4 폭을 600픽셀로 그립니다 (1픽셀 = 0.35mm) */
const RENDER_WIDTH = 600;
/** 뚜렷한 색 — 색 차이가 이만큼 큰 픽셀이 몇 개만 있어도 컬러 */
const VIVID_CHROMA = 60;
const VIVID_PIXEL_MIN = 8;
/** 옅은 색 — 스캔·압축의 색 오차와 헷갈리지 않게 넓게(가로세로 8mm쯤) 있어야 컬러 */
const PALE_PIXEL_MIN = 576;
/** 밝은 곳은 색 차이 18부터, 어두운 곳은 36부터 셉니다. 검정에 가까운 남색 글자는 눈에 검정으로 보여 세지 않습니다. */
function isPale(max: number, chroma: number): boolean {
  return chroma >= 36 ? max >= 80 : chroma >= 18 && max >= 160;
}

export interface PdfColorScanResult {
  pages: number;
  colorPages: number;
  monoPages: number;
  /** 컬러로 판별된 페이지 번호 (1부터) */
  colorPageNumbers: number[];
  /** 그중 흑백으로 바꾸면 연한 색이 잘 안 보일 수 있는 페이지 */
  faintPageNumbers: number[];
}

export interface PdfColorScanProgress {
  done: number;
  total: number;
}

/** PDF 페이지 수 (A4 흑백·안료 잉크 업로드 공통) — 파일은 서버로 보내지 않고 브라우저에서만 읽습니다. */
export async function countPdfPages(file: File): Promise<number> {
  const doc = await openPdfDocument(new Uint8Array(await file.arrayBuffer()));
  try {
    return doc.numPages;
  } finally {
    await doc.destroy();
  }
}

/** 컬러로 세는 픽셀인지 — 화면에서 색이 있는 곳을 표시할 때도 같은 기준을 씁니다. */
export function isColorPixel(r: number, g: number, b: number): boolean {
  const max = Math.max(r, g, b);
  const chroma = max - Math.min(r, g, b);
  return chroma >= VIVID_CHROMA || isPale(max, chroma);
}

/** 노란 글자처럼 색은 뚜렷한데 흑백으로 바꾸면 흰 종이와 비슷해지는 밝기 */
const FAINT_GRAY = 190;
const FAINT_PIXEL_MIN = 40;

function readPageColor(context: CanvasRenderingContext2D): { color: boolean; faint: boolean } {
  const { width, height } = context.canvas;
  const { data } = context.getImageData(0, 0, width, height);
  let vivid = 0;
  let pale = 0;
  let faint = 0;
  for (let offset = 0; offset < data.length; offset += 4) {
    const r = data[offset];
    const g = data[offset + 1];
    const b = data[offset + 2];
    const max = Math.max(r, g, b);
    const chroma = max - Math.min(r, g, b);
    if (chroma >= VIVID_CHROMA) {
      vivid += 1;
      if (r * 30 + g * 59 + b * 11 >= FAINT_GRAY * 100) faint += 1;
    }
    if (isPale(max, chroma)) pale += 1;
  }
  return { color: vivid >= VIVID_PIXEL_MIN || pale >= PALE_PIXEL_MIN, faint: faint >= FAINT_PIXEL_MIN };
}

/** PDF를 페이지별로 훑어 컬러·흑백 쪽수를 셉니다. */
export async function scanPdfColors(
  file: File,
  onProgress?: (progress: PdfColorScanProgress) => void,
): Promise<PdfColorScanResult> {
  const doc = await openPdfDocument(new Uint8Array(await file.arrayBuffer()));
  const total = doc.numPages;
  const colorPageNumbers: number[] = [];
  const faintPageNumbers: number[] = [];

  try {
    for (let pageNumber = 1; pageNumber <= total; pageNumber += 1) {
      const page = await doc.getPage(pageNumber);
      const base = page.getViewport({ scale: 1 });
      const scale = RENDER_WIDTH / base.width;
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (context) {
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: context, viewport, background: '#ffffff' }).promise;
        const found = readPageColor(context);
        if (found.color) colorPageNumbers.push(pageNumber);
        if (found.color && found.faint) faintPageNumbers.push(pageNumber);
      }
      page.cleanup();
      canvas.width = 0;
      canvas.height = 0;
      onProgress?.({ done: pageNumber, total });
    }
  } finally {
    await doc.destroy();
  }

  return {
    pages: total,
    colorPages: colorPageNumbers.length,
    monoPages: total - colorPageNumbers.length,
    colorPageNumbers,
    faintPageNumbers,
  };
}
