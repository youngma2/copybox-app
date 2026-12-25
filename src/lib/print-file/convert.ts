/**
 * 인쇄용 파일 만들기 — 손님이 [흑백으로 뽑기]를 고른 쪽만 진짜 흑백으로 바꾼 PDF 한 개.
 *
 * - 본문 파일이 여러 개면 주문서 순서대로 이어 붙입니다.
 * - 고르지 않은 쪽은 글자·글꼴·그림을 다시 쓰지 않고 원본을 그대로 둡니다.
 * - 고른 쪽은 그 쪽을 찍은 흑백 그림 한 장으로 바꿉니다. 글자를 하나씩 고쳐 쓰지 않으므로
 *   글자가 바뀌거나 빠질 일이 없고, 컬러 잉크를 쓸 색 정보도 남지 않습니다.
 *
 * 만든 파일은 verify.ts 로 원본과 비교해 통과한 것만 내줍니다.
 */
import { degrees, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream, PDFStream, type PDFPage } from 'pdf-lib';
import type { PDFiumLibrary } from '@hyzyla/pdfium';

/** 흑백 쪽을 찍는 촘촘함 — 글자 테두리가 원본과 같게 보이는 값 */
export const GRAY_DPI = 600;
/** 사진·스캔이 많아 한 쪽이 이보다 커지면 사진용 촘촘함으로 다시 찍습니다. */
const GRAY_PAGE_MAX_BYTES = 8 * 1024 * 1024;
const GRAY_PHOTO_DPI = 400;
/** 사진 쪽이 아주 많으면 파일이 너무 커지지 않게 한 번 더 낮춥니다. */
const MANY_GRAY_PAGES = 40;
const GRAY_MANY_PHOTO_DPI = 300;
/** 브라우저가 한 번에 다룰 수 있는 크기 */
const GRAY_TOTAL_MAX_BYTES = 400 * 1024 * 1024;

/** 자동으로 만들 수 없는 파일 — 화면에 까닭을 그대로 보여 줍니다. */
export class PrintFileError extends Error {}

export interface PageBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 화면에 보이는 칸 — 자르기 칸(CropBox)과 종이 칸(MediaBox)이 겹치는 곳 */
export function visibleBox(page: PDFPage): PageBox {
  const media = page.getMediaBox();
  const crop = page.getCropBox();
  const x = Math.max(media.x, crop.x);
  const y = Math.max(media.y, crop.y);
  const right = Math.min(media.x + media.width, crop.x + crop.width);
  const top = Math.min(media.y + media.height, crop.y + crop.height);
  if (right <= x || top <= y) return media;
  return { x, y, width: right - x, height: top - y };
}

/** 보이는 모습(돌린 뒤) 그대로의 픽셀 크기 */
export function pixelSize(page: PDFPage, dpi: number): { width: number; height: number } {
  const { width, height } = visibleBox(page);
  const [w, h] = page.getRotation().angle % 180 === 0 ? [width, height] : [height, width];
  return { width: Math.max(1, Math.round((w * dpi) / 72)), height: Math.max(1, Math.round((h * dpi) / 72)) };
}

/** 파일 안에 글꼴이 들어 있지 않으면 여는 프로그램마다 글자 모양이 달라 흑백으로 찍을 수 없습니다. */
export function missingFonts(page: PDFPage): string[] {
  const missing = new Set<string>();
  const seen = new Set<unknown>();
  const dict = (holder: PDFDict, key: string) => {
    const value = holder.lookup(PDFName.of(key));
    return value instanceof PDFDict ? value : null;
  };
  const nameOf = (font: PDFDict) => {
    const base = font.lookup(PDFName.of('BaseFont'));
    return base instanceof PDFName ? base.decodeText().replace(/^[A-Z]{6}\+/, '') : '이름 없는 글꼴';
  };
  const visitFont = (font: PDFDict) => {
    const subtype = font.lookup(PDFName.of('Subtype'));
    if (subtype === PDFName.of('Type3')) {
      const inner = dict(font, 'Resources');
      if (inner) visit(inner);
      return;
    }
    let holder = font;
    if (subtype === PDFName.of('Type0')) {
      const list = font.lookup(PDFName.of('DescendantFonts')) as unknown as { lookup?: (index: number) => unknown };
      const child = list?.lookup?.(0);
      if (child instanceof PDFDict) holder = child;
    }
    const descriptor = dict(holder, 'FontDescriptor');
    const embedded = descriptor && ['FontFile', 'FontFile2', 'FontFile3'].some((key) => descriptor.has(PDFName.of(key)));
    if (!embedded) missing.add(nameOf(font));
  };
  const visit = (resources: PDFDict) => {
    if (seen.has(resources)) return;
    seen.add(resources);
    const fonts = dict(resources, 'Font');
    fonts?.keys().forEach((key) => {
      const font = fonts.lookup(key);
      if (font instanceof PDFDict && !seen.has(font)) {
        seen.add(font);
        visitFont(font);
      }
    });
    for (const group of ['XObject', 'Pattern']) {
      const items = dict(resources, group);
      items?.keys().forEach((key) => {
        const item = items.lookup(key);
        const inner = item instanceof PDFStream ? dict(item.dict, 'Resources') : null;
        if (inner) visit(inner);
      });
    }
  };
  const resources = page.node.Resources();
  if (resources) visit(resources);
  return [...missing];
}

/** 흑백으로 바꿀 수 있는 파일인지 — 안 되면 까닭 (손님이 고르기 전에 먼저 봅니다) */
export async function grayProblem(bytes: Uint8Array, pages: number[]): Promise<string | null> {
  try {
    const document = await openPdf(bytes);
    for (const number of pages) {
      const missing = missingFonts(document.getPage(number - 1));
      if (missing.length > 0) return missingFontText(number, missing);
    }
    return null;
  } catch (error) {
    if (error instanceof PrintFileError) return error.message;
    throw error;
  }
}

const missingFontText = (page: number, fonts: string[]) =>
  `${page}쪽 글꼴(${fonts.join(', ')})이 파일 안에 들어 있지 않아 바꾸면 글자 모양이 달라질 수 있어요.`;

async function pipe(data: Uint8Array, through: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(through);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function openPdf(bytes: Uint8Array): Promise<PDFDocument> {
  try {
    return await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (error) {
    if (error instanceof Error && /encrypt/i.test(error.message)) {
      throw new PrintFileError('암호가 걸린 파일이라 바꿀 수 없어요.');
    }
    throw new PrintFileError('파일을 열지 못했어요.');
  }
}

/** 그 쪽의 내용을 비우고 흑백 그림 한 장을 같은 자리에 놓습니다. 종이 크기·자르기 칸·돌림 값은 그대로 둡니다. */
function replaceWithGrayImage(
  target: PDFDocument,
  page: PDFPage,
  image: { width: number; height: number; deflated: Uint8Array },
) {
  const { context } = target;
  const ref = context.register(
    PDFRawStream.of(
      context.obj({
        Type: 'XObject',
        Subtype: 'Image',
        Width: image.width,
        Height: image.height,
        ColorSpace: 'DeviceGray',
        BitsPerComponent: 8,
        Filter: 'FlateDecode',
      }) as PDFDict,
      image.deflated,
    ),
  );
  const { x, y, width: w, height: h } = visibleBox(page);
  const turn = ((page.getRotation().angle % 360) + 360) % 360;
  // 돌려서 보여 주는 쪽은 그림을 반대로 돌려 놓아야 똑바로 보입니다.
  const matrix =
    turn === 90
      ? [0, h, -w, 0, x + w, y]
      : turn === 180
        ? [-w, 0, 0, -h, x + w, y + h]
        : turn === 270
          ? [0, -h, w, 0, x, y + h]
          : [w, 0, 0, h, x, y];
  const content = context.register(context.stream(`q ${matrix.join(' ')} cm /Gray Do Q`));
  page.node.set(PDFName.of('Contents'), content);
  page.node.set(PDFName.of('Resources'), context.obj({ XObject: { Gray: ref } }));
  // 메모·입력 칸은 그림에 이미 찍혔고, 투명 색공간 값에는 컬러가 남을 수 있어 뺍니다.
  for (const key of ['Annots', 'Group', 'Thumb', 'PieceInfo']) page.node.delete(PDFName.of(key));
  if (page.getRotation().angle !== turn) page.setRotation(degrees(turn));
}

export interface GrayImage {
  width: number;
  height: number;
  data: Uint8Array;
}

/** 흑백으로 바꾼 쪽에 넣은 그림 — 바꾼 쪽이 아니면 null */
export async function grayImage(page: PDFPage): Promise<GrayImage | null> {
  const image = page.node.Resources()?.lookupMaybe(PDFName.of('XObject'), PDFDict)?.lookup(PDFName.of('Gray'));
  if (!(image instanceof PDFRawStream)) return null;
  const number = (key: string) => image.dict.lookup(PDFName.of(key), PDFNumber).asNumber();
  const data = await pipe(image.getContents(), new DecompressionStream('deflate'));
  return { width: number('Width'), height: number('Height'), data };
}

export interface BuildInput {
  /** 본문 파일들 (주문서 순서) */
  files: Uint8Array[];
  /** 흑백으로 바꿀 쪽 — 이어 붙인 뒤의 번호 (1부터) */
  grayPages: number[];
}

export async function buildPrintPdf(
  pdfium: PDFiumLibrary,
  { files, grayPages }: BuildInput,
  onProgress?: (done: number, total: number) => void,
): Promise<Uint8Array> {
  const gray = new Set(grayPages);
  const target = await openPdf(files[0]);
  const sizes = [target.getPageCount()];
  for (const bytes of files.slice(1)) {
    const source = await openPdf(bytes);
    const pages = await target.copyPages(source, source.getPageIndices());
    pages.forEach((page) => target.addPage(page));
    sizes.push(pages.length);
  }
  const total = target.getPageCount();
  if (grayPages.some((number) => number < 1 || number > total)) {
    throw new PrintFileError('주문에 적힌 쪽 번호가 파일과 맞지 않아요.');
  }

  const photoDpi = grayPages.length > MANY_GRAY_PAGES ? GRAY_MANY_PHOTO_DPI : GRAY_PHOTO_DPI;
  let grayBytes = 0;
  let done = 0;
  let start = 0;
  for (let index = 0; index < files.length; index += 1) {
    const chosen = Array.from({ length: sizes[index] }, (_, at) => at).filter((at) => gray.has(start + at + 1));
    if (chosen.length > 0) {
      const document = await pdfium.loadDocument(files[index]);
      try {
        for (const at of chosen) {
          const page = target.getPage(start + at);
          const missing = missingFonts(page);
          if (missing.length > 0) {
            throw new PrintFileError(missingFontText(start + at + 1, missing));
          }
          const source = document.getPage(at);
          const shoot = async (dpi: number) => {
            const picture = await source.render({ ...pixelSize(page, dpi), scale: 1, colorSpace: 'Gray', renderFormFields: true, render: 'bitmap' });
            return { width: picture.width, height: picture.height, deflated: await pipe(picture.data, new CompressionStream('deflate')) };
          };
          let image = await shoot(GRAY_DPI);
          if (image.deflated.length > GRAY_PAGE_MAX_BYTES) image = await shoot(photoDpi);
          source.close();
          grayBytes += image.deflated.length;
          if (grayBytes > GRAY_TOTAL_MAX_BYTES) throw new PrintFileError('사진이 많은 쪽을 너무 많이 바꿔야 해서 파일이 지나치게 커져요.');
          replaceWithGrayImage(target, page, image);
          done += 1;
          onProgress?.(done, grayPages.length);
        }
      } finally {
        document.destroy();
      }
    }
    start += sizes[index];
  }
  return target.save({ useObjectStreams: true, addDefaultPage: false, updateFieldAppearances: false });
}
