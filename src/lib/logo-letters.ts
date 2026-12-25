/**
 * 보정한 로고의 글줄 — 잘 보이는 글은 AI가 키운 그대로 두고, 안 보이는 글만 글꼴로 다시 넣습니다.
 * 그래도 틀리면 손님이 그 글을 눌러 직접 입력합니다(영민님 2026-12-25). 형식은 docs/ai-proof-pc-api.md '로고 보정'.
 */
import { FACES, ink, loadFaces, type Face, type Ink } from './logo-draw';
import { newCanvas, sameShape } from './logo-pixels';
import type { LogoTextLine } from './storage/types';

/** 다시 넣은 글씨가 또렷하게 긴 쪽을 이만큼은 만듭니다 */
const LONG_EDGE = 1600;
const MAX_LINES = 20;
export const MAX_LETTERS = 40;
/** 닮은 정도가 이보다 낮으면 글꼴이 다르다고 알립니다 */
const ALIKE = 0.7;
const USUAL = 0.03;

export interface LetterStyle {
  face: Face;
  weight: number;
}

export interface TypedText {
  text: string;
  style: LetterStyle;
  /** 원래 글씨와 닮은 글꼴이 없음 */
  different: boolean;
}

export interface LetterLine extends LogoTextLine {
  id: number;
  /** ai: 키운 그림 그대로 · original: 원래의 흐린 글씨 · typed: 글꼴로 다시 넣음 */
  show: 'ai' | 'original' | 'typed';
  typed?: TypedText;
  /** AI가 키운 글자를 그대로 쓸 수 있음 */
  kept: boolean;
  /** 원래 로고에서 이 글줄만 */
  crop: string;
}

export interface Letters {
  before: HTMLCanvasElement;
  ai: HTMLImageElement;
  /** 글씨만 지운 그림. 없으면 글을 다시 넣을 수 없습니다 */
  clean: HTMLImageElement | null;
  lines: LetterLine[];
}

type Area = Pick<LogoTextLine, 'x' | 'y' | 'w' | 'h' | 'area'>;

/** 보낸 자리가 그림 안에 있고 글씨를 다 덮는지 */
function covers({ x, y, w, h, area }: LogoTextLine): boolean {
  if (!Array.isArray(area) || area.length !== 4 || !area.every(Number.isFinite)) return false;
  const [left, top, wide, high] = area;
  const near = 0.002;
  return left >= 0 && top >= 0 && left + wide <= 1.001 && top + high <= 1.001 && left <= x + near && top <= y + near && left + wide >= x + w - near && top + high >= y + h - near;
}

/** 매장 PC가 보낸 글줄 가운데 쓸 수 있는 것만 */
function usable(lines: LogoTextLine[]): LogoTextLine[] {
  return lines
    .filter(({ x, y, w, h, color }) => [x, y, w, h].every(Number.isFinite) && x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= 1.001 && y + h <= 1.001 && /^#[0-9a-f]{6}$/i.test(color))
    .slice(0, MAX_LINES)
    .map((line) => ({ ...line, area: covers(line) ? line.area : undefined }));
}

/** 글씨 둘레의 번진 자리까지 — 매장 PC가 보냈으면 그 자리. 옆 글줄은 건드리지 않습니다 */
function around(line: Area, all: Area[], width: number, height: number): Area {
  if (line.area) return { x: line.area[0], y: line.area[1], w: line.area[2], h: line.area[3] };
  const reach = Math.max(1.5, line.h * height * 0.15);
  const pad = { left: reach / width, right: reach / width, top: reach / height, bottom: reach / height };
  for (const other of all) {
    if (other === line) continue;
    const beside = other.y < line.y + line.h && other.y + other.h > line.y;
    const stacked = other.x < line.x + line.w && other.x + other.w > line.x;
    if (stacked && other.y + other.h <= line.y) pad.top = Math.min(pad.top, (line.y - other.y - other.h) / 2);
    if (stacked && other.y >= line.y + line.h) pad.bottom = Math.min(pad.bottom, (other.y - line.y - line.h) / 2);
    if (beside && other.x + other.w <= line.x) pad.left = Math.min(pad.left, (line.x - other.x - other.w) / 2);
    if (beside && other.x >= line.x + line.w) pad.right = Math.min(pad.right, (other.x - line.x - line.w) / 2);
  }
  const [x, y] = [Math.max(0, line.x - pad.left), Math.max(0, line.y - pad.top)];
  return { x, y, w: Math.min(1, line.x + line.w + pad.right) - x, h: Math.min(1, line.y + line.h + pad.bottom) - y };
}

const sizeOf = (source: HTMLCanvasElement | HTMLImageElement) => (source instanceof HTMLImageElement ? [source.naturalWidth, source.naturalHeight] : [source.width, source.height]);

function part(source: HTMLCanvasElement | HTMLImageElement, { x, y, w, h }: Area, width: number, height: number) {
  const [fullWidth, fullHeight] = sizeOf(source);
  const { canvas, context } = newCanvas(width, height);
  context.drawImage(source, x * fullWidth, y * fullHeight, w * fullWidth, h * fullHeight, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** 글줄 자리에 꼭 맞게 — 높이를 맞추고, 너비는 자간으로 맞춥니다. 그래도 넘치면 줄입니다 */
function fit(text: string, { face, weight }: LetterStyle, width: number, height: number): Ink {
  const { family, scale } = FACES[face];
  const font = (size: number) => `${weight} ${size * scale}px ${family ? `"${family}", ` : ''}"Pretendard Variable"`;
  const make = (size: number) => {
    const plain = ink(text, font(size));
    const gaps = Array.from(text).length - 1;
    const spacing = gaps ? Math.min(size * 0.5, Math.max(size * -0.06, (width - plain.w) / gaps)) : 0;
    return Math.abs(spacing) > size * 0.01 ? ink(text, font(size), spacing) : plain;
  };
  const size = (100 * height) / ink(text, font(100)).h;
  const made = make(size);
  return made.w > width * 1.02 ? make((size * width) / made.w) : made;
}

function write(context: CanvasRenderingContext2D, line: Area & { color: string }, { text, style }: TypedText, width: number, height: number) {
  const [w, h] = [line.w * width, line.h * height];
  const letters = fit(text, style, w, h);
  context.fillStyle = line.color;
  letters.draw(context, line.x * width + (w - letters.w) / 2, line.y * height + (h - letters.h) / 2);
}

/** 글줄마다 고른 모습으로 한 장에 */
export function drawLetters({ before, ai, clean, lines }: Letters): HTMLCanvasElement {
  const long = Math.max(ai.naturalWidth, ai.naturalHeight);
  const scale = lines.some((line) => line.show === 'typed') ? Math.max(1, LONG_EDGE / long) : 1;
  const { canvas, context } = newCanvas(ai.naturalWidth * scale, ai.naturalHeight * scale);
  const { width, height } = canvas;
  context.drawImage(ai, 0, 0, width, height);
  for (const line of lines) {
    if (line.show === 'ai') continue;
    const area = around(line, lines, before.width, before.height);
    context.save();
    context.beginPath();
    context.rect(area.x * width, area.y * height, area.w * width, area.h * height);
    context.clip();
    context.clearRect(0, 0, width, height);
    context.drawImage(line.show === 'typed' && clean ? clean : before, 0, 0, width, height);
    context.restore();
    if (line.show === 'typed' && line.typed) write(context, line, line.typed, width, height);
  }
  return canvas;
}

/** 이 글줄 언저리만 크게 */
export function lineCrop(source: HTMLCanvasElement | HTMLImageElement, letters: Pick<Letters, 'before'> & { lines: Area[] }, line: Area): string {
  const area = around(line, letters.lines, letters.before.width, letters.before.height);
  const [width, height] = sizeOf(source);
  const zoom = Math.min(600 / (area.w * width), 160 / (area.h * height));
  return part(source, area, area.w * width * zoom, area.h * height * zoom).toDataURL('image/png');
}

/** 글씨가 칠해진 정도 — 글씨만 지운 그림과의 차이라 바탕색이나 투명과 상관없습니다 */
function strokes(context: CanvasRenderingContext2D, backdrop: Uint8ClampedArray, color: number[]): Float64Array {
  const { data } = context.getImageData(0, 0, context.canvas.width, context.canvas.height);
  const found = new Float64Array(data.length / 4);
  for (let index = 0; index < found.length; index += 1) {
    let [along, length] = [0, 0];
    for (let channel = 0; channel < 3; channel += 1) {
      const at = index * 4 + channel;
      const way = color[channel] - backdrop[at];
      along += (data[at] - backdrop[at]) * way;
      length += way * way;
    }
    found[index] = length ? Math.min(1, Math.max(0, along / length)) : 0;
  }
  return found;
}

/** 반 칸쯤 어긋난 자리는 봐주게 살짝 번지게 합니다 */
function soften(source: Float64Array, width: number): Float64Array {
  const along = (list: Float64Array, step: number) => list.map((value, index) => ((list[index - step] ?? 0) + value * 2 + (list[index + step] ?? 0)) / 4);
  return along(along(source, 1), width);
}

/** 닮은 정도 0~1 — 획의 모양과, 칠해진 양(굵기) */
function likeness(a: Float64Array, b: Float64Array, width: number): number {
  const total = (list: Float64Array) => list.reduce((sum, value) => sum + value, 0) || 1;
  const [inkA, inkB] = [total(a), total(b)];
  return alike(soften(a, width), soften(b, width)) * Math.sqrt(Math.min(inkA, inkB) / Math.max(inkA, inkB));
}

function alike(a: Float64Array, b: Float64Array): number {
  const mean = (list: Float64Array) => list.reduce((sum, value) => sum + value, 0) / list.length;
  const [middleA, middleB] = [mean(a), mean(b)];
  let [both, own, other] = [0, 0, 0];
  a.forEach((value, index) => {
    both += (value - middleA) * (b[index] - middleB);
    own += (value - middleA) ** 2;
    other += (b[index] - middleB) ** 2;
  });
  return own && other ? both / Math.sqrt(own * other) : 0;
}

/** 원래 글씨와 닮은 차례로 글꼴을 늘어놓습니다 */
export async function rankStyles({ before, clean, lines }: Letters, line: Area & { color: string }, text: string): Promise<{ style: LetterStyle; different: boolean }[]> {
  await import('./logo-fonts');
  const faces = await loadFaces(text);
  const styles = faces.flatMap((face): LetterStyle[] => (face === 'sans' ? [400, 600, 800].map((weight) => ({ face, weight })) : [{ face, weight: FACES[face].weight }]));
  await Promise.all(styles.map(({ face, weight }) => document.fonts.load(`${weight} 40px "${FACES[face].family ?? 'Pretendard Variable'}"`, text).catch(() => undefined)));
  const area = around(line, lines, before.width, before.height);
  const [width, height] = [Math.ceil(area.w * before.width), Math.ceil(area.h * before.height)];
  const color = [1, 3, 5].map((at) => parseInt(line.color.slice(at, at + 2), 16));
  // 투명한 곳은 글씨와 가장 다른 색으로 채워 봅니다
  const paper = color[0] * 0.3 + color[1] * 0.59 + color[2] * 0.11 > 128 ? '#000000' : '#ffffff';
  const lay = (...layers: HTMLCanvasElement[]) => {
    const { context } = newCanvas(width, height);
    context.fillStyle = paper;
    context.fillRect(0, 0, width, height);
    layers.forEach((layer) => context.drawImage(layer, 0, 0, width, height));
    return context;
  };
  const empty = part(clean ?? before, area, width, height);
  const backdrop = lay(empty).getImageData(0, 0, width, height).data;
  const target = strokes(lay(part(before, area, width, height)), backdrop, color);
  // 글줄 자리를 area 안의 자리로
  const inner = { x: (line.x - area.x) / area.w, y: (line.y - area.y) / area.h, w: line.w / area.w, h: line.h / area.h, color: line.color };
  return styles
    .map((style) => {
      const big = newCanvas(width * 4, height * 4);
      write(big.context, inner, { text, style, different: false }, big.canvas.width, big.canvas.height);
      const half = newCanvas(width * 2, height * 2);
      half.context.drawImage(big.canvas, 0, 0, half.canvas.width, half.canvas.height);
      return { style, score: likeness(target, strokes(lay(empty, half.canvas), backdrop, color), width) };
    })
    // 아주 작은 글은 점수가 비슷하게 나오므로 가장 흔한 반듯한 글꼴을 먼저 둡니다
    .sort((a, b) => b.score + (b.style.face === 'sans' ? USUAL : 0) - a.score - (a.style.face === 'sans' ? USUAL : 0))
    .map(({ style, score }) => ({ style, different: score < ALIKE }));
}

/** 매장 PC의 답을 받아 글줄마다 처음 모습을 정합니다 */
export async function startLetters(before: HTMLCanvasElement, ai: HTMLImageElement, clean: HTMLImageElement | null, given: LogoTextLine[]): Promise<Letters> {
  const lines = usable(given);
  const letters: Letters = { before, ai, clean, lines: [] };
  const ready: LetterLine[] = lines.map((line, id) => {
    const area = around(line, lines, before.width, before.height);
    const [width, height] = [area.w * before.width, area.h * before.height];
    // 잘 보인다고 했어도 확대하면서 글자가 바뀌었으면 쓰지 않습니다
    const kept = line.clear && sameShape(part(before, area, width, height), part(ai, area, Math.round(width) * 4, Math.round(height) * 4));
    return {
      ...line,
      id,
      canType: line.canType && Boolean(clean),
      text: line.text.replace(/\s+/g, ' ').trim().slice(0, MAX_LETTERS),
      kept,
      show: kept ? 'ai' : 'original',
      crop: lineCrop(before, { before, lines }, line),
    };
  });
  letters.lines = ready;
  letters.lines = await Promise.all(
    ready.map(async (line): Promise<LetterLine> => {
      if (line.show === 'ai' || !line.canType || !line.text) return line;
      const [best] = await rankStyles(letters, line, line.text);
      return { ...line, show: 'typed', typed: { text: line.text, ...best } };
    }),
  );
  return letters;
}

/** 확대 AI가 그린 곳만 — 모양이 바뀌었는지 볼 때 씁니다 */
export const withoutTyped = (letters: Letters): Letters => ({ ...letters, lines: letters.lines.map((line) => (line.show === 'typed' ? { ...line, show: 'original' } : line)) });
