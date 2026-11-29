// 테스트용 혼합 PDF 생성 — 앞 3페이지는 흑백, 뒤 3페이지는 컬러
// 사용법: node scripts/make-mixed-pdf.mjs [출력경로]
import { writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const outPath = process.argv[2] ?? path.join(process.cwd(), 'scripts', 'sample-mixed.pdf');
const monoPages = 3;
const colorPages = 3;

const doc = await PDFDocument.create();
const font = await doc.embedFont(StandardFonts.HelveticaBold);
const body = await doc.embedFont(StandardFonts.Helvetica);

for (let i = 0; i < monoPages + colorPages; i += 1) {
  const isColor = i >= monoPages;
  const page = doc.addPage([595.28, 841.89]);
  const { width, height } = page.getSize();
  const header = isColor ? rgb(0.12, 0.31, 0.85) : rgb(0.2, 0.2, 0.2);
  page.drawRectangle({ x: 0, y: height - 110, width, height: 110, color: header });
  page.drawText(isColor ? 'COLOR PAGE' : 'MONO PAGE', { x: 48, y: height - 68, size: 24, font, color: rgb(1, 1, 1) });
  page.drawText(`Page ${i + 1}`, { x: 48, y: height - 160, size: 28, font, color: rgb(0.07, 0.1, 0.18) });
  for (let line = 0; line < 14; line += 1) {
    page.drawRectangle({
      x: 48,
      y: height - 220 - line * 26,
      width: width - 96,
      height: 8,
      color: rgb(0.6, 0.6, 0.6),
    });
  }
  if (isColor) {
    page.drawRectangle({ x: 48, y: 120, width: 160, height: 90, color: rgb(0.91, 0.0, 0.49) });
    page.drawRectangle({ x: 228, y: 120, width: 160, height: 90, color: rgb(1.0, 0.82, 0.0) });
  }
  page.drawText('COPYBOX color detection sample', { x: 48, y: 60, size: 9, font: body, color: rgb(0.6, 0.63, 0.7) });
}

await mkdir(path.dirname(outPath), { recursive: true });
await writeFile(outPath, await doc.save());
console.log(`wrote ${outPath} (${monoPages + colorPages} pages, mono ${monoPages} / color ${colorPages})`);
