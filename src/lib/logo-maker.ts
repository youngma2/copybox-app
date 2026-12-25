import { LOGO_ANY_ICONS, LOGO_MAKER, LOGO_TRADES, type LogoColor } from '../config/logo-maker';
import { block, box, centered, cut, fitted, fontOf, ink, lines, loadFaces, THIN_FACES, type Ctx, type Face, type Ink } from './logo-draw';
import type { LogoIcon } from './logo-icons';

/**
 * 간단 로고 만들기 — 정해진 모양 틀에 상호를 넣어 손님 브라우저 안에서 그립니다(외부 서비스·비용 없음).
 *
 * - 배경은 투명. 칠한 모양 속 글자는 뚫어서 종이색이 보이게 합니다.
 * - 화면 미리보기와 완성 파일은 같은 함수로 크기만 다르게 그립니다.
 * - 선은 6보다 가늘게 하지 않습니다(명함에서 약 0.2mm).
 * - 같은 상호·업종이면 늘 같은 9개, 상호가 다르면 글꼴·모양·배치의 조합이 달라집니다.
 */

interface Paint {
  main: string;
  accent: string;
}

interface Drawing {
  w: number;
  h: number;
  draw: (ctx: Ctx, paint: Paint) => void;
}

/** 로고 하나에 들어가는 재료 */
interface Parts {
  name: string;
  face: Face;
  /** 첫 글자 */
  initial: string;
  /** 두 글자 (영문 두 단어면 각 단어의 첫 글자) */
  pair: string[];
  icon: LogoIcon;
}

type Build = (parts: Parts) => Drawing | null;

export interface Logo {
  id: string;
  kind: 'word' | 'initial' | 'icon';
  drawing: Drawing;
}

const paintWith = (ctx: Ctx, color: string) => {
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
};

const length = (value: string) => Array.from(value).length;

function polygon(ctx: Ctx, points: [number, number][]) {
  ctx.beginPath();
  points.forEach(([x, y], index) => (index ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}

function circle(ctx: Ctx, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
}

/** 상호 — 길면 두 줄 */
function title(parts: Pick<Parts, 'name' | 'face'>, size: number, { wrap = 9, align = 'center' as 'left' | 'center', spacing = 3 } = {}): Ink {
  const rows = lines(parts.name, wrap);
  const scaled = rows.length > 1 ? size * 0.82 : size;
  return block(rows, fontOf(parts.face, scaled), scaled * 0.24, align, spacing);
}

/* ───────── 1. 글자만 ───────── */

const WORDS: Record<string, Build> = {
  이름표(parts) {
    const text = title(parts, 100);
    const [w, h] = [text.w + 96, text.h + 72];
    return {
      w,
      h: h + 16,
      draw(ctx, { main, accent }) {
        paintWith(ctx, main);
        box(ctx, 0, 0, w, h, [14, 14, 14, 14]);
        ctx.fill();
        cut(ctx, () => centered(ctx, text, w / 2, h / 2));
        paintWith(ctx, accent);
        ctx.fillRect(14, h + 6, w - 28, 10);
      },
    };
  },
  위아래줄(parts) {
    const text = title(parts, 100, { spacing: 12 });
    const w = Math.max(text.w + 50, 240);
    const h = text.h + 96;
    return {
      w,
      h,
      draw(ctx, { main, accent }) {
        paintWith(ctx, accent);
        ctx.fillRect(0, 0, w, 7);
        ctx.fillRect(0, h - 7, w, 7);
        paintWith(ctx, main);
        centered(ctx, text, w / 2, h / 2);
      },
    };
  },
  꺾쇠(parts) {
    const text = title(parts, 94, { spacing: 8 });
    const [w, h, arm] = [text.w + 110, text.h + 96, 58];
    return {
      w,
      h,
      draw(ctx, { main, accent }) {
        paintWith(ctx, accent);
        ctx.lineWidth = 12;
        ctx.beginPath();
        ctx.moveTo(6, arm);
        ctx.lineTo(6, 6);
        ctx.lineTo(arm, 6);
        ctx.moveTo(w - 6, h - arm);
        ctx.lineTo(w - 6, h - 6);
        ctx.lineTo(w - arm, h - 6);
        ctx.stroke();
        paintWith(ctx, main);
        centered(ctx, text, w / 2, h / 2);
      },
    };
  },
  알약(parts) {
    const text = title(parts, 96);
    const h = text.h + 80;
    const w = Math.max(text.w + 120, h);
    const r = Math.min(h, 190) / 2 - 6;
    return {
      w,
      h,
      draw(ctx, { main }) {
        paintWith(ctx, main);
        ctx.lineWidth = 11;
        box(ctx, 6, 6, w - 12, h - 12, [r, r, r, r]);
        ctx.stroke();
        centered(ctx, text, w / 2, h / 2);
      },
    };
  },
  형광펜(parts) {
    const text = title(parts, 118, { wrap: 99 });
    const w = text.w + 24;
    return {
      w,
      h: text.h + 8,
      draw(ctx, { main, accent }) {
        if (accent !== main) {
          paintWith(ctx, accent);
          ctx.fillRect(0, text.h * 0.6, w, text.h * 0.4 + 8);
        }
        paintWith(ctx, main);
        text.draw(ctx, 12, 0);
        if (accent === main) ctx.fillRect(0, text.h + 1, w, 7);
      },
    };
  },
  앞말강조({ name, face }) {
    const cutAt = name.includes(' ') ? name.indexOf(' ') : 0;
    if (!cutAt) return null;
    const big = ink(name.slice(0, cutAt), fontOf(face, 138), 2);
    const small = ink(name.slice(cutAt + 1), fontOf(face, 56), 16);
    const w = Math.max(big.w, small.w + 90);
    const h = big.h + 30 + small.h;
    return {
      w,
      h,
      draw(ctx, { main, accent }) {
        paintWith(ctx, main);
        big.draw(ctx, (w - big.w) / 2, 0);
        small.draw(ctx, (w - small.w) / 2, big.h + 30);
        paintWith(ctx, accent);
        const line = (w - small.w) / 2 - 20;
        const y = big.h + 30 + small.h / 2 - 4;
        ctx.fillRect(0, y, line, 8);
        ctx.fillRect(w - line, y, line, 8);
      },
    };
  },
  글자칸({ name, face }) {
    const chars = Array.from(name.replace(/ /g, ''));
    if (chars.length < 2 || chars.length > 6) return null;
    const [cell, gap] = [124, 10];
    const perRow = chars.length === 4 ? 2 : chars.length > 4 ? 3 : chars.length;
    const rows = Math.ceil(chars.length / perRow);
    const letters = chars.map((char) => fitted(char, face, 84, 80));
    return {
      w: perRow * (cell + gap) - gap,
      h: rows * (cell + gap) - gap,
      draw(ctx, { main, accent }) {
        letters.forEach((letter, index) => {
          const x = (index % perRow) * (cell + gap);
          const y = Math.floor(index / perRow) * (cell + gap);
          const odd = (index + Math.floor(index / perRow)) % 2 === 1;
          paintWith(ctx, odd ? accent : main);
          box(ctx, x, y, cell, cell, [12, 12, 12, 12]);
          ctx.fill();
          cut(ctx, () => centered(ctx, letter, x + cell / 2, y + cell / 2));
        });
      },
    };
  },
  빗금판(parts) {
    const text = title(parts, 100);
    const h = text.h + 72;
    const lean = h * 0.28;
    const w = text.w + 90 + lean * 2;
    return {
      w: w + 26,
      h,
      draw(ctx, { main, accent }) {
        paintWith(ctx, main);
        polygon(ctx, [[lean, 0], [w, 0], [w - lean, h], [0, h]]);
        ctx.fill();
        cut(ctx, () => centered(ctx, text, w / 2, h / 2));
        paintWith(ctx, accent);
        polygon(ctx, [[w + 10, 0], [w + 26, 0], [w + 26 - lean, h], [w + 10 - lean, h]]);
        ctx.fill();
      },
    };
  },
  겹테두리(parts) {
    const text = title(parts, 88, { spacing: 10 });
    const [w, h] = [text.w + 120, text.h + 116];
    return {
      w,
      h,
      draw(ctx, { main, accent }) {
        paintWith(ctx, main);
        ctx.lineWidth = 8;
        ctx.strokeRect(4, 4, w - 8, h - 8);
        centered(ctx, text, w / 2, h / 2);
        paintWith(ctx, accent);
        ctx.lineWidth = 6;
        ctx.strokeRect(21, 21, w - 42, h - 42);
      },
    };
  },
  세로막대(parts) {
    const text = title(parts, 112, { wrap: 6, align: 'left' });
    const h = Math.max(text.h + 24, 120);
    return {
      w: text.w + 52,
      h,
      draw(ctx, { main, accent }) {
        paintWith(ctx, accent);
        ctx.fillRect(0, 0, 18, h);
        paintWith(ctx, main);
        text.draw(ctx, 52, (h - text.h) / 2);
      },
    };
  },
  도장({ name, face }) {
    const chars = Array.from(name.replace(/ /g, ''));
    if (chars.length < 2 || chars.length > 4) return null;
    const size = 250;
    const letters = chars.map((char) => fitted(char, face, chars.length > 2 ? 82 : 86, chars.length > 2 ? 78 : 86));
    return {
      w: size,
      h: size,
      draw(ctx, { main, accent }) {
        paintWith(ctx, main);
        circle(ctx, size / 2, size / 2, size / 2);
        ctx.fill();
        const at: [number, number][] =
          chars.length === 2 ? [[-47, 0], [47, 0]] : chars.length === 3 ? [[0, -47], [-46, 44], [46, 44]] : [[-45, -43], [45, -43], [-45, 43], [45, 43]];
        cut(ctx, () => {
          letters.forEach((letter, index) => centered(ctx, letter, size / 2 + at[index][0], size / 2 + at[index][1]));
          ctx.lineWidth = 6;
          circle(ctx, size / 2, size / 2, size / 2 - 14);
          ctx.stroke();
        });
        paintWith(ctx, accent);
        ctx.lineWidth = 6;
        circle(ctx, size / 2, size / 2, size / 2 - 14);
        ctx.stroke();
      },
    };
  },
};

/* ───────── 2·3. 기호 + 상호 ───────── */

export interface Mark {
  w: number;
  h: number;
  draw: (ctx: Ctx, paint: Paint) => void;
}

type Layout = 'beside' | 'above' | 'divided';

function lockup(mark: Mark, parts: Pick<Parts, 'name' | 'face'>, layout: Layout): Drawing {
  if (layout === 'above') {
    const text = title(parts, 76, { spacing: 5 });
    const w = Math.max(mark.w, text.w);
    const gap = 32;
    return {
      w,
      h: mark.h + gap + text.h,
      draw(ctx, paint) {
        ctx.save();
        ctx.translate((w - mark.w) / 2, 0);
        mark.draw(ctx, paint);
        ctx.restore();
        paintWith(ctx, paint.main);
        text.draw(ctx, (w - text.w) / 2, mark.h + gap);
      },
    };
  }
  const text = title(parts, 104, { wrap: 5, align: 'left' });
  const gap = layout === 'divided' ? 74 : 36;
  const h = Math.max(mark.h, text.h);
  return {
    w: mark.w + gap + text.w,
    h,
    draw(ctx, paint) {
      ctx.save();
      ctx.translate(0, (h - mark.h) / 2);
      mark.draw(ctx, paint);
      ctx.restore();
      if (layout === 'divided') {
        paintWith(ctx, paint.accent);
        ctx.fillRect(mark.w + gap / 2 - 3.5, (h - mark.h * 0.86) / 2, 7, mark.h * 0.86);
      }
      paintWith(ctx, paint.main);
      text.draw(ctx, mark.w + gap, (h - text.h) / 2);
    },
  };
}

/** 칠해진 바탕 모양 (180×180 안) */
const SHAPES: Record<string, (ctx: Ctx, s: number) => void> = {
  square: (ctx, s) => box(ctx, 0, 0, s, s, [s * 0.22, s * 0.22, s * 0.22, s * 0.22]),
  circle: (ctx, s) => circle(ctx, s / 2, s / 2, s / 2),
  leaf: (ctx, s) => box(ctx, 0, 0, s, s, [s / 2, 0, s / 2, 0]),
  arch: (ctx, s) => box(ctx, s * 0.06, 0, s * 0.88, s, [s * 0.44, s * 0.44, 0, 0]),
  hexagon: (ctx, s) => polygon(ctx, [[s / 2, 0], [s * 0.94, s / 4], [s * 0.94, s * 0.75], [s / 2, s], [s * 0.06, s * 0.75], [s * 0.06, s / 4]]),
  shield(ctx, s) {
    ctx.beginPath();
    ctx.moveTo(s * 0.06, s * 0.04);
    ctx.lineTo(s * 0.94, s * 0.04);
    ctx.lineTo(s * 0.94, s * 0.5);
    ctx.quadraticCurveTo(s * 0.92, s * 0.82, s / 2, s);
    ctx.quadraticCurveTo(s * 0.08, s * 0.82, s * 0.06, s * 0.5);
    ctx.closePath();
  },
  scallop(ctx, s) {
    const petals = 12;
    ctx.beginPath();
    for (let i = 0; i <= 240; i += 1) {
      const turn = (i / 240) * Math.PI * 2;
      const r = s * (0.465 + 0.035 * Math.cos(turn * petals));
      ctx.lineTo(s / 2 + r * Math.cos(turn), s / 2 + r * Math.sin(turn));
    }
    ctx.closePath();
  },
  drop: (ctx, s) => box(ctx, 0, 0, s, s, [s / 2, s / 2, s / 2, s * 0.06]),
};

const S = 180;

/** 모양 속을 글자·그림으로 뚫음 */
function solidMark(shape: string, inside: (ctx: Ctx, cx: number, cy: number) => void, dy = 0): Mark {
  return {
    w: S,
    h: S,
    draw(ctx, { main }) {
      paintWith(ctx, main);
      SHAPES[shape](ctx, S);
      ctx.fill();
      cut(ctx, () => inside(ctx, S / 2, S / 2 + dy));
    },
  };
}

/** 뒤에 어긋나게 겹친 두 번째 색 */
function shadowMark(shape: string, inside: (ctx: Ctx, cx: number, cy: number) => void): Mark {
  const off = 22;
  return {
    w: S + off,
    h: S + off,
    draw(ctx, { main, accent }) {
      paintWith(ctx, accent);
      ctx.save();
      ctx.translate(off, off);
      SHAPES[shape](ctx, S);
      ctx.fill();
      ctx.restore();
      // 두 색 사이에 종이색 틈 — 한 가지 색 로고에서도 겹친 모양이 보입니다
      cut(ctx, () => {
        SHAPES[shape](ctx, S);
        ctx.fill();
        ctx.lineWidth = 14;
        ctx.stroke();
      });
      paintWith(ctx, main);
      SHAPES[shape](ctx, S);
      ctx.fill();
      cut(ctx, () => inside(ctx, S / 2, S / 2));
    },
  };
}

function lineMark(shape: string, inside: (ctx: Ctx, cx: number, cy: number) => void): Mark {
  const pad = 6;
  return {
    w: S,
    h: S,
    draw(ctx, { main, accent }) {
      paintWith(ctx, accent);
      ctx.save();
      ctx.translate(pad, pad);
      ctx.lineWidth = 11;
      SHAPES[shape](ctx, S - pad * 2);
      ctx.stroke();
      ctx.restore();
      paintWith(ctx, main);
      inside(ctx, S / 2, S / 2);
    },
  };
}

const INITIALS: Record<string, (parts: Parts) => Mark> = {
  네모: ({ initial, face }) => solidMark('square', (ctx, x, y) => centered(ctx, fitted(initial, face, 108, 104), x, y)),
  원테두리: ({ initial, face }) => lineMark('circle', (ctx, x, y) => centered(ctx, fitted(initial, face, 96, 92), x, y)),
  잎: ({ initial, face }) => solidMark('leaf', (ctx, x, y) => centered(ctx, fitted(initial, face, 98, 94), x, y)),
  육각형겹침: ({ initial, face }) => shadowMark('hexagon', (ctx, x, y) => centered(ctx, fitted(initial, face, 92, 90), x, y)),
  방패: ({ initial, face }) => solidMark('shield', (ctx, x, y) => centered(ctx, fitted(initial, face, 98, 92), x, y), -6),
  아치: ({ initial, face }) => solidMark('arch', (ctx, x, y) => centered(ctx, fitted(initial, face, 98, 94), x, y), 12),
  꽃테: ({ initial, face }) => solidMark('scallop', (ctx, x, y) => centered(ctx, fitted(initial, face, 92, 88), x, y)),
  원겹침: ({ initial, face }) => shadowMark('circle', (ctx, x, y) => centered(ctx, fitted(initial, face, 96, 92), x, y)),
  마름모: ({ initial, face }) => ({
    w: 210,
    h: 210,
    draw(ctx, { main, accent }) {
      paintWith(ctx, accent);
      ctx.lineWidth = 8;
      polygon(ctx, [[105, 6], [204, 105], [105, 204], [6, 105]]);
      ctx.stroke();
      paintWith(ctx, main);
      polygon(ctx, [[105, 24], [186, 105], [105, 186], [24, 105]]);
      ctx.fill();
      cut(ctx, () => centered(ctx, fitted(initial, face, 78, 74), 105, 105));
    },
  }),
  큰글자: ({ initial, face }) => {
    const letter = fitted(initial, face, 190, 176);
    return {
      w: letter.w + 34,
      h: letter.h,
      draw(ctx, { main, accent }) {
        paintWith(ctx, main);
        letter.draw(ctx, 0, 0);
        paintWith(ctx, accent);
        circle(ctx, letter.w + 20, letter.h - 14, 14);
        ctx.fill();
      },
    };
  },
  반반: ({ pair, face }) => {
    const cell = 148;
    const letters = pair.map((letter) => fitted(letter, face, 96, 92));
    return {
      w: cell * letters.length,
      h: cell,
      draw(ctx, { main }) {
        paintWith(ctx, main);
        ctx.fillRect(0, 0, cell, cell);
        cut(ctx, () => centered(ctx, letters[0], cell / 2, cell / 2));
        if (!letters[1]) return;
        ctx.lineWidth = 10;
        ctx.strokeRect(cell, 5, cell - 5, cell - 10);
        centered(ctx, letters[1], cell * 1.5 - 2, cell / 2);
      },
    };
  },
  두원: ({ pair, face }) => {
    const r = 82;
    const step = pair.length > 1 ? 122 : 0;
    const letters = pair.map((letter) => fitted(letter, face, 72, 70));
    return {
      w: r * 2 + step,
      h: r * 2,
      draw(ctx, { main, accent }) {
        if (step) {
          paintWith(ctx, accent);
          circle(ctx, r + step, r, r);
          ctx.fill();
          cut(ctx, () => {
            circle(ctx, r, r, r + 7);
            ctx.fill();
            centered(ctx, letters[1], r + step + 14, r);
          });
        }
        paintWith(ctx, main);
        circle(ctx, r, r, r);
        ctx.fill();
        cut(ctx, () => centered(ctx, letters[0], r, r));
      },
    };
  },
};

/** 업종 그림을 (cx, cy) 가운데에 size 크기로. two 면 두 색(연한 바탕 + 또렷한 그림) */
function picture(ctx: Ctx, icon: LogoIcon, cx: number, cy: number, size: number, paint?: Paint) {
  ctx.save();
  ctx.translate(cx - size / 2, cy - size / 2);
  ctx.scale(size / 256, size / 256);
  if (paint && paint.accent !== paint.main) {
    paintWith(ctx, paint.accent);
    ctx.fill(new Path2D(icon[0]));
    paintWith(ctx, paint.main);
    ctx.fill(new Path2D(icon[1]));
  } else {
    ctx.fill(new Path2D(paint ? icon[1] : icon[2]));
  }
  ctx.restore();
}

const ICON_MARKS: Record<string, (parts: Parts) => Mark> = {
  그림만: ({ icon }) => ({
    w: 196,
    h: 196,
    draw(ctx, paint) {
      paintWith(ctx, paint.main);
      picture(ctx, icon, 98, 98, 224, paint);
    },
  }),
  원속그림: ({ icon }) => solidMark('circle', (ctx, x, y) => picture(ctx, icon, x, y, 116)),
  네모속그림: ({ icon }) => shadowMark('square', (ctx, x, y) => picture(ctx, icon, x, y, 124)),
  꽃테속그림: ({ icon }) => solidMark('scallop', (ctx, x, y) => picture(ctx, icon, x, y, 112)),
  아치속그림: ({ icon }) => solidMark('arch', (ctx, x, y) => picture(ctx, icon, x, y, 116), 12),
  물방울속그림: ({ icon }) => solidMark('drop', (ctx, x, y) => picture(ctx, icon, x, y, 114)),
  어긋난원: ({ icon }) => ({
    w: 200,
    h: 190,
    draw(ctx, { main, accent }) {
      if (accent !== main) {
        paintWith(ctx, accent);
        circle(ctx, 118, 108, 82);
        ctx.fill();
      }
      paintWith(ctx, main);
      picture(ctx, [icon[0], icon[1], icon[1]], 88, 86, 196);
    },
  }),
};

/** 그림이 배치까지 정하는 것 */
const ICON_WHOLES: Record<string, Build> = {
  둥근도장(parts) {
    const count = length(parts.name);
    if (count < 4 || count > 14) return null;
    const size = 380;
    const c = size / 2;
    const radius = 137;
    const font = fontOf(parts.face, 50);
    const letters = Array.from(parts.name).map((char) => ({ char, glyph: char === ' ' ? null : ink(char, font), w: 0 }));
    const h = Math.max(...letters.map((row) => row.glyph?.h ?? 0));
    letters.forEach((row) => {
      row.w = (row.glyph?.w ?? 16) + 9;
    });
    const total = letters.reduce((sum, row) => sum + row.w, 0);
    // 글자가 원을 너무 많이 감으면 읽기 어렵습니다
    const spread = Math.min(1.2, (Math.PI * radius * 1.25) / total);
    return {
      w: size,
      h: size,
      draw(ctx, paint) {
        paintWith(ctx, paint.main);
        ctx.lineWidth = 8;
        circle(ctx, c, c, c - 4);
        ctx.stroke();
        let at = (-total * spread) / 2;
        const baseline = ink('가', font);
        letters.forEach(({ glyph, w }) => {
          const turn = (at + (w * spread) / 2) / radius;
          at += w * spread;
          if (!glyph) return;
          ctx.save();
          ctx.translate(c, c);
          ctx.rotate(turn);
          centered(ctx, glyph, 0, -radius + (Math.max(baseline.h, h) - glyph.h) * 0.15);
          ctx.restore();
        });
        picture(ctx, parts.icon, c, c + 14, 172, paint);
        paintWith(ctx, paint.accent);
        const used = (total * spread) / 2 / radius;
        const from = Math.PI / 2 - (Math.PI - used - 0.32);
        if (from < Math.PI / 2 - 0.15) {
          ctx.lineWidth = 8;
          ctx.beginPath();
          ctx.arc(c, c, radius, from, Math.PI - from);
          ctx.stroke();
        }
      },
    };
  },
  줄사이그림(parts) {
    const text = title(parts, 92, { spacing: 8 });
    const w = Math.max(text.w + 40, 300);
    const icon = 96;
    const h = icon + 24 + text.h + 40;
    return {
      w,
      h,
      draw(ctx, paint) {
        const side = (w - icon) / 2 - 20;
        paintWith(ctx, paint.accent);
        ctx.fillRect(0, icon / 2 - 3.5, side, 7);
        ctx.fillRect(w - side, icon / 2 - 3.5, side, 7);
        ctx.fillRect(0, h - 7, w, 7);
        paintWith(ctx, paint.main);
        picture(ctx, parts.icon, w / 2, icon / 2, 108);
        text.draw(ctx, (w - text.w) / 2, icon + 14);
      },
    };
  },
  간판(parts) {
    const text = title(parts, 88, { wrap: 6, align: 'left' });
    const h = Math.max(text.h + 64, 150);
    const left = 160;
    const w = left + text.w + 84;
    return {
      w,
      h,
      draw(ctx, { main, accent }) {
        paintWith(ctx, main);
        ctx.lineWidth = 9;
        box(ctx, 4.5, 4.5, w - 9, h - 9, [22, 22, 22, 22]);
        ctx.stroke();
        paintWith(ctx, accent);
        box(ctx, 0, 0, left, h, [26, 0, 0, 26]);
        ctx.fill();
        cut(ctx, () => picture(ctx, parts.icon, left / 2, h / 2, 122));
        paintWith(ctx, main);
        text.draw(ctx, left + 40, (h - text.h) / 2);
      },
    };
  },
};

/* ───────── 고르기 ───────── */

/** 상호마다 늘 같은 순서가 나오는 섞기 */
function shuffler(seed: string) {
  let state = 2166136261;
  for (const char of seed) state = Math.imul(state ^ (char.codePointAt(0) ?? 0), 16777619) >>> 0;
  const random = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return <T,>(rows: readonly T[]): T[] => {
    const next = [...rows];
    for (let i = next.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      [next[i], next[j]] = [next[j], next[i]];
    }
    return next;
  };
}

/** (주)·주식회사처럼 로고에 잘 안 쓰는 말은 빼고 공백을 정리합니다. */
export function cleanLogoName(value: string): string {
  return Array.from(
    value
      // 한글 자판은 李·金 같은 한자를 모양만 같은 다른 글자로 넣을 때가 있어 하나로 맞춥니다
      .normalize('NFC')
      .replace(/㈜|\(주\)|\(유\)|주식회사|유한회사/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  )
    .slice(0, LOGO_MAKER.nameMax)
    .join('')
    .trim();
}

function initialsOf(name: string): Pick<Parts, 'initial' | 'pair'> {
  const words = name
    .split(' ')
    .map((word) => Array.from(word).filter((char) => /[\p{L}\p{N}]/u.test(char)))
    .filter((word) => word.length);
  const latin = words.length > 1 && words.slice(0, 2).every((word) => /[a-z]/i.test(word[0]));
  const chars = words.flat();
  const pair = (latin ? [words[0][0], words[1][0]] : chars.slice(0, 2)).map((char) => char.toUpperCase());
  return { initial: pair[0] ?? '', pair };
}

/** 적은 업종을 먼저, 없으면 상호에서 업종을 찾습니다. */
export function findTrade(industry: string, name: string): string | null {
  const find = (value: string) => LOGO_TRADES.find((row) => row.words.test(value))?.id ?? null;
  return find(industry) ?? find(name);
}

/** 상호로 만든 로고 9개 — 3개마다 글자만 / 첫 글자 / 업종 그림. 이름에 글자가 없으면 빈 목록. */
export async function makeLogos(rawName: string, tradeId: string | null): Promise<Logo[]> {
  const name = cleanLogoName(rawName);
  const { initial, pair } = initialsOf(name);
  if (!initial) return [];
  const [{ LOGO_ICONS }] = await Promise.all([import('./logo-icons'), import('./logo-fonts')]);
  const loaded = await loadFaces(name + pair.join(''));
  const shuffle = shuffler(name);

  const trade = LOGO_TRADES.find((row) => row.id === tradeId);
  const icons = trade ? trade.icons.slice(0, 3) : shuffle(LOGO_ANY_ICONS).slice(0, 3);
  // 붓글씨·손글씨는 큰 글자에만 어울려 '글자만'에서만 씁니다.
  const bold = loaded.filter((face) => !THIN_FACES.includes(face));
  const wordFaces = shuffle(loaded);
  const faceAt = (list: Face[], index: number) => list[index % list.length];
  const boldOrder = shuffle(bold);

  const parts = (face: Face, icon = 0): Parts => ({ name, face, initial, pair, icon: LOGO_ICONS[icons[icon]] });

  const words: Logo[] = [];
  for (const id of shuffle(Object.keys(WORDS))) {
    if (words.length === LOGO_MAKER.rounds) break;
    let face = faceAt(wordFaces, words.length);
    // 칸마다 한 글자씩 넣거나 속을 뚫는 모양은 붓글씨·손글씨가 너무 가늡니다
    if (THIN_FACES.includes(face) && /이름표|글자칸|도장|빗금판/.test(id)) face = faceAt(boldOrder, words.length);
    const drawing = WORDS[id](parts(face));
    if (drawing) words.push({ id: `글자-${id}`, kind: 'word', drawing });
  }

  const layouts = shuffle<Layout>(['beside', 'above', 'divided']);
  const initials: Logo[] = shuffle(Object.keys(INITIALS))
    .slice(0, LOGO_MAKER.rounds)
    .map((id, index) => {
      const own = parts(faceAt(boldOrder, index));
      return { id: `첫글자-${id}`, kind: 'initial', drawing: lockup(INITIALS[id](own), own, layouts[index]) };
    });

  // 그림 로고는 옆에 나오는 첫 글자 로고와 다른 배치로
  const buildPicture = (id: string, index: number): Drawing | null => {
    const own = parts(faceAt(boldOrder, index + LOGO_MAKER.rounds), index);
    return id in ICON_WHOLES ? ICON_WHOLES[id](own) : lockup(ICON_MARKS[id](own), own, layouts[(index + 1) % layouts.length]);
  };
  const wholes = shuffle(Object.keys(ICON_WHOLES).filter((id) => buildPicture(id, 0)));
  const marks = shuffle(Object.keys(ICON_MARKS));
  // 배치까지 다른 틀 하나 + 기호로 쓰는 틀 둘
  const pictures: Logo[] = shuffle([wholes[0], marks[0], marks[1]]).map((id, index) => ({
    // 업종을 바꿔도 앞의 그림과 구별되게
    id: `그림-${icons[index]}-${id}`,
    kind: 'icon',
    drawing: buildPicture(id, index) as Drawing,
  }));

  return words.flatMap((word, index) => [word, initials[index], pictures[index]]);
}

/** 밖에서 받은 그림(AI가 그린 로고)에 상호를 진짜 글꼴로 붙입니다 */
export function pictureLogo(id: string, mark: Mark, name: string, face: Face, layout: 'beside' | 'above'): Logo {
  return { id, kind: 'icon', drawing: lockup(mark, { name, face }, layout) };
}

/** 긴 변이 longPx인 투명 배경 그림 */
export function renderLogo({ drawing }: Logo, color: LogoColor, longPx: number): HTMLCanvasElement {
  const scale = (longPx - 4) / Math.max(drawing.w, drawing.h);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(drawing.w * scale) + 4;
  canvas.height = Math.ceil(drawing.h * scale) + 4;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('이 브라우저에서는 로고를 만들 수 없어요.');
  ctx.translate(2, 2);
  ctx.scale(scale, scale);
  drawing.draw(ctx, color);
  return canvas;
}

/** 올린 로고와 똑같이 쓰는 PNG 파일 */
export async function logoFile(logo: Logo, name: string, color: LogoColor): Promise<File> {
  const canvas = renderLogo(logo, color, LOGO_MAKER.outputPx);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('로고를 만들지 못했어요. 다시 눌러 주세요.');
  const safe = cleanLogoName(name).replace(/[\\/:*?"<>|]/g, '').trim() || '상호';
  return new File([blob], `만든로고_${safe}.png`, { type: 'image/png' });
}
