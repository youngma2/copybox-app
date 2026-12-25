/**
 * 추천 뒷면 그리기 — 앞면에 쓰는 로고(없으면 상호 글자)로 뒷면 전체를 채웁니다.
 * 손님 기기 안에서만 그리고, 주문할 때 작업 크기(재단 + 사방 1mm) 600dpi 그림으로 같이 올립니다.
 */
import type { CardSizeOption } from '../config/business-card';
import type { CardBackId } from '../config/card-back';
import { LOGO_COLORS } from '../config/logo-maker';
import { AI_PROOF } from '../config/ai-proof';
import { CARD_IMAGE_MAX_BYTES } from './card-image';
import { inkBox } from './ink-box';

type Rgb = [number, number, number];

export interface BackLogo {
  /** 여백을 뺀 로고 */
  image: HTMLCanvasElement;
  /** 로고가 놓일 바탕색 */
  paper: string;
  /** 로고에서 가장 많이 쓴 색 */
  main: string;
  /** 바탕이 투명한 한 가지 색 로고 — 흰색으로 바꿔 색 바탕에 바로 얹을 수 있음 */
  stencil: boolean;
  /** 바탕이 투명함 */
  clear: boolean;
  /** 로고 파일이 아니라 상호 글자로 그림 */
  letters: boolean;
}

const LOGO_EDGE = 1600;
const DARK = '#1f2937';
/** 흰 로고를 얹을 색 바탕 */
const NAVY = '#1e3a5f';

const css = ([r, g, b]: Rgb) => `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
const far = (a: Rgb, b: Rgb) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));
const light = ([r, g, b]: Rgb) => (0.299 * r + 0.587 * g + 0.114 * b) / 255;

function newCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('이 브라우저에서는 뒷면을 만들 수 없어요.');
  return { canvas, context };
}

/** 그림을 읽어 여백을 빼고 색을 살핍니다 */
function study(source: CanvasImageSource, width: number, height: number, letters: boolean): BackLogo | null {
  const scale = Math.min(1, LOGO_EDGE / Math.max(width, height));
  const { canvas, context } = newCanvas(width * scale, height * scale);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  const pixel = (index: number): Rgb => [data[index * 4], data[index * 4 + 1], data[index * 4 + 2]];

  const corners = [0, canvas.width - 1, canvas.width * (canvas.height - 1), canvas.width * canvas.height - 1];
  const clear = corners.some((index) => data[index * 4 + 3] < 250);
  const corner = pixel(0);
  const even = !clear && corners.every((index) => far(pixel(index), corner) < 24);

  // 가장 많이 쓴 색 — 바탕색은 빼고 셉니다
  const colors = new Map<number, { count: number; sum: Rgb }>();
  const step = Math.max(1, Math.floor((canvas.width * canvas.height) / 60_000));
  let total = 0;
  for (let index = 0; index < canvas.width * canvas.height; index += step) {
    if (data[index * 4 + 3] < 200) continue;
    const color = pixel(index);
    if (even && far(color, corner) < 40) continue;
    total += 1;
    const key = ((color[0] >> 5) << 6) | ((color[1] >> 5) << 3) | (color[2] >> 5);
    const row = colors.get(key) ?? { count: 0, sum: [0, 0, 0] as Rgb };
    row.count += 1;
    color.forEach((value, at) => (row.sum[at] += value));
    colors.set(key, row);
  }
  const top = [...colors.values()].sort((a, b) => b.count - a.count)[0];
  const ink = inkBox(context, even ? corner : undefined);
  if (!top || !ink) return null;
  const main = top.sum.map((value) => value / top.count) as Rgb;
  let same = 0;
  for (let index = 0; index < canvas.width * canvas.height; index += step) if (data[index * 4 + 3] >= 200 && far(pixel(index), main) < 48) same += 1;

  const cut = newCanvas(ink.width, ink.height);
  cut.context.drawImage(canvas, -ink.x, -ink.y);
  const white = light(main) > 0.86;
  return {
    image: cut.canvas,
    clear,
    letters,
    stencil: clear && same / total > 0.92,
    main: white ? NAVY : css(main),
    // 흰 로고는 흰 종이에서 안 보이므로 어두운 바탕에
    paper: clear ? (white ? DARK : '#ffffff') : even ? css(corner) : '#ffffff',
  };
}

/** 로고 파일이 있으면 로고로, 없으면 상호 글자로. 둘 다 없으면 null */
export async function loadBackLogo(file: File | null, company: string, industry: string): Promise<BackLogo | null> {
  if (file) {
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      return study(image, image.naturalWidth, image.naturalHeight, false);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  const { cleanLogoName, findTrade, makeLogos, renderLogo } = await import('./logo-maker');
  const name = cleanLogoName(company);
  const [word] = name ? await makeLogos(name, findTrade(industry, name)) : [];
  if (!word) return null;
  const canvas = renderLogo(word, LOGO_COLORS[0], LOGO_EDGE);
  return study(canvas, canvas.width, canvas.height, true);
}

function tinted(image: HTMLCanvasElement, color: string): HTMLCanvasElement {
  const { canvas, context } = newCanvas(image.width, image.height);
  context.drawImage(image, 0, 0);
  context.globalCompositeOperation = 'source-in';
  context.fillStyle = color;
  context.fillRect(0, 0, canvas.width, canvas.height);
  return canvas;
}

export interface BackShape {
  size: CardSizeOption;
  /** 세로 명함 */
  portrait: boolean;
}

/** 뒷면 한 장. bleed 를 켜면 재단 여유까지(인쇄용), 끄면 자른 뒤 모습(미리보기) */
export function drawCardBack(id: CardBackId, logo: BackLogo, { size, portrait }: BackShape, longPx: number, bleed: boolean): HTMLCanvasElement {
  const edge = bleed ? size.bleedMm : 0;
  const [cutW, cutH] = portrait ? [size.heightMm, size.widthMm] : [size.widthMm, size.heightMm];
  const [width, height] = [cutW + edge * 2, cutH + edge * 2];
  const scale = longPx / Math.max(width, height);
  const { canvas, context } = newCanvas(width * scale, height * scale);
  // 여기서부터 mm. (0, 0)은 자른 명함의 한가운데
  context.setTransform(scale, 0, 0, scale, canvas.width / 2, canvas.height / 2);
  context.imageSmoothingQuality = 'high';

  const fill = (color: string) => {
    context.fillStyle = color;
    context.fillRect(-width, -height, width * 2, height * 2);
  };
  const fit = (maxW: number, maxH: number) => {
    // 픽셀이 적은 로고는 300dpi가 되는 크기까지만 키웁니다 (흐림 안내 기준 30mm보다 작게 줄이지는 않음)
    const long = Math.max(logo.image.width, logo.image.height);
    const sharp = Math.max(AI_PROOF.logoPrintMm, (long / AI_PROOF.logoPrintDpi) * 25.4);
    const ratio = Math.min(maxW / logo.image.width, maxH / logo.image.height, sharp / long);
    return [logo.image.width * ratio, logo.image.height * ratio];
  };
  const place = (image: HTMLCanvasElement, w: number, h: number, x = 0, y = 0) => context.drawImage(image, x - w / 2, y - h / 2, w, h);

  if (id === 'center') {
    fill(logo.paper);
    const [w, h] = fit(cutW * 0.56, cutH * 0.5);
    place(logo.image, w, h);
  } else if (id === 'solid') {
    fill(logo.main);
    if (logo.stencil) {
      const rgb = (logo.main.match(/\d+/g) ?? []).map(Number) as Rgb;
      const [w, h] = fit(cutW * 0.56, cutH * 0.5);
      place(tinted(logo.image, logo.main !== NAVY && light(rgb) > 0.62 ? DARK : '#ffffff'), w, h);
    } else {
      const [w, h] = fit(cutW * 0.5, cutH * 0.42);
      const pad = Math.min(cutW, cutH) * 0.11;
      context.fillStyle = logo.paper === logo.main ? '#ffffff' : logo.paper;
      context.beginPath();
      const box = [-w / 2 - pad, -h / 2 - pad, w + pad * 2, h + pad * 2] as const;
      if (context.roundRect) context.roundRect(...box, 2.5);
      else context.rect(...box);
      context.fill();
      place(logo.image, w, h);
    }
  } else {
    fill(logo.paper);
    if (logo.clear && logo.paper === '#ffffff') {
      context.globalAlpha = 0.07;
      fill(logo.main);
    }
    const area = 90; // 무늬 하나의 넓이(mm²)
    const ratio = logo.image.width / logo.image.height;
    const w = Math.min(20, Math.sqrt(area * ratio));
    const h = w / ratio;
    const [cellW, cellH] = [w + 6, h + 5];
    context.save();
    context.rotate(-Math.PI / 10);
    context.globalAlpha = 0.22;
    const reach = Math.hypot(width, height) / 2;
    for (let row = -Math.ceil(reach / cellH); row <= reach / cellH; row += 1) {
      for (let column = -Math.ceil(reach / cellW) - 1; column <= reach / cellW + 1; column += 1) {
        place(logo.image, w, h, (column + (row % 2 ? 0.5 : 0)) * cellW, row * cellH);
      }
    }
    context.restore();
  }
  return canvas;
}

/** 주문에 같이 올리는 뒷면 — 작업 크기 600dpi */
export async function cardBackFile(id: CardBackId, logo: BackLogo, shape: BackShape): Promise<File> {
  const longPx = Math.round((Math.max(shape.size.workWidthMm, shape.size.workHeightMm) / 25.4) * 600);
  const canvas = drawCardBack(id, logo, shape, longPx, true);
  for (const [type, extension] of [['image/png', 'png'], ['image/jpeg', 'jpg']]) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.95));
    if (blob && blob.size <= CARD_IMAGE_MAX_BYTES) return new File([blob], `추천뒷면.${extension}`, { type });
  }
  throw new Error('뒷면 그림을 만들지 못했어요. 다른 뒷면을 고르거나 단면으로 바꿔 주세요.');
}
