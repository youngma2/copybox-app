import type { CardSizeOption } from '../config/business-card';
import { ACCENT_COLORS, LOGO_MM, type CardFont } from '../config/card-design';
import { licenseWords } from '../config/license';
import { LOGO_TRADES, type LogoTrade } from '../config/logo-maker';
import { bareSide } from './card-sheet';
import { GALLERY, type GalleryTemplate } from './card-gallery';
import { LINE_HEIGHT, ptToMm, type Align, type CardDesign, type CardItem, type CardLogo, type CardSide, type ColorRef, type FieldText, type TextItem } from './card-design';

/** 시작할 틀 — 주문서에 적은 글자를 채워 넣습니다. 자리는 mm. 틀을 더하려면 TEMPLATES 에 한 줄 */

/** 글자가 놓이는 가장자리 여백 */
export const M = 6;

export interface Room {
  w: number;
  h: number;
  text: (key: string) => string;
  /** 연락처·이메일·주소 — 적은 것만 */
  contacts: FieldText[];
  logo: CardLogo | null;
  /** 업종 그림 이름 (card-art.ts). 업종을 모르면 null */
  icon: string | null;
  /** 업종 이름 — 전화번호가 큰 업종만, 아니면 빈 글자 */
  label: string;
  /** 하는 일 (넷까지) */
  works: string[];
  /** 하는 일을 손님이 적었는지 */
  edited: boolean;
  /** 앞면만 인쇄 */
  single: boolean;
  /** 색을 빼는 용지 */
  bare: boolean;
}

interface Style {
  size: number;
  align?: Align;
  color?: ColorRef;
  bold?: boolean;
  font?: CardFont;
  spacing?: number;
  /** 이 폭을 넘으면 글자를 줄이고, 그래도 넘으면 줄을 나눕니다 */
  width: number;
  /** 줄을 나누기 전에 여기까지 줄입니다 (pt) */
  min?: number;
  /** 줄이 나뉘면 아래로 늘립니다 (보통은 밑의 글자와 겹치지 않게 위로) */
  down?: boolean;
}

/** 글꼴을 받기 전에 어림하는 글자 폭 (글자 크기의 배수) */
export function roughWidth(text: string, spacing = 0, font: CardFont = 'gothic'): number {
  const latin = (char: string) => (font !== 'anton' ? 0.6 : char === '1' ? 0.335 : char === '-' ? 0.315 : 0.5);
  return Array.from(text).reduce((sum, char) => sum + (/\s/.test(char) ? 0.28 : /[\u0020-\u007e]/.test(char) ? latin(char) : 0.95) + spacing, 0);
}

export function wrap(text: string, max: number): string {
  const rows: string[] = [];
  text.split(' ').forEach((word) => {
    const last = rows[rows.length - 1];
    if (last !== undefined && roughWidth(`${last} ${word}`) <= max) rows[rows.length - 1] = `${last} ${word}`;
    else rows.push(word);
  });
  return rows.join('\n');
}

export function put(key: string, text: string, x: number, y: number, style: Style): TextItem[] {
  if (!text) return [];
  const { size, width, spacing = 0, align = 'left', color = 'text', bold = false, font = 'gothic', min = 6.5, down = false } = style;
  const fits = (pt: number) => roughWidth(text, spacing, font) * ptToMm(pt) <= width;
  // 올림하면 폭을 살짝 넘어 줄이 나뉩니다
  const sizePt = Math.floor(Math.max(Math.min(size, min), fits(size) ? size : width / roughWidth(text, spacing, font) / ptToMm(1)) * 2) / 2;
  const fitted = fits(sizePt) ? text : wrap(text, width / ptToMm(sizePt));
  const lift = down ? 0 : (fitted.split('\n').length - 1) * ptToMm(sizePt) * LINE_HEIGHT;
  return [{ kind: 'text', id: key, field: key, text: fitted, font, bold, sizePt, spacing, color, align, x, y: y - lift }];
}

/** 마지막 줄의 밑선 */
export const lastLine = (item: TextItem) => item.y + (item.text.split('\n').length - 1) * ptToMm(item.sizePt) * LINE_HEIGHT;

/** 연락처 묶음 — bottom 을 마지막 줄 밑선으로 위로 쌓고, 줄이 많으면 짧은 것끼리 한 줄에 둘씩 놓습니다. */
export function contactBlock(room: Room, x: number, bottom: number, height: number, style: Style, rows = room.contacts): TextItem[] {
  const { size, width, align = 'left' } = style;
  const lines: FieldText[][] = [];
  const short = (row: FieldText) => roughWidth(row.text) * ptToMm(size) < width / 2 - 1.5;
  const rowsFit = Math.max(1, Math.floor(height / (ptToMm(size) * 1.55)));
  rows.forEach((row) => {
    const last = lines[lines.length - 1];
    if (rows.length > rowsFit && last?.length === 1 && short(last[0]) && short(row)) last.push(row);
    else lines.push([row]);
  });
  const built = lines.map((line) => {
    if (line.length === 1) return put(line[0].key, line[0].text, x, 0, style);
    const at = align === 'left' ? [x, x + width / 2] : align === 'right' ? [x - width / 2, x] : [x - width / 4, x + width / 4];
    return line.flatMap((row, index) => put(row.key, row.text, at[index], 0, { ...style, width: width / 2 }));
  });
  const depth = (line: TextItem[]) => Math.max(...line.map((item) => item.text.split('\n').length)) - 1;
  const total = built.reduce((sum, line) => sum + 1 + depth(line) * (LINE_HEIGHT / 1.55), 0);
  // 그래도 좁으면 읽을 수 있는 데까지 글자를 줄여 다시 놓습니다.
  if (size > 5.5 && height / total < ptToMm(size) * 1.35) return contactBlock(room, x, bottom, height, { ...style, size: size - 0.5 }, rows);
  const step = Math.min(ptToMm(size) * 1.55, height / Math.max(1, total));
  let y = bottom;
  [...built].reverse().forEach((line) => {
    y -= depth(line) * ptToMm(line[0].sizePt) * LINE_HEIGHT;
    line.forEach((item) => (item.y = y));
    y -= step;
  });
  return built.flat();
}

/** 칸 안에 비율대로 넣은 로고 */
export function logoIn(logo: CardLogo, x: number, y: number, w: number, h: number, align: Align = 'left', id = 'logo'): CardItem {
  const width = Math.max(LOGO_MM.min, Math.min(w, (h * logo.width) / logo.height));
  const height = (width * logo.height) / logo.width;
  const left = align === 'left' ? x : align === 'right' ? x + w - width : x + (w - width) / 2;
  return { kind: 'logo', id, x: left, y: y + (h - height) / 2, w: width };
}

export const rect = (id: string, x: number, y: number, w: number, h: number, color: ColorRef): CardItem => ({ kind: 'rect', id, x, y, w, h, color });

/** 로고가 있으면 로고, 없으면 상호 */
export function brand(room: Room, x: number, y: number, w: number, h: number, align: Align, style: Omit<Style, 'width'>): CardItem[] {
  if (room.logo) return [logoIn(room.logo, x, y, w, h, align)];
  const at = align === 'left' ? x : align === 'right' ? x + w : x + w / 2;
  return put('company', room.text('company'), at, y + h / 2 + ptToMm(style.size) * 0.36, { ...style, align, width: w });
}

/** 로고 자리에 상호가 못 들어간 틀에서 직함 앞에 상호를 붙일 자리 */
export function role(room: Room, x: number, y: number, style: Style): TextItem[] {
  return room.logo ? put('company', room.text('company'), x, y, style) : [];
}

export interface CardTemplate {
  id: string;
  label: string;
  tall?: boolean;
  /** 처음 색. 없으면 남색 */
  accent?: `#${string}`;
  front: (room: Room) => CardSide;
  back?: (room: Room) => CardSide;
  /** 영문명을 적어도 영문 뒷면으로 바꾸지 않습니다 */
  calls?: true;
}

/** [직접 제작]에서 고르는 글자 자리. 완성된 디자인은 card-gallery.ts */
export const TEMPLATES: CardTemplate[] = [
  { id: 'blank', label: '빈 명함', front: () => ({ bg: 'paper', items: [] }) },
  {
    id: 'plain',
    label: '단정한 왼쪽',
    front: (room) => ({
      bg: 'paper',
      items: [
        ...brand(room, M, M - 1, 34, 9, 'left', { size: 10, bold: true, color: 'accent' }),
        ...role(room, room.w - M, M + 5, { size: 8, bold: true, align: 'right', color: 'accent', width: 38 }),
        ...put('title', room.text('title'), M, 20.5, { size: 7.5, color: 'accent', width: 50 }),
        ...put('name', room.text('name'), M, 27.5, { size: 15, bold: true, spacing: 0.12, width: 50 }),
        ...put('english', room.text('english'), room.w - M, 27.5, { size: 7, align: 'right', width: 32 }),
        ...contactBlock(room, M, room.h - M, room.h - M - 31.5, { size: 7.5, width: room.w - M * 2 }),
      ],
    }),
  },
  {
    id: 'center',
    label: '가운데',
    front: (room) => {
      const c = room.w / 2;
      const s = { align: 'center' as const, width: room.w - M * 2 };
      return {
        bg: 'paper',
        items: [
          ...brand(room, c - 20, 5, 40, 8.5, 'center', { size: 9, bold: true, color: 'accent', font: 'myeongjo' }),
          ...put('name', room.text('name'), c, 22.5, { ...s, size: 16, bold: true, spacing: 0.2, font: 'myeongjo' }),
          ...put('title', room.text('title'), c, 27.5, { ...s, down: true, size: 7.5, font: 'myeongjo' }),
          rect('line', c - 5, 30, 10, 0.3, 'accent'),
          ...contactBlock(room, c, room.h - 5.5, room.h - 5.5 - 33, { ...s, size: 7, font: 'myeongjo' }),
        ],
      };
    },
  },
  {
    id: 'side',
    label: '왼쪽 색 띠',
    front: (room) => {
      const band = 27;
      const x = band + M;
      const width = room.w - x - M;
      const under = [
        ...put('title', room.text('title'), x, 25, { down: true, size: 7.5, color: 'accent', width: width * 0.5 }),
        ...put('english', room.text('english'), room.w - M, 25, { down: true, size: 6.5, align: 'right', width: width * 0.48 }),
      ];
      const start = Math.max(29, ...under.map((item) => lastLine(item) + 1));
      return {
        bg: 'paper',
        items: [
          rect('band', -1, -1, band + 1, room.h + 2, 'accent'),
          ...put('company', room.text('company'), band / 2, room.h / 2 + 1.5, { size: 11, bold: true, align: 'center', color: 'onAccent', width: band - 7 }),
          ...(room.logo ? [logoIn(room.logo, x, 5, width, 8, 'right')] : []),
          ...put('name', room.text('name'), x, 19.5, { size: 15, bold: true, spacing: 0.12, width: width * 0.62 }),
          ...under,
          ...contactBlock(room, x, room.h - M, room.h - M - start, { size: 7, width }),
        ],
      };
    },
  },
  {
    id: 'bottom',
    label: '아래 색 띠',
    front: (room) => {
      const band = 12;
      const top = room.h - band;
      const long = room.contacts.filter((row) => row.key === 'address');
      const rest = room.contacts.filter((row) => row.key !== 'address');
      return {
        bg: 'paper',
        items: [
          rect('band', -1, top, room.w + 2, band + 1, 'accent'),
          ...brand(room, M, M - 1, 34, 9, 'left', { size: 11, bold: true, color: 'accent', font: 'heavy' }),
          ...role(room, M, 21, { size: 8, bold: true, color: 'accent', width: 38 }),
          ...put('name', room.text('name'), M, 31.5, { size: 16, bold: true, spacing: 0.08, width: 36 }),
          ...put('title', room.text('title'), M, 25.5, { size: 7.5, width: 36 }),
          ...put('english', room.text('english'), room.w - M, M + 4, { size: 6.5, align: 'right', width: 36 }),
          ...contactBlock(room, room.w - M, 31.5, 18, { size: 7.5, align: 'right', width: 38 }, rest),
          ...contactBlock(room, room.w / 2, top + band / 2 + 1, 5, { size: 7, align: 'center', color: 'onAccent', width: room.w - M * 2 }, long),
        ],
      };
    },
  },
  {
    id: 'dark',
    label: '진한 바탕',
    front: (room) => ({
      bg: 'accent',
      items: [
        ...(room.logo ? plate(logoIn(room.logo, room.w - M - 26, M, 26, 9, 'right'), room.logo) : []),
        ...put('company', room.text('company'), M, 11, { size: 9.5, bold: true, width: room.logo ? 40 : 70 }),
        ...put('name', room.text('name'), M, 26, { size: 17, spacing: 0.14, font: 'myeongjo', width: 48 }),
        ...put('title', room.text('title'), M, 19, { size: 7.5, width: 48 }),
        ...put('english', room.text('english'), room.w - M, 26, { size: 7, align: 'right', width: 30 }),
        ...contactBlock(room, M, room.h - M, room.h - M - 31.5, { size: 7.5, width: room.w - M * 2 }),
      ],
    }),
  },
  {
    id: 'split',
    label: '가운데 줄',
    front: (room) => {
      const mid = room.w * 0.42;
      const width = room.w - mid - 5 - M;
      return {
        bg: 'paper',
        items: [
          ...brand(room, M, 8, mid - M - 5, 13, 'center', { size: 10, bold: true, color: 'accent' }),
          rect('line', mid, 9, 0.35, room.h - 18, 'accent'),
          ...put('name', room.text('name'), (M + mid - 5) / 2, 31, { size: 15, bold: true, spacing: 0.12, align: 'center', width: mid - M - 5 }),
          ...put('title', room.text('title'), (M + mid - 5) / 2, 37, { down: true, size: 7.5, align: 'center', width: mid - M - 5 }),
          ...role(room, mid + 5, 14, { size: 9, bold: true, color: 'accent', width }),
          ...put('english', room.text('english'), mid + 5, room.logo ? 18.5 : 13, { down: true, size: 6.5, width }),
          ...contactBlock(room, mid + 5, room.h - 11, room.h - 11 - 21, { size: 7, width }),
        ],
      };
    },
  },
  {
    id: 'tall',
    label: '세로 가운데',
    tall: true,
    front: (room) => {
      const c = room.w / 2;
      const s = { align: 'center' as const, width: room.w - 9 };
      return {
        bg: 'paper',
        items: [
          ...brand(room, 7, 9, room.w - 14, 14, 'center', { size: 11, bold: true, color: 'accent', font: 'myeongjo' }),
          ...put('name', room.text('name'), c, 38, { ...s, size: 17, bold: true, spacing: 0.2, font: 'myeongjo' }),
          ...put('title', room.text('title'), c, 44, { ...s, down: true, size: 7.5, font: 'myeongjo' }),
          ...put('english', room.text('english'), c, 48.5, { ...s, down: true, size: 6.5, font: 'myeongjo' }),
          rect('line', c - 4, 52, 8, 0.3, 'accent'),
          ...contactBlock(room, c, room.h - 8, room.h - 8 - 57, { ...s, size: 6.5, font: 'myeongjo' }),
        ],
      };
    },
  },
  {
    id: 'tallband',
    label: '세로 색 띠',
    tall: true,
    front: (room) => {
      const band = 30;
      const width = room.w - 12;
      return {
        bg: 'paper',
        items: [
          rect('band', -1, -1, room.w + 2, band + 1, 'accent'),
          ...put('company', room.text('company'), room.w / 2, band / 2 + 1.8, { size: 13, bold: true, align: 'center', color: 'onAccent', width: room.w - 10 }),
          ...put('name', room.text('name'), M, 44, { size: 17, bold: true, spacing: 0.1, width }),
          ...put('title', room.text('title'), M, 50, { down: true, size: 7.5, color: 'accent', width: width / 2 }),
          ...put('english', room.text('english'), M, 54.5, { down: true, size: 6.5, width }),
          ...(room.logo ? [logoIn(room.logo, room.w - M - 13, 47, 13, 7, 'right')] : []),
          ...contactBlock(room, M, room.h - 7, room.h - 7 - 62, { size: 6.5, width }),
        ],
      };
    },
  },
];

/** 진한 바탕에서도 로고가 보이게 흰 판을 깝니다 */
export function plate(item: CardItem, logo: CardLogo): CardItem[] {
  if (item.kind !== 'logo') return [item];
  const h = (item.w * logo.height) / logo.width;
  return [rect(`plate-${item.id}`, item.x - 1.5, item.y - 1.5, item.w + 3, h + 3, 'paper'), item];
}

/** 뒷면 — 영문명이 있으면 영문 명함, 없으면 로고나 상호만 크게 */
function backSide(room: Room, template: CardTemplate): CardSide {
  const c = room.w / 2;
  const s = { align: 'center' as const, width: room.w - M * 2 };
  if (room.text('english')) {
    const [name, title = ''] = room.text('english').split(/\s*\/\s*/);
    const reach = room.contacts.filter((row) => row.key !== 'address');
    return {
      bg: 'paper',
      items: [
        ...(room.logo ? [logoIn(room.logo, c - 15, room.h * 0.12, 30, 9, 'center')] : []),
        ...put('', name, c, room.h * 0.48, { ...s, size: 14, bold: true }).map((item) => ({ ...item, id: 'back-name', field: undefined })),
        ...put('', title, c, room.h * 0.48 + 5.5, { ...s, down: true, size: 7.5, color: 'accent' }).map((item) => ({ ...item, id: 'back-title', field: undefined })),
        ...contactBlock({ ...room, contacts: reach }, c, room.h - M, room.h * 0.26, { ...s, size: 7 }),
      ],
    };
  }
  const bg = template.id === 'dark' ? 'paper' : 'accent';
  if (room.logo) {
    const item = logoIn(room.logo, c - room.w * 0.24, room.h / 2 - 8, room.w * 0.48, 16, 'center');
    return { bg: 'paper', items: [item] };
  }
  return { bg, items: put('company', room.text('company') || room.text('name'), c, room.h / 2 + 2.3, { ...s, size: 18, bold: true, spacing: 0.05 }) };
}

/** 아무것도 안 적었을 때 자리를 보여 주는 예시 */
const SAMPLE: FieldText[] = [
  { key: 'name', label: '이름', text: '이름' },
  { key: 'title', label: '직함', text: '직함' },
  { key: 'company', label: '회사', text: '상호' },
  { key: 'phone', label: '연락처', text: '010-0000-0000' },
];

export function templateOf(id: string): CardTemplate {
  return TEMPLATES.find((row) => row.id === id) ?? GALLERY.find((row) => row.id === id) ?? TEMPLATES[1];
}

const accentOf = (template: CardTemplate) => template.accent ?? (ACCENT_COLORS[0].hex as `#${string}`);

/** 로고 그림에는 없고 템플릿에만 있는 업종 — LOGO_TRADES 보다 먼저 봅니다 */
const CARD_TRADES: (LogoTrade & { works?: string[] })[] = [
  { id: 'driver', label: '대리운전', words: /대리 ?(운전|기사)/, icons: ['car', 'steering-wheel', 'key'], works: ['시내', '시외', '장거리', '법인'] },
  { id: 'usedcar', label: '중고차', words: licenseWords('usedcar'), icons: ['car', 'key', 'steering-wheel'], works: ['승용', '화물', '매입', '견적'] },
  { id: 'scrap', label: '폐차', words: licenseWords('scrap'), icons: ['car', 'wrench', 'truck'], works: ['승용', '화물', '오토바이', '사고차'] },
  { id: 'demolish', label: '철거', words: licenseWords('demolish'), icons: ['hammer', 'hard-hat', 'crane'], works: ['상가', '주택', '사무실', '원상복구'] },
  { id: 'moving', label: '이사', words: /이삿짐|이사 ?(센터|짐|업|서비스)|(포장|용달|일반|원룸|가정|사무실|보관) ?이사|^이사$|[가-힣]{2,}이사$/, icons: ['package', 'truck', 'house-line'], works: ['가정', '원룸', '사무실', '보관'] },
  { id: 'cargo', label: '용달', words: /용달|화물/, icons: ['truck', 'package', 'armchair'], works: ['가구', '가전', '원룸 짐', '매장 짐'] },
  ...LOGO_TRADES,
];

/** 업종에 맞춰 미리 넣는 하는 일 */
export const worksOf = (trade: string | null | undefined): string[] => CARD_TRADES.find((row) => row.id === trade)?.works ?? [];

/** 업종 칸, 없으면 상호에서 찾은 업종 */
export function tradeOf(industry: string, company: string): LogoTrade | null {
  const find = (text: string) => (text.trim() ? CARD_TRADES.find((row) => row.words.test(text)) ?? null : null);
  return find(industry) ?? find(company);
}

export function buildDesign({
  template,
  size,
  fields,
  logo,
  trade,
  keep,
  sheet = keep?.sheet ?? null,
  bare = keep?.bare ?? false,
  single = keep?.single ?? false,
  works = keep?.works,
}: {
  template: CardTemplate;
  size: CardSizeOption;
  fields: FieldText[];
  logo: CardLogo | null;
  /** 업종 (CARD_TRADES 의 id) */
  trade?: string;
  /** 틀만 바꿀 때 — 손님이 고른 색은 그대로, 안 골랐으면 새 틀의 색 */
  keep?: CardDesign | null;
  /** 화면에 보일 종이 색. 흰 종이면 null */
  sheet?: string | null;
  /** 바탕의 색을 빼는 용지 */
  bare?: boolean;
  /** 앞면만 인쇄 */
  single?: boolean;
  /** 손님이 적은 하는 일 */
  works?: string[];
}): CardDesign {
  // 이름도 회사도 안 적었으면 빈 명함이 되므로 예시를 넣고, 예시가 남아 있으면 끝낼 수 없게 합니다.
  const useSample = !fields.some((row) => row.key === 'name' || row.key === 'company');
  const all = useSample ? [...SAMPLE.filter((row) => !fields.some((own) => own.key === row.key)), ...fields] : fields;
  const texts = new Map(all.map((row) => [row.key, row.text]));
  const own = new Set(fields.map((row) => row.key));
  const found = CARD_TRADES.find((row) => row.id === trade);
  const room: Room = {
    w: template.tall ? size.heightMm : size.widthMm,
    h: template.tall ? size.widthMm : size.heightMm,
    text: (key) => texts.get(key) ?? '',
    contacts: all.filter((row) => !['name', 'title', 'company', 'english'].includes(row.key)),
    logo,
    icon: found?.icons[0] ?? null,
    label: found?.works ? found.label : '',
    works: (works ?? found?.works ?? []).map((row) => row.trim()).filter(Boolean),
    edited: works !== undefined,
    single,
    bare,
  };
  const picked = keep && keep.accent !== accentOf(templateOf(keep.template)) ? keep.accent : null;
  const mark = (side: CardSide): CardSide => ({
    ...side,
    items: side.items.map((item) => (item.kind === 'text' && item.field && !own.has(item.field.split('/')[0]) ? { ...item, sample: true } : item)),
  });
  const paint = (side: CardSide) => mark(bare ? bareSide(side, room.w, room.h) : side);
  return {
    v: 1,
    template: template.id,
    ...(GALLERY.includes(template as GalleryTemplate) ? { made: 'template' as const } : {}),
    ...(trade ? { trade } : {}),
    ...(works ? { works } : {}),
    ...(sheet ? { sheet: sheet as `#${string}` } : {}),
    ...(bare ? { bare: true as const } : {}),
    ...(single ? { single: true as const } : {}),
    widthMm: room.w,
    heightMm: room.h,
    text: keep?.text ?? '#1E1E1E',
    accent: picked ?? accentOf(template),
    front: paint(template.front(room)),
    back: paint((room.text('english') && !template.calls) || !template.back ? backSide(room, template) : template.back(room)),
  };
}
