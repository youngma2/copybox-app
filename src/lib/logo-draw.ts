/** 로고 그리기 도구 — 길이 단위는 '상호 글자 크기 = 100'. 모양 틀은 logo-maker.ts */

export type Ctx = CanvasRenderingContext2D;
export type Face =
  | 'sans' | 'heavy' | 'round' | 'serif' | 'modern' | 'sign' | 'hand' | 'brush'
  | 'enClassic' | 'enRoman' | 'enTall' | 'enSlim' | 'enScript'
  | 'hanSans' | 'hanSerif' | 'hanBrush';
type Script = 'ko' | 'en' | 'han';

const FALLBACK = '"Pretendard Variable"';
/** 획이 가늘거나 거칠어 큰 글자로만 쓰는 글꼴 */
export const THIN_FACES: Face[] = ['brush', 'hand', 'enScript', 'hanBrush'];

/**
 * 느낌이 다른 대표 글꼴만 둡니다. scale: 글꼴마다 다른 글자 크기를 비슷하게 맞춤
 * use: 어떤 이름에 보일지 — 한글 이름(ko) · 영어만 있는 이름(en) · 한자가 든 이름(han)
 */
export const FACES: Record<Face, { family: string | null; weight: number; scale: number; use: Script[] }> = {
  // Pretendard 에는 한자가 없어 한자 이름에는 쓰지 않습니다 (폰에 든 글꼴로 바뀌어 제각각 보임)
  sans: { family: null, weight: 800, scale: 1, use: ['ko', 'en'] },
  heavy: { family: 'Black Han Sans', weight: 400, scale: 1.08, use: ['ko', 'en'] },
  round: { family: 'Jua', weight: 400, scale: 1.04, use: ['ko', 'en'] },
  serif: { family: 'Gowun Batang', weight: 700, scale: 1, use: ['ko'] },
  modern: { family: 'Gugi', weight: 400, scale: 0.95, use: ['ko'] },
  sign: { family: 'Yeon Sung', weight: 400, scale: 1.1, use: ['ko'] },
  hand: { family: 'Gaegu', weight: 700, scale: 1.2, use: ['ko', 'en'] },
  brush: { family: 'Nanum Brush Script', weight: 400, scale: 1.6, use: ['ko'] },
  enClassic: { family: 'Playfair Display', weight: 700, scale: 1, use: ['en'] },
  enRoman: { family: 'Cinzel', weight: 700, scale: 0.95, use: ['en'] },
  enTall: { family: 'Bebas Neue', weight: 400, scale: 1.2, use: ['en'] },
  enSlim: { family: 'Josefin Sans', weight: 700, scale: 1, use: ['en'] },
  enScript: { family: 'Pacifico', weight: 400, scale: 1, use: ['en'] },
  hanSans: { family: 'Noto Sans KR', weight: 800, scale: 0.95, use: ['han'] },
  hanSerif: { family: 'Noto Serif KR', weight: 700, scale: 0.98, use: ['han'] },
  hanBrush: { family: 'Yuji Syuku', weight: 400, scale: 1, use: ['han'] },
};

/** Gugi 는 영어 P·C 의 획이 끊겨 있어 뒤집힌 글자처럼 보입니다(영민님 2026-12-25, 로하스PC방) */
const HANGUL_ONLY: Face[] = ['modern'];

/** 이름에 든 글자로 어떤 글꼴 묶음을 보일지 */
function scriptOf(name: string): Script {
  if (/\p{Script=Han}/u.test(name)) return 'han';
  return /[A-Za-z]/.test(name) && !/\p{Script=Hangul}/u.test(name) ? 'en' : 'ko';
}

let measureCtx: Ctx | null = null;
function measurer(): Ctx {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  if (!measureCtx) throw new Error('이 브라우저에서는 로고를 만들 수 없어요.');
  return measureCtx;
}

export function fontOf(face: Face, size: number): string {
  const { family, weight, scale } = FACES[face];
  return `${weight} ${size * scale}px ${family ? `"${family}", ` : ''}${FALLBACK}`;
}

/** 실제로 칠해지는 범위로 잰 글자 — 눈으로 봤을 때 가운데가 맞게 합니다. */
export interface Ink {
  w: number;
  h: number;
  /** 칠해지는 범위의 왼쪽 위를 (x, y)에 맞춰 그립니다 */
  draw: (ctx: Ctx, x: number, y: number) => void;
}

export function ink(value: string, font: string, spacing = 0): Ink {
  const ctx = measurer();
  ctx.font = font;
  // canvas letterSpacing을 모르는 브라우저가 있어, 자간이 있으면 한 글자씩 놓습니다.
  const glyphs = spacing ? Array.from(value) : [value];
  let pen = 0;
  let left = Infinity;
  let right = -Infinity;
  let top = 0;
  let bottom = 0;
  const placed = glyphs.map((glyph) => {
    const box = ctx.measureText(glyph);
    const at = pen;
    if (glyph.trim()) {
      left = Math.min(left, at - box.actualBoundingBoxLeft);
      right = Math.max(right, at + box.actualBoundingBoxRight);
      top = Math.max(top, box.actualBoundingBoxAscent);
      bottom = Math.max(bottom, box.actualBoundingBoxDescent);
    }
    pen += box.width + spacing;
    return { glyph, at };
  });
  return {
    w: right - left,
    h: top + bottom,
    draw(target, x, y) {
      target.font = font;
      target.textBaseline = 'alphabetic';
      target.textAlign = 'left';
      placed.forEach(({ glyph, at }) => target.fillText(glyph, x - left + at, y + top));
    },
  };
}

/** 긴 상호는 띄어쓰기에서 두 줄로 */
export function lines(name: string, longerThan: number): string[] {
  if (Array.from(name).length <= longerThan || !name.includes(' ')) return [name];
  const words = name.split(' ');
  let best = 1;
  for (let i = 1; i < words.length; i += 1) {
    const gap = (at: number) => Math.abs(words.slice(0, at).join(' ').length - words.slice(at).join(' ').length);
    if (gap(i) < gap(best)) best = i;
  }
  return [words.slice(0, best).join(' '), words.slice(best).join(' ')];
}

export function block(rows: string[], font: string, gap: number, align: 'left' | 'center', spacing = 0): Ink {
  const inks = rows.map((row) => ink(row, font, spacing));
  const w = Math.max(...inks.map((row) => row.w));
  const h = inks.reduce((sum, row) => sum + row.h, 0) + gap * (inks.length - 1);
  return {
    w,
    h,
    draw(ctx, x, y) {
      let at = y;
      inks.forEach((row) => {
        row.draw(ctx, align === 'center' ? x + (w - row.w) / 2 : x, at);
        at += row.h + gap;
      });
    },
  };
}

export function cut(ctx: Ctx, draw: () => void) {
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  draw();
  ctx.restore();
}

/** 모서리마다 둥글기가 다른 사각형 [왼위, 오위, 오아래, 왼아래] */
export function box(ctx: Ctx, x: number, y: number, w: number, h: number, [a, b, c, d]: number[]) {
  ctx.beginPath();
  ctx.moveTo(x + a, y);
  ctx.arcTo(x + w, y, x + w, y + h, b);
  ctx.arcTo(x + w, y + h, x, y + h, c);
  ctx.arcTo(x, y + h, x, y, d);
  ctx.arcTo(x, y, x + w, y, a);
  ctx.closePath();
}

/** 정해진 칸 안에 꽉 차게 — 글자마다 폭이 달라도 크기가 고르게 보입니다 */
export function fitted(value: string, face: Face, maxW: number, maxH: number): Ink {
  const base = ink(value, fontOf(face, 100));
  return ink(value, fontOf(face, 100 * Math.min(maxW / base.w, maxH / base.h)));
}

export function centered(ctx: Ctx, text: Ink, cx: number, cy: number) {
  text.draw(ctx, cx - text.w / 2, cy - text.h / 2);
}

/** 글자가 하나라도 없는 글꼴은 다른 글꼴이 섞여 보이므로 쓰지 않습니다. */
function covers(family: string, weight: number, value: string): boolean {
  const canvas = document.createElement('canvas');
  canvas.width = 48;
  canvas.height = 48;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return false;
  const shot = (font: string, char: string) => {
    ctx.clearRect(0, 0, 48, 48);
    ctx.font = font;
    ctx.fillText(char, 4, 38);
    return ctx.getImageData(0, 0, 48, 48).data.join();
  };
  return [...new Set(Array.from(value.replace(/\s/g, '')))].every(
    (char) => shot(`${weight} 36px "${family}", ${FALLBACK}`, char) !== shot(`${weight} 36px ${FALLBACK}`, char),
  );
}

/** 상호를 그릴 수 있는 글꼴만 돌려줍니다. 못 받은 글꼴은 빼고 나머지로 만듭니다. */
export async function loadFaces(sample: string): Promise<Face[]> {
  await document.fonts.load(`800 40px ${FALLBACK}`, sample);
  const script = scriptOf(sample);
  const ready = await Promise.all(
    (Object.keys(FACES) as Face[]).filter((face) => FACES[face].use.includes(script) && !(HANGUL_ONLY.includes(face) && /[A-Za-z]/.test(sample))).map(async (face) => {
      const { family, weight } = FACES[face];
      if (!family) return face;
      try {
        await document.fonts.load(`${weight} 40px "${family}"`, sample);
        return covers(family, weight, sample) ? face : null;
      } catch {
        return null;
      }
    }),
  );
  const usable = ready.filter((face): face is Face => face !== null);
  return usable.length ? usable : ['sans'];
}
