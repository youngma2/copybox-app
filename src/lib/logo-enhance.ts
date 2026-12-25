/**
 * 작은 로고 보정 — 매장 PC(3060)의 확대 AI에 맡기고, 결과를 원래 로고와 나란히 보여 줘 손님이 고릅니다(영민님 2026-12-25).
 * 손님이 고르기 전에는 원래 로고를 바꾸지 않습니다. 형식은 docs/ai-proof-pc-api.md '로고 보정'.
 */
import { inkBox } from './ink-box';
import { drawLetters, startLetters, withoutTyped, type Letters } from './logo-letters';
import { newCanvas, sameShape } from './logo-pixels';
import type { LogoEnhanceJob } from './storage/types';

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
  /** 글줄을 찾았을 때만. 안 보이는 글은 글꼴로 다시 넣고, 손님이 눌러 고칠 수 있습니다 */
  letters?: Letters;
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
function preview(source: CanvasImageSource, width: number, height: number, spot: Spot): LogoPreview {
  const scale = 600 / Math.max(width, height);
  const whole = newCanvas(width * scale, height * scale);
  whole.context.drawImage(source, 0, 0, whole.canvas.width, whole.canvas.height);
  const [w, h] = [spot.w * width, spot.h * height];
  const zoom = 600 / Math.max(w, h);
  const detail = newCanvas(w * zoom, h * zoom);
  detail.context.drawImage(source, spot.x * width, spot.y * height, w, h, 0, 0, detail.canvas.width, detail.canvas.height);
  return { whole: whole.canvas.toDataURL('image/png'), detail: detail.canvas.toDataURL('image/png') };
}

type Spot = ReturnType<typeof busiest>;

/** 크게 보여 줄 곳 — 다시 넣었거나 못 읽은 글이 있으면 그 글, 없으면 가장 촘촘한 곳 */
function spotOf(before: HTMLCanvasElement, letters?: Letters): Spot {
  const line = letters?.lines.find(({ show }) => show !== 'ai');
  if (!line) return busiest(before);
  const w = Math.min(1, line.w * 1.15);
  const h = Math.min(1, Math.max(line.h * 1.6, (w * before.width * 0.6) / before.height));
  const place = (start: number, size: number, shown: number) => Math.min(1 - shown, Math.max(0, start + size / 2 - shown / 2));
  return { x: place(line.x, line.w, w), y: place(line.y, line.h, h), w, h };
}

const toPng = async (canvas: HTMLCanvasElement) => {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('그림을 만들지 못했어요.');
  return blob;
};

const fixedName = (name: string) => `${name.replace(/\.[^.]*$/, '') || 'logo'}_보정.png`;

function compare(before: HTMLCanvasElement, after: HTMLImageElement | HTMLCanvasElement, letters?: Letters): Enhanced['previews'] {
  const spot = spotOf(before, letters);
  const [width, height] = after instanceof HTMLImageElement ? [after.naturalWidth, after.naturalHeight] : [after.width, after.height];
  return { before: preview(before, before.width, before.height, spot), after: preview(after, width, height, spot) };
}

/** 글줄을 고친 뒤의 보정한 로고 */
export async function redrawEnhanced(made: Enhanced, letters: Letters): Promise<Enhanced> {
  const canvas = drawLetters(letters);
  return { ...made, letters, file: new File([await toPng(canvas)], made.file.name, { type: 'image/png' }), previews: compare(letters.before, canvas, letters) };
}

/** 매장 PC가 보낸 그림을 확인하고 비교 그림을 만듭니다. 모양이 달라졌으면 null */
export async function readEnhanced(before: HTMLCanvasElement, job: LogoEnhanceJob, name: string): Promise<Enhanced | null> {
  const blob = await (await fetch(job.image!)).blob();
  const image = await open(blob);
  // 커지지 않았으면 보정이 아닙니다
  if (image.naturalWidth <= before.width) return null;
  const file = new File([blob], fixedName(name), { type: 'image/png' });
  const sample = Boolean(job.sample);
  if (job.lines?.length) {
    const clean = job.clean ? await open(await (await fetch(job.clean)).blob()) : null;
    const letters = await startLetters(before, image, clean, job.lines);
    if (letters.lines.length) {
      if (!sameShape(before, drawLetters(withoutTyped(letters)))) return null;
      return redrawEnhanced({ file, sample, previews: { before: { whole: '', detail: '' }, after: { whole: '', detail: '' } } }, letters);
    }
  }
  return sameShape(before, image) ? { file, sample, previews: compare(before, image) } : null;
}
