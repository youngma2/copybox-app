/** 화면이 멈추지 않게 따로 도는 일꾼 — PDFium 으로 바꾸기와 두 번째 비교를 합니다. */
import { PDFiumLibrary, type PDFiumDocument, type PDFiumPage } from '@hyzyla/pdfium';
import wasmUrl from '@hyzyla/pdfium/pdfium.wasm?url';
import { buildPrintPdf, grayImage, openPdf, pixelSize, PrintFileError, visibleBox, type GrayImage } from './convert';
import { COMPARE_DPI, compareWithOriginal, sameGray, type CheckFailure, type ReadablePdf } from './compare';

export type WorkerRequest =
  | { type: 'build'; files: Uint8Array[]; grayPages: number[] }
  | { type: 'compare'; files: Uint8Array[]; changed: Uint8Array; grayPages: number[] };
export type WorkerReply =
  | { type: 'progress'; done: number; total: number }
  | { type: 'built'; bytes: Uint8Array }
  | { type: 'compared'; failures: CheckFailure[] }
  | { type: 'error'; message: string; known: boolean };

const ready = PDFiumLibrary.init({ wasmUrl });

interface PdfiumPdf extends ReadablePdf {
  /** 흑백으로 바꾼 쪽에 넣은 그림 */
  stored(page: number): Promise<GrayImage | null>;
  width(page: number, dpi: number): number;
  gray(page: number, size: { width: number; height: number }): Promise<Uint8Array>;
}

/** 넣은 그림은 원본을 다시 찍은 것과 픽셀 하나까지, 종이에 놓인 모습은 자리까지 맞춰 봅니다. */
async function sameGrayPage(original: PdfiumPdf, originalPage: number, changed: PdfiumPdf, page: number): Promise<boolean> {
  const image = await changed.stored(page);
  if (!image) return false;
  const before = await original.gray(originalPage, image);
  if (before.length !== image.data.length || before.some((value, index) => value !== image.data[index])) return false;
  return sameGray(before, await changed.gray(page, image), image.width, Math.round(image.width / changed.width(page, COMPARE_DPI)));
}

async function readWithPdfium(pdfium: PDFiumLibrary, bytes: Uint8Array): Promise<{ pdf: PdfiumPdf; close: () => void }> {
  const layout = await openPdf(bytes);
  const document: PDFiumDocument = await pdfium.loadDocument(bytes);
  let open: { number: number; page: PDFiumPage } | null = null;
  const pageAt = (number: number) => {
    if (open?.number !== number) {
      open?.page.close();
      open = { number, page: document.getPage(number - 1) };
    }
    return open.page;
  };
  return {
    pdf: {
      pageCount: document.getPageCount(),
      async shape(number) {
        const page = layout.getPage(number - 1);
        const { x, y, width, height } = visibleBox(page);
        return [x, y, width, height, ((page.getRotation().angle % 360) + 360) % 360];
      },
      text: async (number) => pageAt(number).getText(),
      stored: (number) => grayImage(layout.getPage(number - 1)),
      width: (number, dpi) => pixelSize(layout.getPage(number - 1), dpi).width,
      gray: async (number, size) =>
        (await pageAt(number).render({ width: size.width, height: size.height, scale: 1, colorSpace: 'Gray', renderFormFields: true, render: 'bitmap' })).data,
      picture: (number, dpi) =>
        pageAt(number).render({ ...pixelSize(layout.getPage(number - 1), dpi), scale: 1, renderFormFields: true, render: 'bitmap' }),
    },
    close: () => document.destroy(),
  };
}

const reply = (message: WorkerReply, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(message, transfer);

self.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  const onProgress = (done: number, total: number) => reply({ type: 'progress', done, total });
  try {
    const pdfium = await ready;
    if (data.type === 'build') {
      const bytes = await buildPrintPdf(pdfium, data, onProgress);
      reply({ type: 'built', bytes }, [bytes.buffer]);
      return;
    }
    const opened = [];
    try {
      for (const bytes of [...data.files, data.changed]) opened.push(await readWithPdfium(pdfium, bytes));
      const changed = opened[opened.length - 1].pdf;
      const failures = await compareWithOriginal(
        opened.slice(0, -1).map((row) => row.pdf),
        changed,
        data.grayPages,
        (original, result, page) => sameGrayPage(original.source as PdfiumPdf, original.page, result as PdfiumPdf, page),
        onProgress,
      );
      reply({ type: 'compared', failures });
    } finally {
      opened.forEach((row) => row.close());
    }
  } catch (error) {
    reply({ type: 'error', message: error instanceof Error ? error.message : String(error), known: error instanceof PrintFileError });
  }
};
