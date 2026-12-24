/**
 * PDF 페이지별 컬러/흑백 자동 판별 (브라우저 pdf.js)
 *
 * 잉크 방식의 '혼합' 견적을 위해 PDF를 낮은 해상도로 그려 보고,
 * 페이지마다 RGB 값을 검사해 컬러 쪽수와 흑백 쪽수를 나눕니다.
 *
 * - 색 차이(max−min 채널)가 일정 값보다 큰 픽셀이 일정 개수 이상이면 컬러 페이지로 봅니다.
 *   인쇄 상태·JPEG 압축에서 생기는 미세한 색 오차는 아래 기준값으로 보정합니다.
 * - 파일은 서버로 보내지 않고 브라우저 메모리 안에서만 읽습니다.
 */

const RENDER_WIDTH = 200;
/** 이보다 큰 색 차이가 있으면 '색이 있는 픽셀'로 봅니다 (미세 색 오차 보정) */
const CHROMA_THRESHOLD = 18;
/** 색이 있는 픽셀이 이만큼 있어야 컬러 페이지로 판단합니다 (안티에일리어싱·노이즈 무시) */
const COLOR_PIXEL_MIN = 16;
/** 픽셀을 이 간격으로 샘플링합니다 */
const SAMPLE_STEP = 2;

export interface PdfColorScanResult {
  pages: number;
  colorPages: number;
  monoPages: number;
  /** 컬러로 판별된 페이지 번호 (1부터) */
  colorPageNumbers: number[];
}

export interface PdfColorScanProgress {
  done: number;
  total: number;
}

export async function loadPdfjs() {
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  return pdfjs;
}

/** PDF 페이지 수 (A4 흑백·잉크 방식 업로드 공통) — 파일은 서버로 보내지 않고 브라우저에서만 읽습니다. */
export async function countPdfPages(file: File): Promise<number> {
  const pdfjs = await loadPdfjs();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  try {
    return doc.numPages;
  } finally {
    await doc.destroy();
  }
}

function pageHasColor(canvas: HTMLCanvasElement): boolean {
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return false;
  const { width, height } = canvas;
  if (width === 0 || height === 0) return false;
  const { data } = context.getImageData(0, 0, width, height);
  let colored = 0;
  for (let y = 0; y < height; y += SAMPLE_STEP) {
    for (let x = 0; x < width; x += SAMPLE_STEP) {
      const offset = (y * width + x) * 4;
      if (data[offset + 3] < 24) continue; // 투명 픽셀은 건너뜁니다.
      const r = data[offset];
      const g = data[offset + 1];
      const b = data[offset + 2];
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      if (max - min >= CHROMA_THRESHOLD) {
        colored += 1;
        if (colored >= COLOR_PIXEL_MIN) return true;
      }
    }
  }
  return false;
}

/** PDF를 페이지별로 훑어 컬러·흑백 쪽수를 셉니다. */
export async function scanPdfColors(
  file: File,
  onProgress?: (progress: PdfColorScanProgress) => void,
): Promise<PdfColorScanResult> {
  const pdfjs = await loadPdfjs();
  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjs.getDocument({ data }).promise;
  const total = doc.numPages;
  const colorPageNumbers: number[] = [];

  try {
    for (let pageNumber = 1; pageNumber <= total; pageNumber += 1) {
      const page = await doc.getPage(pageNumber);
      const base = page.getViewport({ scale: 1 });
      const scale = Math.max(0.15, Math.min(1, RENDER_WIDTH / base.width));
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (context) {
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: context, viewport, background: '#ffffff' }).promise;
        if (pageHasColor(canvas)) colorPageNumbers.push(pageNumber);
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
  };
}
