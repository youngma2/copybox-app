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

/** PDF 페이지 수 (A4 흑백·안료 잉크 업로드 공통) — 파일은 서버로 보내지 않고 브라우저에서만 읽습니다. */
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
  let vivid = 0;
  let pale = 0;
  for (let offset = 0; offset < data.length; offset += 4) {
    if (data[offset + 3] < 24) continue; // 투명 픽셀은 건너뜁니다.
    const r = data[offset];
    const g = data[offset + 1];
    const b = data[offset + 2];
    const max = Math.max(r, g, b);
    const chroma = max - Math.min(r, g, b);
    if (chroma >= VIVID_CHROMA) vivid += 1;
    if (isPale(max, chroma)) pale += 1;
    if (vivid >= VIVID_PIXEL_MIN || pale >= PALE_PIXEL_MIN) return true;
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
