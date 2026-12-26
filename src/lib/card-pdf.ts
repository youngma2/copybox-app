/**
 * 직접 꾸민 명함 → 인쇄용 PDF (손님 기기 안에서 만듦)
 * 작업 크기(재단 + 사방 1mm), CMYK, 글자는 모두 외곽선. 재단선은 TrimBox 로 넣고 그림으로 그리지 않습니다.
 */
import {
  PDFDocument,
  cmyk,
  concatTransformationMatrix,
  drawObject,
  popGraphicsState,
  pushGraphicsState,
  type PDFPage,
  type PDFRef,
} from 'pdf-lib';
import { PROOF_PRINT_SPEC, WIDE_BLACK_MM } from '../config/ai-proof';
import { cmykOf, colorOf, logoBox, rgbToCmyk, type CardDesign, type CardLogo, type SideKey } from './card-design';
import { artOf } from './card-art';
import { checkCardPrint } from './card-print-check';
import { loadGlyphs, shapeScale, shapeText } from './card-type';

const PT = 72 / 25.4;
/** 로고는 인쇄 크기에서 이 해상도까지만 — 파일이 커지지 않게 */
const LOGO_DPI = 600;

/** wide: 넓게 칠하는 면. 검정이면 먹만으로는 흐려 보여 C를 조금 더한 진한 먹으로 */
function inkOf(hex: string, wide = false) {
  const [c, m, y, k] = cmykOf(hex);
  return wide && k === 1 ? cmyk(PROOF_PRINT_SPEC.wideBlackCyan / 100, 0, 0, 1) : cmyk(c, m, y, k);
}

async function embedLogo(pdf: PDFDocument, logo: CardLogo, widthMm: number): Promise<PDFRef> {
  const image = new Image();
  image.src = logo.url;
  await image.decode();
  const width = Math.max(1, Math.round(Math.min(logo.width, (widthMm / 25.4) * LOGO_DPI)));
  const height = Math.max(1, Math.round((width * logo.height) / logo.width));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('no canvas');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, width, height);
  const { data } = ctx.getImageData(0, 0, width, height);
  const inks = new Uint8Array(width * height * 4);
  const alpha = new Uint8Array(width * height);
  for (let at = 0; at < alpha.length; at += 1) {
    const from = at * 4;
    alpha[at] = data[from + 3];
    if (alpha[at] === 0) continue;
    const ink = rgbToCmyk(data[from] / 255, data[from + 1] / 255, data[from + 2] / 255);
    // 색은 버림 — 반올림이 쌓여 잉크 한도를 넘지 않게
    for (let channel = 0; channel < 3; channel += 1) inks[from + channel] = Math.floor(ink[channel] * 255 + 1e-6);
    inks[from + 3] = Math.round(ink[3] * 255);
  }
  const shared = { Type: 'XObject', Subtype: 'Image', Width: width, Height: height, BitsPerComponent: 8 };
  const mask = pdf.context.register(pdf.context.flateStream(alpha, { ...shared, ColorSpace: 'DeviceGray' }));
  return pdf.context.register(pdf.context.flateStream(inks, { ...shared, ColorSpace: 'DeviceCMYK', SMask: mask }));
}

export async function designPdf(design: CardDesign, sides: SideKey[], logo: CardLogo | null): Promise<Blob> {
  const texts = sides.flatMap((key) => design[key].items).filter((item) => item.kind === 'text');
  await loadGlyphs(texts);
  const pdf = await PDFDocument.create();
  pdf.setProducer('COPYBOX');
  const bleed = PROOF_PRINT_SPEC.bleedMm;
  const { widthMm, heightMm } = design;
  const logoWidth = Math.max(0, ...sides.flatMap((key) => design[key].items.map((item) => (item.kind === 'logo' ? item.w : 0))));
  if (logoWidth > 0 && !logo) throw new Error('로고 그림이 없어요.');
  const logoRef = logo && logoWidth > 0 ? await embedLogo(pdf, logo, logoWidth) : null;

  for (const key of sides) {
    const side = design[key];
    const page = pdf.addPage([(widthMm + bleed * 2) * PT, (heightMm + bleed * 2) * PT]);
    page.setTrimBox(bleed * PT, bleed * PT, widthMm * PT, heightMm * PT);
    page.setBleedBox(0, 0, page.getWidth(), page.getHeight());
    const x = (mm: number) => (mm + bleed) * PT;
    const y = (mm: number) => (heightMm + bleed - mm) * PT;
    const paper = colorOf(side.bg, design, side);
    // 흰 바탕은 잉크를 쓰지 않으니 칠하지 않습니다.
    if (paper.toUpperCase() !== '#FFFFFF') page.drawRectangle({ x: 0, y: 0, width: page.getWidth(), height: page.getHeight(), color: inkOf(paper, true) });
    for (const item of side.items) {
      if (item.kind === 'rect') {
        page.drawRectangle({ x: x(item.x), y: y(item.y + item.h), width: item.w * PT, height: item.h * PT, color: inkOf(colorOf(item.color, design, side), Math.min(item.w, item.h) >= WIDE_BLACK_MM) });
      } else if (item.kind === 'shape') {
        const art = artOf(item.shape);
        if (!art) continue;
        page.pushOperators(pushGraphicsState(), concatTransformationMatrix((item.w / art.vw) * PT, 0, 0, (item.h / art.vh) * PT, x(item.x), y(item.y)));
        page.drawSvgPath(art.d, { x: 0, y: 0, color: inkOf(colorOf(item.color, design, side), art.wide && Math.min(item.w, item.h) >= WIDE_BLACK_MM) });
        page.pushOperators(popGraphicsState());
      } else if (item.kind === 'logo') {
        if (logo && logoRef) drawLogo(page, logoRef, logoBox(item, logo), x, y);
      } else {
        const shape = shapeText(item);
        if (!shape) throw new Error('글꼴을 받지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.');
        if (shape.d) page.drawSvgPath(shape.d, { x: x(item.x), y: y(item.y), scale: shapeScale(item) * PT, color: inkOf(colorOf(item.color, design, side)) });
      }
    }
  }
  const bytes = (await pdf.save()) as Uint8Array<ArrayBuffer>;
  const problems = await checkCardPrint(bytes);
  if (problems.length > 0) {
    console.error('명함 인쇄 파일 검사', problems);
    throw new Error('인쇄 파일을 검사하다 문제를 찾아 주문을 멈췄어요. 색이나 로고를 바꿔 다시 눌러 주세요. 계속 안 되면 카카오톡으로 알려 주세요.');
  }
  return new Blob([bytes], { type: 'application/pdf' });
}

function drawLogo(page: PDFPage, ref: PDFRef, box: { l: number; t: number; r: number; b: number }, x: (mm: number) => number, y: (mm: number) => number) {
  const name = page.node.newXObject('Logo', ref);
  page.pushOperators(
    pushGraphicsState(),
    concatTransformationMatrix((box.r - box.l) * PT, 0, 0, (box.b - box.t) * PT, x(box.l), y(box.b)),
    drawObject(name),
    popGraphicsState(),
  );
}
