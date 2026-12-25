/**
 * 사진 명함 — 명함 주문 손님이 카톡 등으로 보내는 그림 (12-25 영민님)
 * 손님 기기 안에서 만듭니다. PC에서만 QR로 휴대폰에 옮기는 동안 서버에 잠시 둡니다. 인쇄용 파일은 건드리지 않습니다.
 */
import { cardSizeOption, type CardSizeOption } from '../config/business-card';
import { artOf } from './card-art';
import { colorOf, logoBox, readDesign, type CardDesign, type CardLogo, type SideKey } from './card-design';
import { toBlob } from './card-image';
import { isDrawable } from './photo-card-rule';
import { loadGlyphs, shapeScale, shapeText } from './card-type';
import { FilePreparingError, store, type Order, type OrderFile } from './storage';

/** 사진에서 명함 긴 쪽 픽셀 — 휴대폰으로 보기에는 충분하고 인쇄용으로는 모자란 크기 (12-25 영민님 800) */
const LONG_PX = 800;
/** 명함 둘레 여백 */
const PAD_PX = 44;
/** 명함 아래 바탕 — '카피박스'를 작게 적습니다. 명함 그림에는 넣지 않습니다 (12-25 영민님) */
const FOOT_PX = 76;
const BRAND_PX = 20;
const BRAND_FONT = `700 ${BRAND_PX}px "Pretendard Variable", sans-serif`;
/** 모서리 반지름 */
const RADIUS_MM = 4;
/** 모서리를 투명하게 두면 카톡에서 검거나 하얗게 바뀔 수 있어 옅은 바탕 위에 올립니다. 흰 명함도 모서리가 보이는 색 */
const BACKDROP = '#DDE3EE';
/** 가로세로 비율이 명함과 이만큼 넘게 다르면 명함 한 장이 아닌 파일로 봅니다 */
const RATIO_SLACK = 0.06;

const RETRY_MS = 10_000;
const RETRY_MAX = 18;

const UNREADABLE = '이 명함 파일로는 사진을 만들지 못했어요. 명함 한 장만 들어 있는 PDF·PNG·JPG 파일이어야 해요.';
const GONE = '명함 파일이 남아 있지 않아 사진을 만들지 못했어요.';

const sidesOf = (order: Order): SideKey[] => (order.cardPrint === 'double4' ? ['front', 'back'] : ['front']);
/** 주문 파일을 읽습니다. 보관함에서 꺼내는 중이면 준비될 때까지 다시 묻습니다. */
async function readFile(file: OrderFile | undefined, signal: AbortSignal, onPreparing: () => void): Promise<Uint8Array<ArrayBuffer>> {
  for (let tries = 0; file; tries += 1) {
    signal.throwIfAborted();
    try {
      const bytes = await store.readOrderFile(file);
      if (bytes) return new Uint8Array(bytes);
      break;
    } catch (error) {
      if (!(error instanceof FilePreparingError) || !error.pcOnline || tries >= RETRY_MAX) throw error;
      onPreparing();
      await new Promise((resolve) => window.setTimeout(resolve, RETRY_MS));
    }
  }
  throw new Error(GONE);
}

function canvasOf(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width);
  canvas.height = Math.round(height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('이 브라우저에서는 사진을 만들 수 없어요.');
  context.imageSmoothingQuality = 'high';
  return [canvas, context];
}

async function loadImage(url: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

/** 직접 꾸민 명함·템플릿 한 면 */
function drawDesign(design: CardDesign, key: SideKey, logo: { image: HTMLImageElement; size: CardLogo } | null): HTMLCanvasElement {
  const scale = LONG_PX / Math.max(design.widthMm, design.heightMm);
  const [canvas, context] = canvasOf(design.widthMm * scale, design.heightMm * scale);
  const side = design[key];
  context.scale(scale, scale);
  context.fillStyle = colorOf(side.bg, design, side);
  context.fillRect(0, 0, design.widthMm, design.heightMm);
  for (const item of side.items) {
    if (item.kind === 'logo') {
      if (!logo) continue;
      const box = logoBox(item, logo.size);
      context.drawImage(logo.image, box.l, box.t, box.r - box.l, box.b - box.t);
      continue;
    }
    context.fillStyle = colorOf(item.color, design, side);
    if (item.kind === 'rect') {
      context.fillRect(item.x, item.y, item.w, item.h);
      continue;
    }
    context.save();
    context.translate(item.x, item.y);
    if (item.kind === 'shape') {
      const art = artOf(item.shape);
      if (art) {
        context.scale(item.w / art.vw, item.h / art.vh);
        context.fill(new Path2D(art.d));
      }
    } else {
      const shape = shapeText(item);
      if (!shape) throw new Error('글꼴을 받지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.');
      context.scale(shapeScale(item), shapeScale(item));
      context.fill(new Path2D(shape.d));
    }
    context.restore();
  }
  return canvas;
}

/** 손님이 올린 완성 파일 한 면 — 재단 여유가 붙어 있으면 잘라 냅니다 */
function trimCard(source: CanvasImageSource, width: number, height: number, size: CardSizeOption): HTMLCanvasElement {
  const portrait = height > width;
  const ratio = Math.max(width, height) / Math.min(width, height);
  const trimmed = size.widthMm / size.heightMm;
  const working = size.workWidthMm / size.workHeightMm;
  const off = (target: number) => Math.abs(ratio / target - 1);
  if (Math.min(off(trimmed), off(working)) > RATIO_SLACK) throw new Error(UNREADABLE);
  const bleed = off(working) < off(trimmed);
  const cutX = bleed ? (width * (1 - (portrait ? size.heightMm / size.workHeightMm : size.widthMm / size.workWidthMm))) / 2 : 0;
  const cutY = bleed ? (height * (1 - (portrait ? size.widthMm / size.workWidthMm : size.heightMm / size.workHeightMm))) / 2 : 0;
  const w = width - cutX * 2;
  const h = height - cutY * 2;
  const scale = LONG_PX / Math.max(w, h);
  const [canvas, context] = canvasOf(w * scale, h * scale);
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, cutX, cutY, w, h, 0, 0, canvas.width, canvas.height);
  return canvas;
}

async function drawFile(file: OrderFile, bytes: Uint8Array<ArrayBuffer>, count: number, size: CardSizeOption): Promise<HTMLCanvasElement[]> {
  if (!/\.pdf$/i.test(file.fileName)) {
    const url = URL.createObjectURL(new Blob([bytes]));
    try {
      const image = await loadImage(url).catch(() => {
        throw new Error(UNREADABLE);
      });
      return [trimCard(image, image.naturalWidth, image.naturalHeight, size)];
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  const { openPdfDocument } = await import('./pdfjs');
  const doc = await openPdfDocument(bytes).catch(() => {
    throw new Error(UNREADABLE);
  });
  try {
    const cards: HTMLCanvasElement[] = [];
    for (let number = 1; number <= Math.min(doc.numPages, count); number += 1) {
      const page = await doc.getPage(number);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: (LONG_PX * 1.1) / Math.max(base.width, base.height) });
      const [canvas, context] = canvasOf(viewport.width, viewport.height);
      await page.render({ canvasContext: context, viewport, background: '#ffffff' }).promise;
      cards.push(trimCard(canvas, canvas.width, canvas.height, size));
    }
    return cards;
  } finally {
    await doc.destroy();
  }
}

/** 가운데(x, y)에 작은 로고와 '카피박스' — 로고 모양은 public/logo/copybox-mark.svg 와 같습니다 */
function drawBrand(context: CanvasRenderingContext2D, x: number, y: number) {
  const mark = BRAND_PX * 1.15;
  const gap = BRAND_PX * 0.3;
  context.save();
  context.font = BRAND_FONT;
  context.textBaseline = 'middle';
  context.fillStyle = '#46536B';
  const left = x - (mark + gap + context.measureText('카피박스').width) / 2;
  context.fillText('카피박스', left + mark + gap, y);
  context.translate(left, y - mark / 2);
  context.scale(mark / 64, mark / 64);
  context.lineWidth = 11;
  context.lineCap = 'round';
  context.strokeStyle = '#1E4FD8';
  context.stroke(new Path2D('M50 12H22a10 10 0 0 0-10 10v20a10 10 0 0 0 10 10h28'));
  context.fillStyle = '#FFD84D';
  context.fill(new Path2D('M36 25h14l6 6v10H36z'));
  context.fillStyle = '#E8B800';
  context.fill(new Path2D('M50 25v6h6z'));
  context.restore();
}

/** 옅은 바탕 위에 모서리를 둥글린 명함을 올립니다 */
function mount(card: HTMLCanvasElement, longMm: number): HTMLCanvasElement {
  const [canvas, context] = canvasOf(card.width + PAD_PX * 2, card.height + PAD_PX + FOOT_PX);
  const outline = new Path2D();
  outline.roundRect(PAD_PX, PAD_PX, card.width, card.height, (RADIUS_MM / longMm) * LONG_PX);
  context.fillStyle = BACKDROP;
  context.fillRect(0, 0, canvas.width, canvas.height);
  drawBrand(context, canvas.width / 2, canvas.height - FOOT_PX / 2 + 6);
  context.save();
  context.shadowColor = 'rgba(14, 26, 54, 0.24)';
  context.shadowBlur = 22;
  context.shadowOffsetY = 7;
  context.fillStyle = '#ffffff';
  context.fill(outline);
  context.restore();
  context.clip(outline);
  context.drawImage(card, PAD_PX, PAD_PX);
  return canvas;
}

async function drawCards(order: Order, signal: AbortSignal, onPreparing: () => void): Promise<HTMLCanvasElement[]> {
  const sides = sidesOf(order);
  const design = readDesign(order.cardInfo?.design);
  if (!design) {
    const body = order.files.find(isDrawable);
    const bytes = await readFile(body, signal, onPreparing);
    return drawFile(body!, bytes, sides.length, cardSizeOption(order.cardSize));
  }
  const items = sides.flatMap((key) => design[key].items);
  await loadGlyphs(items.filter((item) => item.kind === 'text'));
  if (!items.some((item) => item.kind === 'logo')) return sides.map((key) => drawDesign(design, key, null));
  // 두 번째 로고 파일은 그림으로 바꾸기 전 원본이라 첫 번째를 씁니다.
  const file = order.files.filter((row) => row.role === 'logo').sort((a, b) => a.sortOrder - b.sortOrder)[0];
  const bytes = await readFile(file, signal, onPreparing);
  const url = URL.createObjectURL(new Blob([bytes], { type: /\.svg$/i.test(file.fileName) ? 'image/svg+xml' : '' }));
  try {
    const image = await loadImage(url);
    const logo = { image, size: { url, width: image.naturalWidth, height: image.naturalHeight } };
    return sides.map((key) => drawDesign(design, key, logo));
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** 앞면, 양면이면 뒷면까지 PNG 로 */
export async function makePhotoCards(order: Order, signal: AbortSignal, onPreparing: () => void): Promise<File[]> {
  const size = cardSizeOption(order.cardSize);
  const cards = await drawCards(order, signal, onPreparing);
  // 글꼴을 못 받으면 기기 글꼴로 적습니다.
  await document.fonts.load(BRAND_FONT, '카피박스').catch(() => undefined);
  return Promise.all(
    cards.map(async (card, index) => {
      const blob = await toBlob(mount(card, size.widthMm), 'image/png');
      if (!blob) throw new Error('사진을 만들지 못했어요. 다시 눌러 주세요.');
      return new File([blob], cards.length > 1 ? `사진명함_${index === 0 ? '앞' : '뒤'}.png` : '사진명함.png', { type: 'image/png' });
    }),
  );
}
