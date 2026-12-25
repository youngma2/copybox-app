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

/** 비교하는 칸 — 획 하나 크기. 전체 평균으로 보면 숫자 하나 바뀐 것을 놓칩니다 */
const CELL = 4;
/** 둘레의 밝고 어두운 차이를 보는 칸 */
const TILE = 8;
/** 칸의 평균이 둘레 차이의 이만큼 넘게 달라지면 모양이 바뀐 것. 또렷해지기만 하면 밝아진 곳과 어두워진 곳이 서로 지워져 작게 나옵니다 */
const CHANGED = 0.22;
/** 색은 JPG가 밝기보다 훨씬 거칠게 저장해 더 봐줍니다 */
const RECOLORED = 0.45;
/** 밝기, 빨강, 초록, 파랑 차례로 봅니다 */
const VIEWS: [number, number, number][] = [[0.299, 0.587, 0.114], [1, 0, 0], [0, 1, 0], [0, 0, 1]];
/** JPG 얼룩을 지운 정도의 차이는 봐줍니다 */
const NOISE = 24;

/** 원래 크기로 — 반씩 줄여야 브라우저마다 결과가 같습니다. 회색 위에 얹어 투명한 곳이 채워지거나 흰색이 지워진 것도 압니다 */
function shrunk(source: HTMLCanvasElement | HTMLImageElement, width: number, height: number) {
  let [w, h] = source instanceof HTMLImageElement ? [source.naturalWidth, source.naturalHeight] : [source.width, source.height];
  let from: CanvasImageSource = source;
  for (;;) {
    const last = w / 2 <= width || h / 2 <= height;
    [w, h] = last ? [width, height] : [w / 2, h / 2];
    const { canvas, context } = newCanvas(w, h);
    context.fillStyle = '#808080';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(from, 0, 0, canvas.width, canvas.height);
    if (last) return context.getImageData(0, 0, canvas.width, canvas.height).data;
    from = canvas;
  }
}

/**
 * 확대 AI가 글자·숫자나 모양을 바꿔 그렸으면 false. 원래 크기로 줄여 획 하나 크기의 칸마다 비교합니다.
 * 글자 높이가 14px쯤보다 작으면 원래 그림도 흐려 놓칠 수 있으므로, 화면에서 글자를 확인해 달라고 함께 알립니다.
 */
export function sameShape(before: HTMLCanvasElement, after: HTMLImageElement | HTMLCanvasElement): boolean {
  const { width, height } = before;
  const ratio = (after instanceof HTMLImageElement ? after.naturalWidth / after.naturalHeight : after.width / after.height) / (width / height);
  if (Math.abs(ratio - 1) > 0.03) return false;
  const [a, b] = [shrunk(before, width, height), shrunk(after, width, height)];
  const [columns, rows] = [Math.ceil(width / TILE), Math.ceil(height / TILE)];
  const line = width + 1;
  for (const [red, green, blue] of VIEWS) {
    const share = red < 1 && green < 1 && blue < 1 ? CHANGED : RECOLORED;
    const low = new Uint8Array(columns * rows).fill(255);
    const high = new Uint8Array(columns * rows);
    // 왼쪽 위부터 더한 표 — 칸의 합을 네 값으로 바로 구합니다
    const table = new Float64Array(line * (height + 1));
    for (let y = 0; y < height; y += 1) {
      let sum = 0;
      for (let x = 0; x < width; x += 1) {
        const at = (y * width + x) * 4;
        const tile = Math.floor(y / TILE) * columns + Math.floor(x / TILE);
        const value = a[at] * red + a[at + 1] * green + a[at + 2] * blue;
        low[tile] = Math.min(low[tile], value);
        high[tile] = Math.max(high[tile], value);
        sum += value - (b[at] * red + b[at + 1] * green + b[at + 2] * blue);
        table[(y + 1) * line + x + 1] = table[y * line + x + 1] + sum;
      }
    }
    const limits = low.map((_, tile) => {
      const [column, row] = [tile % columns, Math.floor(tile / columns)];
      let [min, max] = [255, 0];
      for (let r = Math.max(0, row - 1); r <= Math.min(rows - 1, row + 1); r += 1) {
        for (let c = Math.max(0, column - 1); c <= Math.min(columns - 1, column + 1); c += 1) {
          min = Math.min(min, low[r * columns + c]);
          max = Math.max(max, high[r * columns + c]);
        }
      }
      return Math.max(NOISE, (max - min) * share);
    });
    for (let y = 0; y + CELL <= height; y += 1) {
      for (let x = 0; x + CELL <= width; x += 1) {
        const sum = table[(y + CELL) * line + x + CELL] - table[y * line + x + CELL] - table[(y + CELL) * line + x] + table[y * line + x];
        const tile = Math.floor((y + CELL / 2) / TILE) * columns + Math.floor((x + CELL / 2) / TILE);
        if (Math.abs(sum) / (CELL * CELL) > limits[tile]) return false;
      }
    }
  }
  return true;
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
