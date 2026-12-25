/** pdf.js 불러오기 — 글꼴표(cMap)와 기본 글꼴도 같이 두어 한글 글꼴이 안 들어 있는 PDF도 되도록 그립니다. */
export async function loadPdfjs() {
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  return pdfjs;
}

export async function openPdfDocument(data: Uint8Array) {
  const pdfjs = await loadPdfjs();
  const asset = (folder: string) => new URL(`pdfjs/${folder}/`, document.baseURI).href;
  // pdf.js 가 받은 바이트를 가져가 버리므로 복사본을 줍니다.
  return pdfjs.getDocument({
    data: data.slice(),
    cMapUrl: asset('cmaps'),
    cMapPacked: true,
    isEvalSupported: false,
    standardFontDataUrl: asset('standard_fonts'),
  }).promise;
}
