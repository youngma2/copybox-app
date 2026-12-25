/**
 * AI가 그린 그림(글씨 없는 PNG) 다듬기 — 흰 바탕 빼기, 여백 자르기, 색 바꾸기.
 * 글꼴·색·배치를 바꿔도 받은 그림을 다시 쓰고, 매장 PC에 새로 부탁하지 않습니다.
 */
import type { LogoColor } from '../config/logo-maker';
import { inkBox } from './ink-box';
import type { Face } from './logo-draw';
import { eraseWhite, splitWhite } from './logo-white';
import { pictureLogo, type Logo } from './logo-maker';

type Rgb = [number, number, number];

export interface LogoSymbol {
  id: string;
  /** 바탕과 여백을 뺀 그림 */
  image: HTMLCanvasElement;
  /** 흰색도 그림의 일부 — 색 판 위에 흰색으로 그린 [흰 그림] */
  white: boolean;
  /** 그림에서 가장 많이 쓴 진한 색 — 상호 글씨에 씁니다 */
  main: string;
}

/** 이보다 크면 줄여서 다룹니다 (휴대폰 메모리) */
const MAX_EDGE = 1600;

function newCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('이 브라우저에서는 로고를 만들 수 없어요.');
  return { canvas, context };
}

function mainColor({ data }: ImageData): string {
  const colors = new Map<number, { score: number; count: number; sum: Rgb }>();
  for (let at = 0; at < data.length; at += 16) {
    if (data[at + 3] < 200) continue;
    const color: Rgb = [data[at], data[at + 1], data[at + 2]];
    const light = (0.299 * color[0] + 0.587 * color[1] + 0.114 * color[2]) / 255;
    if (light > 0.62) continue; // 글씨로 쓰기에 흐린 색
    const key = ((color[0] >> 5) << 6) | ((color[1] >> 5) << 3) | (color[2] >> 5);
    const row = colors.get(key) ?? { score: 0, count: 0, sum: [0, 0, 0] };
    row.score += 1.2 - light;
    row.count += 1;
    color.forEach((value, channel) => (row.sum[channel] += value));
    colors.set(key, row);
  }
  const top = [...colors.values()].sort((a, b) => b.score - a.score)[0];
  return top ? `#${top.sum.map((value) => Math.round(value / top.count).toString(16).padStart(2, '0')).join('')}` : '#141414';
}

/** white: 흰색도 디자인이면 true. 아니면 안쪽에 갇힌 흰색(고리 속, 빈틈)까지 비워 색 있는 명함에서도 종이색이 보이게 합니다 */
export async function loadSymbol(id: string, url: string, white: boolean): Promise<LogoSymbol> {
  const blob = await (await fetch(url)).blob();
  const local = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = local;
    await image.decode();
    const scale = Math.min(1, MAX_EDGE / Math.max(image.naturalWidth, image.naturalHeight));
    const { canvas, context } = newCanvas(image.naturalWidth * scale, image.naturalHeight * scale);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    const { outside, inside } = splitWhite(pixels);
    eraseWhite(pixels, outside, ...(white ? [] : [inside]));
    context.putImageData(pixels, 0, 0);
    const ink = inkBox(context);
    if (!ink) throw new Error('빈 그림이에요.');
    const cut = newCanvas(ink.width, ink.height);
    cut.context.drawImage(canvas, -ink.x, -ink.y);
    return { id, image: cut.canvas, white, main: mainColor(pixels) };
  } finally {
    URL.revokeObjectURL(local);
  }
}

const rgb = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as Rgb;

/** 어두운 곳은 main, 중간은 accent, 밝은 곳은 흰색으로. 흰색을 안 쓰는 그림이면 밝은 곳은 연한 accent */
function recolored(image: HTMLCanvasElement, color: LogoColor, keepWhite: boolean): HTMLCanvasElement {
  const { canvas, context } = newCanvas(image.width, image.height);
  context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = pixels;
  const [main, accent] = [rgb(color.main), rgb(color.accent)];
  const white = (keepWhite ? [255, 255, 255] : accent.map((value) => value + (255 - value) * 0.5)) as Rgb;
  const one = color.main === color.accent;
  const light = (at: number) => 0.299 * data[at] + 0.587 * data[at + 1] + 0.114 * data[at + 2];
  // 가장 어두운·밝은 점 몇 개에 끌려가지 않게 앞뒤 5%는 뺍니다
  const counts = new Array<number>(256).fill(0);
  let total = 0;
  for (let at = 0; at < data.length; at += 4) {
    if (data[at + 3] < 200) continue;
    counts[Math.round(light(at))] += 1;
    total += 1;
  }
  const level = (share: number) => {
    let sum = 0;
    return Math.max(0, counts.findIndex((count) => (sum += count) >= total * share));
  };
  const [low, high] = [level(0.05), level(0.95)];
  // 한 가지 색 그림은 모두 main 으로
  const span = Math.max(high - low, 90);
  const table = Array.from({ length: 256 }, (_, step) => {
    const t = step / 255;
    const [from, to, mix] = one ? [main, white, t] : t < 0.55 ? [main, accent, t / 0.55] : [accent, white, (t - 0.55) / 0.45];
    return from.map((value, channel) => value + (to[channel] - value) * mix);
  });
  for (let at = 0; at < data.length; at += 4) {
    if (!data[at + 3]) continue;
    const next = table[Math.min(255, Math.max(0, Math.round(((light(at) - low) / span) * 255)))];
    [data[at], data[at + 1], data[at + 2]] = next;
  }
  context.putImageData(pixels, 0, 0);
  return canvas;
}

export interface SymbolStyle {
  face: Face;
  layout: 'above' | 'beside';
  /** 그림까지 이 색으로. null 이면 그림 색 그대로 */
  tint: LogoColor | null;
}

const HEIGHT = { above: 240, beside: 200 };

export function symbolLogo(symbol: LogoSymbol, name: string, { face, layout, tint }: SymbolStyle): { logo: Logo; color: LogoColor; edge: number } {
  const image = tint ? recolored(symbol.image, tint, symbol.white) : symbol.image;
  const scale = Math.min(HEIGHT[layout] / image.height, (HEIGHT[layout] * 1.5) / image.width);
  const mark = {
    w: image.width * scale,
    h: image.height * scale,
    draw(ctx: CanvasRenderingContext2D) {
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(image, 0, 0, image.width * scale, image.height * scale);
    },
  };
  const logo = pictureLogo(symbol.id, mark, name, face, layout);
  return {
    logo,
    color: tint ?? { id: 'own', label: '그림 색', main: symbol.main, accent: symbol.main },
    /** 로고 전체를 그림과 같은 촘촘함으로 봤을 때의 긴 쪽 픽셀 — 인쇄 크기 확인용 */
    edge: Math.max(logo.drawing.w, logo.drawing.h) / scale,
  };
}
