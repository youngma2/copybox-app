import { M, brand, contactBlock, lastLine, logoIn, plate, put, rect, role, type CardTemplate, type Room } from './card-templates';
import { CALL_TEMPLATES } from './card-calls';
import type { CardFont } from '../config/card-design';
import { score, templateKey, type Picks } from './logo-rank';
import { ptToMm, type CardItem, type CardSide, type ColorRef } from './card-design';

/**
 * [템플릿 고르기]에 보이는 완성된 명함 디자인 — 모두 카피박스가 직접 그린 것입니다.
 * 더하려면 GALLERY 에 하나 넣습니다. 주문에 이름(id)이 남으니 한 번 쓴 id 는 바꾸지 마세요.
 */
export interface GalleryTemplate extends CardTemplate {
  /** 어울리는 업종 (LOGO_TRADES 의 id). 없으면 어디에나 어울림 */
  trades?: string[];
  /** 미리 골라 둔 색 — 첫 번째가 처음 색 */
  colors: `#${string}`[];
  /** 본래 색을 적게 쓰는 디자인 — 색을 빼는 용지에서 먼저 보입니다 */
  quiet?: true;
  /** 앞면은 전화번호, 뒷면은 아이디와 하는 일 */
  calls?: true;
}

const shape = (id: string, name: string, x: number, y: number, w: number, h: number, color: ColorRef): CardItem => ({ kind: 'shape', id, shape: name, x, y, w, h, color });
/** 업종 그림 — 업종을 모르면 비워 둡니다 */
const icon = (room: Room, id: string, x: number, y: number, size: number, color: ColorRef, line = false): CardItem[] =>
  room.icon ? [shape(id, `${line ? 'iconline' : 'icon'}-${room.icon}`, x, y, size, size, color)] : [];
/** 크게 놓는 상호. 상호를 안 적었으면 이름 */
const big = (room: Room, x: number, y: number, style: Parameters<typeof put>[4]) => {
  const key = room.text('company') ? 'company' : 'name';
  return put(key, room.text(key), x, y, style);
};
/** 이름을 상호 자리에 크게 놓았으면 두 번 쓰지 않습니다 */
const smallName = (room: Room) => (room.text('company') || room.logo ? room.text('name') : '');

/** 상호(없으면 이름) 첫 글자 — (주) 같은 말은 빼고. 로고가 있으면 넣지 않습니다 */
const initial = (room: Room, x: number, middle: number, size: number, font: CardFont, color: ColorRef): CardItem[] => {
  const first = room.logo ? undefined : Array.from((room.text('company') || room.text('name')).replace(/^\s*(\(주\)|㈜|주식회사|\(유\)|유한회사)\s*/, ''))[0];
  if (!first) return [];
  return put('', first, x, middle + ptToMm(size) * 0.36, { size, font, bold: true, align: 'center', color, width: 40 }).map((item) => ({ ...item, id: 'initial', field: undefined }));
};
/** 업종 그림, 업종을 모르면 상호 첫 글자 */
const mark = (room: Room, x: number, middle: number, size: number, color: ColorRef, line = false): CardItem[] =>
  room.icon ? icon(room, 'icon', x - size / 2, middle - size / 2, size, color, line) : initial(room, x, middle, size * 2.2, 'myeongjo', color);

const GOODS = ['bakery', 'cafe', 'food', 'bar', 'farm', 'sea', 'shop', 'flower', 'pet'];
const SOFT = ['hair', 'nail', 'beauty', 'flower', 'cafe', 'fashion', 'photo', 'care'];
const BUILD = ['build', 'interior', 'electric', 'it', 'design', 'car', 'clean', 'usedcar', 'scrap', 'demolish'];
const TRUST = ['law', 'estate', 'clinic', 'dental', 'academy', 'travel'];
const PLAY = ['academy', 'art', 'music', 'pet', 'care', 'fitness', 'bakery'];

/** 뒷면 — 포인트 색 바탕에 로고나 상호 */
function plainBack(room: Room, extra: CardItem[] = []): CardSide {
  const c = room.w / 2;
  if (room.logo) return { bg: 'paper', items: [logoIn(room.logo, c - room.w * 0.24, room.h / 2 - 8, room.w * 0.48, 16, 'center')] };
  return { bg: 'accent', items: [...extra, ...big(room, c, room.h / 2 + 2.3, { size: 17, bold: true, align: 'center', width: room.w - M * 2 })] };
}
const bigIconBack = (room: Room) => plainBack(room, icon(room, 'back-icon', room.w - 34, room.h - 34, 42, 'soft'));

export const GALLERY: GalleryTemplate[] = [
  {
    id: 'awning',
    label: '가게 차양',
    trades: GOODS,
    colors: ['#B8262C', '#1F6B45', '#D2561A', '#1B2B5E'],
    accent: '#B8262C',
    front: (room) => {
      const c = room.w / 2;
      const s = { align: 'center' as const, width: room.w - M * 2 };
      const wide = room.w + 2;
      const h = wide * 0.17;
      return {
        bg: '#FFFDF7',
        items: [
          shape('awning-b', 'awning-b', -1, -4.5, wide, h, 'soft'),
          shape('awning-a', 'awning-a', -1, -4.5, wide, h, 'accent'),
          ...(room.logo ? [logoIn(room.logo, c - 20, 13, 40, 9, 'center')] : put('company', room.text('company'), c, 21, { ...s, size: 15, font: 'round', color: 'accent' })),
          ...put('title', room.text('title'), c, 26.5, { ...s, size: 7 }),
          ...put('name', room.text('name'), c, 32, { ...s, size: 12, bold: true, spacing: 0.1 }),
          ...contactBlock(room, c, room.h - 5.5, room.h - 5.5 - 35, { ...s, size: 7 }),
        ],
      };
    },
    back: (room) => plainBack(room),
  },
  {
    id: 'slant',
    label: '비스듬한 면',
    colors: ['#1E4FD8', '#141414', '#0F6E7C', '#D2561A'],
    accent: '#1E4FD8',
    front: (room) => {
      const at = room.w * 0.6;
      const wide = room.w - at + 1;
      const size = 23;
      return {
        bg: 'paper',
        items: [
          shape('edge', 'slant-edge', at - 4, -1, wide, room.h + 2, 'soft'),
          shape('slant', 'slant', at, -1, wide, room.h + 2, 'accent'),
          ...icon(room, 'icon', room.w - size - 2.5, (room.h - size) / 2, size, 'onAccent'),
          ...brand(room, M, M - 1, 34, 9, 'left', { size: 11, bold: true, color: 'accent' }),
          ...put('title', room.text('title'), M, 21, { size: 7.5, width: 40 }),
          ...put('name', room.text('name'), M, 28, { size: 16, bold: true, spacing: 0.1, width: 42 }),
          ...contactBlock(room, M, room.h - M, room.h - M - 32, { size: 7, width: at - M + 2 }),
        ],
      };
    },
    back: bigIconBack,
  },
  {
    id: 'arch',
    quiet: true,
    label: '둥근 창',
    trades: SOFT,
    colors: ['#C2447A', '#5E3A22', '#1F6B45', '#56358A'],
    accent: '#C2447A',
    front: (room) => {
      const w = 26;
      const left = M;
      const x = left + w + 7;
      const width = room.w - x - M;
      const c = left + w / 2;
      return {
        bg: '#FFFCFA',
        items: [
          shape('arch-back', 'arch', left + 2.5, 5, w, room.h, 'soft'),
          shape('arch', 'arch', left, 8, w, room.h, 'accent'),
          ...mark(room, c, 27, 18, 'onAccent', true),
          ...brand(room, x, 7, width, 8, 'left', { size: 10.5, color: 'accent', bold: true, font: 'myeongjo' }),
          ...put('name', room.text('name'), x, 25, { size: 14, bold: true, spacing: 0.14, font: 'myeongjo', width: width * 0.66 }),
          ...put('title', room.text('title'), room.w - M, 25, { size: 7, align: 'right', width: width * 0.32 }),
          ...contactBlock(room, x, room.h - M, room.h - M - 30, { size: 7, width }),
        ],
      };
    },
    back: bigIconBack,
  },
  {
    id: 'blueprint',
    label: '설계도',
    trades: BUILD,
    colors: ['#1B2B5E', '#0F6E7C', '#141414', '#5E3A22'],
    accent: '#1B2B5E',
    front: (room) => ({
      bg: 'accent',
      items: [
        shape('grid', 'grid', 0, 0, 90, 60, 'soft'),
        ...(room.logo ? plate(logoIn(room.logo, room.w - M - 24, M, 24, 11, 'right'), room.logo) : icon(room, 'icon', room.w - M - 15, M - 1, 15, 'onAccent', true)),
        ...put('company', room.text('company'), M, 11.5, { size: 12, bold: true, width: 48 }),
        rect('line', M, 15.5, 10, 0.6, 'onAccent'),
        ...put('name', room.text('name'), M, 28.5, { size: 15, bold: true, spacing: 0.1, width: 46 }),
        ...put('title', room.text('title'), room.w - M, 28.5, { size: 8, align: 'right', width: 30 }),
        ...contactBlock(room, M, room.h - M, room.h - M - 33, { size: 7.5, width: room.w - M * 2 }),
      ],
    }),
    back: (room) => plainBack(room, [shape('grid', 'grid', 0, 0, 90, 60, 'soft')]),
  },
  {
    id: 'frame',
    quiet: true,
    label: '얇은 테두리',
    trades: TRUST,
    colors: ['#1F6B45', '#1B2B5E', '#5E3A22', '#141414'],
    accent: '#1F6B45',
    front: (room) => {
      const c = room.w / 2;
      const s = { align: 'center' as const, width: room.w - 18, font: 'myeongjo' as const };
      const border = (id: string, at: number, line: number) => [
        rect(`${id}-t`, at, at, room.w - at * 2, line, 'accent'),
        rect(`${id}-b`, at, room.h - at - line, room.w - at * 2, line, 'accent'),
        rect(`${id}-l`, at, at, line, room.h - at * 2, 'accent'),
        rect(`${id}-r`, room.w - at - line, at, line, room.h - at * 2, 'accent'),
      ];
      return {
        bg: '#FBF6EA',
        items: [
          ...border('outer', 3, 0.5),
          ...border('inner', 4.2, 0.15),
          ...brand(room, c - 24, 7.5, 48, 8, 'center', { size: 10.5, bold: true, color: 'accent', font: 'myeongjo' }),
          ...put('name', room.text('name'), c, 24.5, { ...s, size: 15, bold: true, spacing: 0.25 }),
          ...put('title', room.text('title'), c, 29, { ...s, down: true, size: 7 }),
          ...contactBlock(room, c, room.h - 8, room.h - 8 - 33, { ...s, size: 7 }),
        ],
      };
    },
    back: (room) => plainBack(room),
  },
  {
    id: 'bubbles',
    label: '알록달록 방울',
    trades: PLAY,
    colors: ['#D2561A', '#1E4FD8', '#C2447A', '#1F6B45'],
    accent: '#D2561A',
    front: (room) => ({
      bg: 'paper',
      items: [
        shape('drops-a', 'drops-a', -1, -1, room.w + 2, room.h + 2, 'accent'),
        shape('drops-b', 'drops-b', -1, -1, room.w + 2, room.h + 2, '#F5BE41'),
        ...(room.logo ? [logoIn(room.logo, M + 5, 7, 32, 11)] : icon(room, 'icon', M + 5, 6.5, 11, 'accent')),
        ...put('company', room.text('company'), room.icon && !room.logo ? M + 19 : M + 5, room.logo ? 23 : 14, { size: room.logo ? 9 : 13, font: 'round', color: 'accent', width: 44 }),
        ...put('name', room.text('name'), M + 5, 31, { size: 14, font: 'round', spacing: 0.06, width: 30 }),
        ...put('title', room.text('title'), M + 5 + 27, 31, { size: 8, font: 'round', width: 26 }),
        ...contactBlock(room, M + 5, room.h - M, room.h - M - 34, { size: 7, width: 50 }),
      ],
    }),
    back: (room) => plainBack(room, [shape('drops-a', 'drops-a', -1, -1, room.w + 2, room.h + 2, 'soft')]),
  },
  {
    id: 'poster',
    quiet: true,
    label: '큰 상호',
    colors: ['#141414', '#B8262C', '#1E4FD8', '#56358A'],
    accent: '#141414',
    front: (room) => {
      const under = room.h * 0.5;
      return {
        bg: 'paper',
        items: [
          ...(room.logo ? [logoIn(room.logo, M, M, room.w - M * 2, 17)] : big(room, M, 20, { size: 31, font: 'heavy', color: 'accent', width: (room.w - M * 2) * 0.94 })),
          rect('line', M, under, room.w - M * 2, 0.7, 'accent'),
          ...put('name', smallName(room), M, under + 8, { size: 13, bold: true, width: 28 }),
          ...put('title', room.text('title'), M, under + 12.5, { down: true, size: 7, width: 28 }),
          ...contactBlock(room, room.w - M, room.h - M, room.h - M - under - 4, { size: 7.5, align: 'right', width: 46 }),
        ],
      };
    },
    back: (room) => plainBack(room),
  },
  {
    id: 'wave',
    label: '물결',
    colors: ['#0F6E7C', '#1E4FD8', '#56358A', '#1F6B45'],
    accent: '#0F6E7C',
    front: (room) => {
      const top = room.h - 17;
      const long = room.contacts.filter((row) => row.key === 'address');
      const rest = room.contacts.filter((row) => row.key !== 'address');
      const under = put('title', room.text('title'), M, 26, { down: true, size: 7.5, width: 36 });
      return {
        bg: 'paper',
        items: [
          shape('wave-back', 'wave-back', -1, top - 5, room.w + 2, 24, 'soft'),
          shape('wave', 'wave-front', -1, top, room.w + 2, 19, 'accent'),
          ...brand(room, room.w - M - 36, M - 1, 36, 9, 'right', { size: 11, bold: true, color: 'accent' }),
          ...put('name', room.text('name'), M, 21, { size: 17, bold: true, spacing: 0.1, width: 38 }),
          ...under,
          ...contactBlock(room, room.w - M, 28.5, 12, { size: 7.5, align: 'right', width: 40 }, rest),
          ...contactBlock(room, M, room.h - 4.5, 4, { size: 7, color: 'onAccent', width: room.w - M * 2 }, long),
        ],
      };
    },
    back: (room) => plainBack(room, [shape('wave-back', 'wave-back', -1, room.h - 20, room.w + 2, 21, 'soft')]),
  },
  {
    id: 'sign',
    label: '동그란 간판',
    trades: [...GOODS, 'hair', 'fashion', 'music'],
    colors: ['#5E3A22', '#1F6B45', '#141414', '#B8262C'],
    accent: '#5E3A22',
    front: (room) => {
      const r = 15;
      const c = M + r;
      const mid = room.h / 2;
      const x = c + r + 6;
      const width = room.w - x - M;
      const under = put('title', room.text('title'), x, 25.5, { down: true, size: 7, width });
      return {
        bg: 'accent',
        items: [
          shape('ring', 'disc', c - r, mid - r, r * 2, r * 2, 'soft'),
          shape('disc', 'disc', c - r + 1.4, mid - r + 1.4, (r - 1.4) * 2, (r - 1.4) * 2, 'paper'),
          ...(room.logo
            ? [logoIn(room.logo, c - 9.5, mid - 7, 19, 14, 'center')]
            : mark(room, c, mid, 16, 'accent')),
          ...put('company', room.text('company'), x, 12.5, { size: 13, font: 'sign', width }),
          ...put('name', room.text('name'), x, 21.5, { size: 12, bold: true, spacing: 0.1, width }),
          ...under,
          ...contactBlock(room, x, room.h - M, room.h - M - Math.max(29, ...under.map((item) => lastLine(item) + 2)), { size: 7, width }),
        ],
      };
    },
    back: bigIconBack,
  },
  {
    id: 'seal',
    quiet: true,
    label: '붓글씨와 도장',
    trades: ['food', 'bar', 'cafe', 'art', 'farm', 'clinic', 'fashion'],
    colors: ['#B8262C', '#1B2B5E', '#5E3A22', '#1F6B45'],
    accent: '#B8262C',
    front: (room) => {
      const end = room.w - M;
      const seal = initial(room, end - 4.5, 14, 17, 'myeongjo', 'onAccent');
      return {
        bg: '#F8F3E8',
        items: [
          ...(room.logo ? [logoIn(room.logo, M, 8, 40, 15)] : big(room, M, 20, { size: 27, font: 'brush', width: 60 })),
          ...(seal.length > 0 ? [rect('seal', end - 9, 9.5, 9, 9, 'accent'), ...seal] : []),
          ...role(room, end, 14, { size: 8, align: 'right', font: 'myeongjo', width: 32 }),
          ...put('name', smallName(room), M, room.h - 8.5, { size: 13, bold: true, spacing: 0.2, font: 'myeongjo', width: 26 }),
          ...put('title', room.text('title'), M, room.h - 16, { size: 7, font: 'myeongjo', width: 26 }),
          ...contactBlock(room, end, room.h - 8.5, 17, { size: 7, align: 'right', font: 'myeongjo', width: 48 }),
        ],
      };
    },
    back: (room) => plainBack(room),
  },
  {
    id: 'talldoor',
    label: '세로 그림',
    tall: true,
    colors: ['#1F6B45', '#C2447A', '#1B2B5E', '#D2561A'],
    accent: '#1F6B45',
    front: (room) => {
      const c = room.w / 2;
      const s = { align: 'center' as const, width: room.w - 10 };
      return {
        bg: 'soft',
        items: [
          shape('arch', 'arch', 5, 24, room.w - 10, room.h, 'paper'),
          ...(room.logo ? [logoIn(room.logo, 8, 7, room.w - 16, 12, 'center')] : put('company', room.text('company'), c, 15.5, { ...s, size: 13, bold: true, color: 'accent' })),
          ...icon(room, 'icon', c - 7, 29.5, 14, 'accent'),
          ...put('name', room.text('name'), c, 53, { ...s, width: s.width - 6, size: 15, bold: true, spacing: 0.15 }),
          ...put('title', room.text('title'), c, 58, { ...s, width: s.width - 6, down: true, size: 7, color: 'accent' }),
          ...contactBlock(room, c, room.h - 6, room.h - 6 - 65, { ...s, width: s.width - 4, size: 6.5 }),
        ],
      };
    },
    back: bigIconBack,
  },
  ...CALL_TEMPLATES,
];

/** [템플릿 고르기]에서 처음에 보이는 수 */
export const GALLERY_FIRST = 6;

/**
 * 업종에 맞는 것 → 어디에나 어울리는 것 → 다른 업종용. 그 안에서는 많이 고른 것부터(영민님 2026-12-25).
 * 같은 자리에서는 고른 용지에 맞는 것 먼저 — 바탕을 채우는 용지는 색을 가득 쓴 것, 랑데뷰처럼 채우지 않는 용지는 색이 적은 것(영민님 2026-12-26).
 * 업종을 모르면 모두 한데 놓고 많이 고른 것부터. 처음 보이는 마지막 자리는 가장 덜 보인 것에 줍니다.
 */
export function galleryFor(trade: string | null, picks: Picks = {}, bare = false): GalleryTemplate[] {
  const rank = (row: GalleryTemplate) => (!row.trades ? 1 : trade && row.trades.includes(trade) ? 0 : 2);
  const at = (row: GalleryTemplate) => picks[templateKey(row.id)] ?? [0, 0, 0];
  const paper = (row: GalleryTemplate) => (Boolean(row.quiet) === bare || (bare && row.calls) ? 0 : 1);
  const tier = (row: GalleryTemplate) => (trade ? rank(row) : 0);
  const best = [...GALLERY].sort((a, b) => rank(a) - rank(b)).sort((a, b) => tier(a) - tier(b) || paper(a) - paper(b) || score(at(b)) - score(at(a)));
  const top = best.slice(0, GALLERY_FIRST - 1);
  const rest = best.slice(GALLERY_FIRST - 1);
  const fitting = rest.filter((row) => tier(row) < 2);
  const fresh = [...(fitting.length ? fitting : rest)].sort((a, b) => at(a)[0] - at(b)[0])[0];
  return [...top, fresh, ...rest.filter((row) => row !== fresh)];
}
