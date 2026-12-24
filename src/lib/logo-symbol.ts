/**
 * AI가 그린 그림(글씨 없는 PNG) 다듬기 — 흰 바탕 빼기, 여백 자르기, 색 바꾸기.
 * 글꼴·색·배치를 바꿔도 받은 그림을 다시 쓰고, 매장 PC에 새로 부탁하지 않습니다.
 */
import type { LogoColor } from '../config/logo-maker';
import { inkBox } from './ink-box';
import type { Face } from './logo-draw';
import { pictureLogo, type Logo } from './logo-maker';

type Rgb = [number, number, number];

export interface LogoSymbol {
  id: string;
  /** 바탕과 여백을 뺀 그림 */
  image: HTMLCanvasElement;
  /** 그림에서 가장 많이 쓴 진한 색 — 상호 글씨에 씁니다 */
  main: string;
}

/** 이보다 크면 줄여서 다룹니다 (휴대폰 메모리) */
const MAX_EDGE = 1600;
/** 바깥에서 이어진 이만큼 밝은 곳은 바탕 */
const BACKGROUND = 236;

function newCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('이 브라우저에서는 로고를 만들 수 없어요.');
  return { canvas, context };
}

/** 가장자리에서 이어진 흰 바탕만 투명하게 — 그림 속 흰 부분은 남깁니다 */
function clearBackground({ data, width, height }: ImageData) {
  const paper = (index: number) => Math.min(data[index * 4], data[index * 4 + 1], data[index * 4 + 2]) >= BACKGROUND;
  const outside = new Uint8Array(width * height);
  const stack: number[] = [];
  const visit = (index: number) => {
    if (outside[index] || !paper(index)) return;
    outside[index] = 1;
    stack.push(index);
  };
  for (let x = 0; x < width; x += 1) [x, (height - 1) * width + x].forEach(visit);
  for (let y = 0; y < height; y += 1) [y * width, y * width + width - 1].forEach(visit);
  const around = (index: number) => {
    const x = index % width;
    return [x > 0 ? index - 1 : -1, x < width - 1 ? index + 1 : -1, index - width, index + width].filter((at) => at >= 0 && at < width * height);
  };
  while (stack.length) around(stack.pop()!).forEach(visit);
  for (let index = 0; index < outside.length; index += 1) {
    if (outside[index]) data[index * 4 + 3] = 0;
    else if (around(index).some((at) => outside[at])) {
      // 흰색이 섞인 테두리 한 칸은 흰색을 덜어 내 색 바탕에 얹어도 흰 줄이 안 생기게
      const alpha = Math.max(0.35, 1 - Math.min(data[index * 4], data[index * 4 + 1], data[index * 4 + 2]) / 255);
      for (let at = index * 4; at < index * 4 + 3; at += 1) data[at] = Math.max(0, (data[at] - 255 * (1 - alpha)) / alpha);
      data[index * 4 + 3] = Math.round(alpha * 255);
    }
  }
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

export async function loadSymbol(id: string, url: string): Promise<LogoSymbol> {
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
    clearBackground(pixels);
    context.putImageData(pixels, 0, 0);
    const ink = inkBox(context);
    if (!ink) throw new Error('빈 그림이에요.');
    const cut = newCanvas(ink.width, ink.height);
    cut.context.drawImage(canvas, -ink.x, -ink.y);
    return { id, image: cut.canvas, main: mainColor(pixels) };
  } finally {
    URL.revokeObjectURL(local);
  }
}

const rgb = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as Rgb;

/** 어두운 곳은 main, 중간은 accent, 밝은 곳은 흰색으로 */
function recolored(image: HTMLCanvasElement, color: LogoColor): HTMLCanvasElement {
  const { canvas, context } = newCanvas(image.width, image.height);
  context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = pixels;
  const [main, accent, white] = [rgb(color.main), rgb(color.accent), [255, 255, 255] as Rgb];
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
  const image = tint ? recolored(symbol.image, tint) : symbol.image;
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
