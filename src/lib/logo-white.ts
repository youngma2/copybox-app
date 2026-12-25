/**
 * 로고의 흰색 나누기 — 바깥 흰 바탕과, 색에 갇힌 안쪽 흰색(O·ㅇ 속, 판 위의 흰 글자)을 따로 봅니다.
 *
 * 안쪽 흰색이 빈 곳인지 디자인인지는 그림만 보고 알 수 없습니다(영민님 2026-12-25).
 *  - 우리가 만든 로고: 우리가 시킨 그림이라 압니다. 디자인인 흰색만 남깁니다(logo-symbol.ts).
 *  - 손님이 올린 로고: 두 모습을 보여 주고 손님이 고릅니다(PicturePicker).
 */

import { inkBox } from './ink-box';

/** 이만큼 밝으면 흰색 (JPG 얼룩까지) */
const WHITE = 236;
/** 둘레가 이만큼 흰색이면 흰 종이 위의 로고로 봅니다 */
const PAPER_SHARE = 0.75;
/** 이보다 작은 안쪽 흰색은 얼룩으로 보고 묻지 않습니다 (로고 넓이에 대한 비율) */
const [SPECK, ASK] = [0.0002, 0.001];

const MAX_EDGE = 2400;

export interface WhiteParts {
  /** 바깥에서 이어진 흰 바탕 */
  outside: Uint8Array;
  /** 색에 갇힌 안쪽 흰색 */
  inside: Uint8Array;
  /** 안쪽 흰색이 얼룩이 아니라 눈에 보이는 크기 */
  visible: boolean;
}

export function splitWhite({ data, width, height }: ImageData): WhiteParts {
  const size = width * height;
  const white = (index: number) => data[index * 4 + 3] > 200 && Math.min(data[index * 4], data[index * 4 + 1], data[index * 4 + 2]) >= WHITE;
  const empty = (index: number) => data[index * 4 + 3] <= 200;
  const outside = new Uint8Array(size);
  const inside = new Uint8Array(size);
  const seen = new Uint8Array(size);
  const found = new Int32Array(size);

  /** start 에서 이어진 흰색을 found 앞쪽에 모읍니다. 넓이와, 투명한 곳에 닿았는지를 돌려줍니다 */
  const spread = (start: number) => {
    let [area, open] = [0, false];
    const visit = (index: number) => {
      if (empty(index)) open = true;
      else if (!seen[index] && white(index)) {
        seen[index] = 1;
        found[area] = index;
        area += 1;
      }
    };
    visit(start);
    for (let next = 0; next < area; next += 1) {
      const index = found[next];
      const x = index % width;
      if (x > 0) visit(index - 1);
      if (x < width - 1) visit(index + 1);
      if (index >= width) visit(index - width);
      if (index + width < size) visit(index + width);
    }
    return { area, open };
  };
  const mark = (part: Uint8Array, area: number) => {
    for (let at = 0; at < area; at += 1) part[found[at]] = 1;
  };

  const border: number[] = [];
  for (let x = 0; x < width; x += 1) border.push(x, size - width + x);
  for (let y = 1; y < height - 1; y += 1) border.push(y * width, y * width + width - 1);
  const [clear, paper] = [border.filter(empty).length / border.length, border.filter(white).length / border.length];
  if (paper >= PAPER_SHARE) border.forEach((index) => mark(outside, spread(index).area));
  // 사진이나 꽉 찬 색 판은 바깥이 비어 있지 않으므로 건드리지 않습니다
  else if (clear < PAPER_SHARE) return { outside, inside, visible: false };

  let [ink, total] = [0, 0];
  for (let index = 0; index < size; index += 1) if (!outside[index] && !empty(index)) ink += 1;
  for (let index = 0; index < size; index += 1) {
    if (seen[index] || !white(index)) continue;
    const { area, open } = spread(index);
    // 투명한 바깥에 맞닿은 흰색은 일부러 그린 흰 모양입니다
    if (open) continue;
    mark(inside, area);
    if (area >= ink * SPECK) total += area;
  }
  return { outside, inside, visible: ink > 0 && total >= ink * ASK };
}

/** 표시한 흰색을 투명하게. 흰색이 섞인 테두리 한 칸은 흰색을 덜어, 색 바탕에 얹어도 흰 줄이 안 생기게 합니다 */
export function eraseWhite({ data, width, height }: ImageData, ...parts: Uint8Array[]) {
  const size = width * height;
  const gone = new Uint8Array(size);
  parts.forEach((part) => part.forEach((value, index) => value && (gone[index] = 1)));
  for (let index = 0; index < size; index += 1) {
    const at = index * 4;
    if (gone[index]) data[at + 3] = 0;
    else {
      const x = index % width;
      const edge = (x > 0 && gone[index - 1]) || (x < width - 1 && gone[index + 1]) || (index >= width && gone[index - width]) || (index + width < size && gone[index + width]);
      if (!edge || !data[at + 3]) continue;
      const alpha = Math.max(0.35, 1 - Math.min(data[at], data[at + 1], data[at + 2]) / 255);
      for (let channel = at; channel < at + 3; channel += 1) data[channel] = Math.max(0, (data[channel] - 255 * (1 - alpha)) / alpha);
      data[at + 3] = Math.round(alpha * data[at + 3]);
    }
  }
}

export type WhitePick = 'clear' | 'keep';

export interface WhiteChoice extends Record<WhitePick, File> {
  /** 여백을 뺀 작은 그림 — 고르는 단추에 씁니다 */
  previews: Record<WhitePick, string>;
}

/** 손님이 올린 로고에 갇힌 흰색이 있으면 바깥 흰 바탕만 뺀 것(keep)과 안쪽 흰색까지 비운 것(clear), 두 가지 파일을 만듭니다. 없으면 undefined */
export async function whiteChoice(file: File, maxBytes: number): Promise<WhiteChoice | undefined> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const long = Math.max(image.naturalWidth, image.naturalHeight);
    const read = (edge: number) => {
      const scale = Math.min(1, edge / long);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) throw new Error('그림을 읽지 못했어요.');
      context.imageSmoothingQuality = 'high';
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      return { canvas, context, pixels: context.getImageData(0, 0, canvas.width, canvas.height) };
    };
    if (!splitWhite(read(800).pixels).visible) return undefined;

    const name = `${file.name.replace(/\.[^.]*$/, '') || 'logo'}.png`;
    // 사진처럼 복잡하면 PNG가 커질 수 있어 조금씩 줄입니다
    for (let edge = MAX_EDGE; edge > 700; edge *= 0.75) {
      const make = async (inner: boolean) => {
        const { canvas, context, pixels } = read(edge);
        const { outside, inside } = splitWhite(pixels);
        eraseWhite(pixels, outside, ...(inner ? [inside] : []));
        context.putImageData(pixels, 0, 0);
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
        if (!blob || blob.size > maxBytes) return null;
        const ink = inkBox(context) ?? { x: 0, y: 0, width: canvas.width, height: canvas.height };
        const small = document.createElement('canvas');
        const scale = Math.min(1, 480 / Math.max(ink.width, ink.height));
        small.width = Math.max(1, Math.round(ink.width * scale));
        small.height = Math.max(1, Math.round(ink.height * scale));
        small.getContext('2d')?.drawImage(canvas, ink.x, ink.y, ink.width, ink.height, 0, 0, small.width, small.height);
        return { file: new File([blob], name, { type: 'image/png' }), preview: small.toDataURL('image/png') };
      };
      const [keep, clear] = [await make(false), await make(true)];
      if (keep && clear) return { keep: keep.file, clear: clear.file, previews: { keep: keep.preview, clear: clear.preview } };
    }
    return undefined;
  } finally {
    URL.revokeObjectURL(url);
  }
}
