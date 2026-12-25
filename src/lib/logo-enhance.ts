/**
 * 작은 로고 보정 — 매장 PC(3060)의 확대 AI에 맡기고, 결과를 원래 로고와 나란히 보여 줘 손님이 고릅니다(영민님 2026-12-25).
 * 손님이 고르기 전에는 원래 로고를 바꾸지 않습니다. 형식은 docs/ai-proof-pc-api.md '로고 보정'.
 */
import { inkBox } from './ink-box';

/** 여백은 이만큼만 남기고 잘라 보냅니다 */
const PAD = 8;

export interface LogoPreview {
  /** 로고 전체 */
  whole: string;
  /** 글자나 그림이 가장 촘촘한 곳을 크게 */
  detail: string;
}

export interface Enhanced {
  file: File;
  previews: Record<'before' | 'after', LogoPreview>;
  /** 데모의 견본 — AI가 보정한 것이 아님 */
  sample: boolean;
}

function newCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('이 브라우저에서는 그림을 다룰 수 없어요.');
  context.imageSmoothingQuality = 'high';
  return { canvas, context };
}

async function open(source: Blob | string): Promise<HTMLImageElement> {
  const url = typeof source === 'string' ? source : URL.createObjectURL(source);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    if (typeof source !== 'string') URL.revokeObjectURL(url);
  }
}

/** 여백을 자른 로고 — 매장 PC에 보내는 것. pixels 를 주면 억지로 늘려 둔 그림을 긴 쪽이 그만큼이 되게 되돌립니다 */
export async function cropLogo(file: File, pixels?: number): Promise<HTMLCanvasElement> {
  const image = await open(file);
  const { canvas, context } = newCanvas(image.naturalWidth, image.naturalHeight);
  context.drawImage(image, 0, 0);
  const ink = inkBox(context);
  if (!ink) throw new Error('빈 그림이에요.');
  const [left, top] = [Math.max(0, ink.x - PAD), Math.max(0, ink.y - PAD)];
  const right = Math.min(canvas.width, ink.x + ink.width + PAD);
  const bottom = Math.min(canvas.height, ink.y + ink.height + PAD);
  const [width, height] = [right - left, bottom - top];
  const scale = pixels ? Math.min(1, pixels / Math.max(width, height)) : 1;
  const cut = newCanvas(width * scale, height * scale);
  cut.context.drawImage(canvas, left, top, width, height, 0, 0, cut.canvas.width, cut.canvas.height);
  return cut.canvas;
}

/**
 * 원래 크기로 줄여 비교 — 확대 AI가 글자나 모양을 바꿔 그렸으면 쓰지 않습니다.
 * 회색 위에 얹어 비교하므로 투명한 곳이 채워지거나 흰색이 지워진 것도 알 수 있습니다.
 */
export function sameShape(before: HTMLCanvasElement, after: HTMLImageElement): boolean {
  const ratio = after.naturalWidth / after.naturalHeight / (before.width / before.height);
  if (Math.abs(ratio - 1) > 0.03) return false;
  const read = (source: CanvasImageSource) => {
    const { context } = newCanvas(before.width, before.height);
    context.fillStyle = '#808080';
    context.fillRect(0, 0, before.width, before.height);
    context.drawImage(source, 0, 0, before.width, before.height);
    return context.getImageData(0, 0, before.width, before.height).data;
  };
  const [a, b] = [read(before), read(after)];
  let [sum, far] = [0, 0];
  for (let at = 0; at < a.length; at += 4) {
    const gap = Math.max(Math.abs(a[at] - b[at]), Math.abs(a[at + 1] - b[at + 1]), Math.abs(a[at + 2] - b[at + 2]));
    sum += gap;
    if (gap > 90) far += 1;
  }
  const pixels = a.length / 4;
  return sum / pixels < 16 && far / pixels < 0.03;
}

/** 색이 가장 자주 바뀌는 자리 (가로 40%) */
function busiest(canvas: HTMLCanvasElement) {
  const { width, height } = canvas;
  const { data } = canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, width, height);
  const w = Math.max(1, Math.round(width * 0.4));
  const h = Math.max(1, Math.min(height, Math.round(w * 0.75)));
  let best = { x: 0, y: 0, score: -1 };
  for (let row = 0; row <= 4; row += 1) {
    for (let column = 0; column <= 4; column += 1) {
      const [x, y] = [Math.round(((width - w) * column) / 4), Math.round(((height - h) * row) / 4)];
      let score = 0;
      for (let py = y; py < y + h; py += 1) {
        for (let px = x + 1; px < x + w; px += 1) {
          const at = (py * width + px) * 4;
          score += Math.abs(data[at + 1] - data[at - 3]) + Math.abs(data[at + 3] - data[at - 1]);
        }
      }
      if (score > best.score) best = { x, y, score };
    }
  }
  return { x: best.x / width, y: best.y / height, w: w / width, h: h / height };
}

/** 두 그림을 같은 크기로 — 원래 로고도 인쇄할 때처럼 늘려서 보여 줍니다 */
function preview(source: CanvasImageSource, width: number, height: number, spot: ReturnType<typeof busiest>): LogoPreview {
  const scale = 600 / Math.max(width, height);
  const whole = newCanvas(width * scale, height * scale);
  whole.context.drawImage(source, 0, 0, whole.canvas.width, whole.canvas.height);
  const [w, h] = [spot.w * width, spot.h * height];
  const zoom = 600 / Math.max(w, h);
  const detail = newCanvas(w * zoom, h * zoom);
  detail.context.drawImage(source, spot.x * width, spot.y * height, w, h, 0, 0, detail.canvas.width, detail.canvas.height);
  return { whole: whole.canvas.toDataURL('image/png'), detail: detail.canvas.toDataURL('image/png') };
}

/** 매장 PC가 보낸 그림을 확인하고 비교 그림을 만듭니다. 모양이 달라졌으면 null */
export async function readEnhanced(before: HTMLCanvasElement, url: string, name: string, sample: boolean): Promise<Enhanced | null> {
  const blob = await (await fetch(url)).blob();
  const image = await open(blob);
  // 커지지 않았으면 보정이 아닙니다
  if (image.naturalWidth <= before.width || !sameShape(before, image)) return null;
  const spot = busiest(before);
  return {
    file: new File([blob], `${name.replace(/\.[^.]*$/, '') || 'logo'}_보정.png`, { type: 'image/png' }),
    previews: {
      before: preview(before, before.width, before.height, spot),
      after: preview(image, image.naturalWidth, image.naturalHeight, spot),
    },
    sample,
  };
}
