/** 인쇄용 파일 만들기·비교를 브라우저에서 그대로 돌려 보는 시험 화면 (verify-print-file.cjs 가 씁니다) */
import { checkPrintPdf, createPrintWorker, makePrintFile } from '../../src/lib/print-file';

const read = async (name: string) => new Uint8Array(await (await fetch(`/${name}`)).arrayBuffer());
const readAll = (names: string[]) => Promise.all(names.map(read));

Object.assign(window, {
  async make(names: string[], grayPages: number[]) {
    const files = await readAll(names);
    const started = performance.now();
    let compareAt = 0;
    try {
      const result = await makePrintFile(files, grayPages, ({ step }) => {
        if (step === 'compare' && !compareAt) compareAt = performance.now();
      });
      const seconds = (performance.now() - started) / 1000;
      let text = '';
      for (let at = 0; result.bytes.length < 100e6 && at < result.bytes.length; at += 32768) text += String.fromCharCode(...result.bytes.subarray(at, at + 32768));
      return { ok: result.ok, failures: result.failures, seconds, build: (compareAt - started) / 1000, size: result.bytes.length, base64: btoa(text) };
    } catch (error) {
      return { ok: false, error: (error as Error).message };
    }
  },
  async check(names: string[], changed: string, grayPages: number[]) {
    const worker = createPrintWorker();
    try {
      return await checkPrintPdf(await readAll(names), await read(changed), grayPages, worker);
    } finally {
      worker.terminate();
    }
  },
});
document.title = 'ready';
