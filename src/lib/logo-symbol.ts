/**
 * 미리 뽑아 둔 로고 그림(글씨 없는 PNG)에 색 칠하기. 그림은 진한·중간·연한 세 단계로 나뉘어 있어(scripts/import-logos.py) 어떤 색으로든 바꿉니다.
 */
import type { LogoColor } from '../config/logo-maker';
import type { Face } from './logo-draw';
import { pictureLogo, type Logo } from './logo-maker';

type Rgb = [number, number, number];

export type Colors = [string, string, string];

export interface LogoSymbol {
  id: string;
  /** 아직 칠하지 않은 그림 — 밝기가 색 단계 */
  image: HTMLCanvasElement;
  /** 처음 보여 줄 색 */
  colors: Colors;
}

function newCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('이 브라우저에서는 로고를 만들 수 없어요.');
  return { canvas, context };
}

export async function loadSymbol(id: string, url: string, colors: Colors): Promise<LogoSymbol> {
  const response = await fetch(url);
  if (!response.ok) throw new Error('그림을 받지 못했어요.');
  const local = URL.createObjectURL(await response.blob());
  try {
    const image = new Image();
    image.src = local;
    await image.decode();
    const { canvas, context } = newCanvas(image.naturalWidth, image.naturalHeight);
    context.drawImage(image, 0, 0);
    return { id, image: canvas, colors };
  } finally {
    URL.revokeObjectURL(local);
  }
}

const rgb = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as Rgb;

/** [고른 색] 두 가지로 세 단계 만들기 */
function tintColors({ main, accent }: LogoColor): Colors {
  const lighter = (color: string, share: number) => `#${rgb(color).map((value) => Math.round(value + (255 - value) * share).toString(16).padStart(2, '0')).join('')}`;
  return main === accent ? [main, lighter(main, 0.35), lighter(main, 0.76)] : [main, accent, lighter(accent, 0.55)];
}

/** 글꼴·배치만 바꿀 때 다시 칠하지 않게 마지막 것 하나 */
const last = new WeakMap<HTMLCanvasElement, { key: string; canvas: HTMLCanvasElement }>();

function painted(image: HTMLCanvasElement, colors: Colors): HTMLCanvasElement {
  const key = colors.join();
  const before = last.get(image);
  if (before?.key === key) return before.canvas;
  const { canvas, context } = newCanvas(image.width, image.height);
  context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = pixels;
  const table = colors.map(rgb);
  for (let at = 0; at < data.length; at += 4) {
    // 0 진한 색 · 96 중간 · 192 연한 색 · 255 흰색([흰 그림]만)
    if (!data[at + 3] || data[at] > 224) continue;
    [data[at], data[at + 1], data[at + 2]] = table[data[at] < 48 ? 0 : data[at] < 144 ? 1 : 2];
  }
  context.putImageData(pixels, 0, 0);
  last.set(image, { key, canvas });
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
  const colors = tint ? tintColors(tint) : symbol.colors;
  const image = painted(symbol.image, colors);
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
    color: tint ?? { id: 'own', label: '그림 색', main: colors[0], accent: colors[1] },
    /** 로고 전체를 그림과 같은 촘촘함으로 봤을 때의 긴 쪽 픽셀 — 인쇄 크기 확인용 */
    edge: Math.max(logo.drawing.w, logo.drawing.h) / scale,
  };
}
