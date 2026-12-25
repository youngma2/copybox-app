/**
 * [인쇄용 파일 받기] — 만들고(PDFium), 두 프로그램으로 원본과 비교한 뒤, 모두 맞을 때만 파일을 내줍니다.
 * 파일은 이 브라우저 안에서만 다루고 어디에도 올리지 않습니다.
 */
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { openPdfDocument } from '../pdfjs';
import { compareWithOriginal, GRAY_COMPARE_DPI, sameGray, toGray, type CheckFailure, type Picture, type ReadablePdf } from './compare';
import type { WorkerReply, WorkerRequest } from './worker';

export type { CheckFailure, CheckKind } from './compare';

export type PrintFileStep = 'scan' | 'build' | 'compare';
export interface PrintFileProgress {
  step: PrintFileStep;
  done: number;
  total: number;
}

export interface PrintFileResult {
  /** 통과했을 때만 인쇄용으로 내줍니다. 못 통과했으면 어디가 다른지 보여 주는 데만 씁니다. */
  ok: boolean;
  bytes: Uint8Array;
  failures: CheckFailure[];
}

function runWorker<T extends WorkerReply['type']>(
  worker: Worker,
  request: WorkerRequest,
  want: T,
  onProgress: (done: number, total: number) => void,
): Promise<Extract<WorkerReply, { type: T }>> {
  return new Promise((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
      if (data.type === 'progress') onProgress(data.done, data.total);
      else if (data.type === 'error') reject(new Error(data.known ? data.message : `파일을 바꾸지 못했어요. (${data.message})`));
      else if (data.type === want) resolve(data as Extract<WorkerReply, { type: T }>);
    };
    worker.onerror = (event) => reject(new Error(`파일을 바꾸지 못했어요. (${event.message || '프로그램을 불러오지 못함'})`));
    worker.postMessage(request);
  });
}

async function pageToPicture(doc: PDFDocumentProxy, number: number, dpi: number, canvas: HTMLCanvasElement): Promise<Picture> {
  const page = await doc.getPage(number);
  const viewport = page.getViewport({ scale: dpi / 72 });
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('비교할 그림을 그리지 못했어요.');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: context, viewport, background: '#ffffff', intent: 'print' }).promise;
  page.cleanup();
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

function readWithPdfjs(doc: PDFDocumentProxy, canvas: HTMLCanvasElement): ReadablePdf {
  return {
    pageCount: doc.numPages,
    async shape(number) {
      const page = await doc.getPage(number);
      return [...page.view, page.rotate, page.userUnit];
    },
    async text(number) {
      const content = await (await doc.getPage(number)).getTextContent();
      return content.items.map((item) => ('str' in item ? item.str : '')).join('\n');
    },
    picture: (number, dpi) => pageToPicture(doc, number, dpi, canvas),
  };
}

/** 원본과 비교 — 두 프로그램의 결과를 합쳐 쪽 순서로 */
export async function checkPrintPdf(
  files: Uint8Array[],
  changed: Uint8Array,
  grayPages: number[],
  worker: Worker,
  onProgress?: (done: number, total: number) => void,
): Promise<CheckFailure[]> {
  let first = 0;
  let second = 0;
  const report = (total: number) => onProgress?.(first + second, total * 2);
  const other = runWorker(worker, { type: 'compare', files, changed, grayPages }, 'compared', (done, total) => {
    second = done;
    report(total);
  });
  // 먼저 끝난 쪽에서 오류가 나도 나중에 함께 던집니다.
  other.catch(() => undefined);
  const docs: PDFDocumentProxy[] = [];
  try {
    for (const bytes of [...files, changed]) docs.push(await openPdfDocument(bytes));
    const canvas = document.createElement('canvas');
    const readable = docs.map((doc) => readWithPdfjs(doc, canvas));
    const mine = await compareWithOriginal(
      readable.slice(0, -1),
      readable[readable.length - 1],
      grayPages,
      async (original, result, page) => {
        const before = await original.source.picture(original.page, GRAY_COMPARE_DPI);
        const after = await result.picture(page, GRAY_COMPARE_DPI);
        return sameGray(toGray(before), toGray(after), before.width, 2);
      },
      (done, total) => {
        first = done;
        report(total);
      },
    );
    canvas.width = 0;
    const all = [...mine, ...(await other).failures];
    return all
      .filter((row, index) => all.findIndex((item) => item.page === row.page && item.kind === row.kind) === index)
      .sort((a, b) => (a.page ?? 0) - (b.page ?? 0));
  } finally {
    docs.forEach((doc) => void doc.destroy());
  }
}

export function createPrintWorker(): Worker {
  return new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
}

export async function makePrintFile(
  files: Uint8Array[],
  grayPages: number[],
  onProgress?: (progress: PrintFileProgress) => void,
): Promise<PrintFileResult> {
  const worker = createPrintWorker();
  try {
    const { bytes } = await runWorker(worker, { type: 'build', files, grayPages }, 'built', (done, total) =>
      onProgress?.({ step: 'build', done, total }),
    );
    const failures = await checkPrintPdf(files, bytes, grayPages, worker, (done, total) =>
      onProgress?.({ step: 'compare', done, total }),
    );
    return { ok: failures.length === 0, bytes, failures };
  } finally {
    worker.terminate();
  }
}
