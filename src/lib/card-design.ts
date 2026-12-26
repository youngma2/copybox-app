import { licenseText } from '../config/license';
import type { CardInfo, CardSizeOption } from '../config/business-card';
import { PROOF_PRINT_SPEC, cleanExtraContacts } from '../config/ai-proof';
import { CARD_FONTS, ITEM_MAX, LOGO_MM, LOGO_SOFT_DPI, MM_PER_PT, SAFE_MM, TEXT_MAX, TEXT_PT, type CardFont } from '../config/card-design';

/** 손님이 직접 꾸민 명함 — 자리·크기는 mm, 원점은 재단선 왼쪽 위 (docs/card-design-format.md) */

/** 'text'·'accent'·'onAccent'·'soft'(바탕에 은은하게 깔리는 포인트 색)·'tint'·'deep'(포인트 색보다 밝은·어두운 색) 는 전체 색을 따라 바뀌고, '#RRGGBB' 는 그 색 그대로입니다. */
export type ColorRef = 'text' | 'accent' | 'onAccent' | 'soft' | 'tint' | 'deep' | 'paper' | `#${string}`;
export type Align = 'left' | 'center' | 'right';

export interface TextItem {
  kind: 'text';
  id: string;
  /** 주문서에서 가져온 칸 (name, phone, extra0 …). 직접 넣은 글자는 없음 */
  field?: string;
  /** 편집 화면에서 글자를 고쳤으면 주문서 내용이 바뀌어도 따라가지 않습니다. */
  typed?: boolean;
  /** 적은 내용이 없어 넣어 둔 예시 — 남아 있으면 끝낼 수 없습니다. */
  sample?: boolean;
  text: string;
  font: CardFont;
  bold: boolean;
  sizePt: number;
  /** 글자 사이 (글자 크기의 배수) */
  spacing: number;
  color: ColorRef;
  align: Align;
  /** align 쪽 끝 */
  x: number;
  /** 첫 줄 글자 밑선 */
  y: number;
}

export interface LogoItem {
  kind: 'logo';
  id: string;
  x: number;
  y: number;
  w: number;
}

/** 틀에 딸린 색 면·선. 손님이 고르지는 못하고 틀과 색을 바꾸면 따라 바뀝니다. */
export interface RectItem {
  kind: 'rect';
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  color: ColorRef;
}

/** 템플릿에 딸린 그림 — 모양은 src/lib/card-art.ts 의 이름으로 적습니다. RectItem 처럼 손님이 고르지는 못합니다. */
export interface ShapeItem {
  kind: 'shape';
  id: string;
  shape: string;
  x: number;
  y: number;
  w: number;
  h: number;
  color: ColorRef;
}

export type CardItem = TextItem | LogoItem | RectItem | ShapeItem;
export type MovableItem = TextItem | LogoItem;

export interface CardSide {
  bg: ColorRef;
  items: CardItem[];
}

export interface CardDesign {
  v: 1;
  template: string;
  /** [템플릿 고르기]로 시작한 명함. 없으면 [직접 제작] */
  made?: 'template';
  /** 템플릿 그림을 고른 업종 (LOGO_TRADES 의 id) */
  trade?: string;
  widthMm: number;
  heightMm: number;
  text: `#${string}`;
  accent: `#${string}`;
  front: CardSide;
  back: CardSide;
  /** 손님이 손댄 뒤에는 주문서가 바뀌어도 틀부터 다시 만들지 않습니다. */
  edited?: true;
  /** 손님이 적은 '하는 일' — 없으면 업종에 맞춰 넣습니다 */
  works?: string[];
  /** 흰색이 아닌 종이의 색. 화면에서만 흰 곳에 보이고 인쇄하지 않습니다 */
  sheet?: `#${string}`;
  /** 바탕을 채워도 되는 면이 한 면뿐이거나 없는 용지. 둘 다 되면 없음 */
  fill?: 'one' | 'none';
  /** 앞면만 인쇄 */
  single?: true;
}
export type SideKey = 'front' | 'back';

/** 화면에 올린 로고 그림 */
export interface CardLogo {
  url: string;
  width: number;
  height: number;
}

export interface Box {
  l: number;
  t: number;
  r: number;
  b: number;
}

export const LINE_HEIGHT = 1.4;

export function isMovable(item: CardItem): item is MovableItem {
  return item.kind === 'text' || item.kind === 'logo';
}

// ── 색 ────────────────────────────────────────────────────────────────────────

function rgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255) as [number, number, number];
}

export function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((value) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

/** a 에 b 를 rate 만큼 섞은 색 */
function mix(a: string, b: string, rate: number): string {
  const [from, to] = [rgb(a), rgb(b)];
  return `#${from.map((value, at) => Math.round((value + (to[at] - value) * rate) * 255).toString(16).padStart(2, '0')).join('')}`;
}

function readableOn(bg: string, dark: string): string {
  return contrast(dark, bg) >= contrast('#FFFFFF', bg) ? dark : '#FFFFFF';
}

/** 전체 색을 따라가는 색은 바탕에서 읽히는 색으로 바꿔 줍니다. */
export function colorOf(ref: ColorRef, design: CardDesign, side: CardSide): string {
  const bg = side.bg === 'accent' ? design.accent : side.bg.startsWith('#') ? side.bg : '#FFFFFF';
  if (ref === 'paper') return '#FFFFFF';
  if (ref === 'tint') return mix(design.accent, '#FFFFFF', 0.24);
  if (ref === 'deep') return mix(design.accent, '#000000', 0.26);
  if (ref === 'onAccent') return readableOn(design.accent, design.text);
  if (ref === 'soft') return side.bg === 'accent' ? mix(bg, readableOn(bg, design.text), 0.14) : mix(bg, design.accent, 0.13);
  if (ref === 'text') return readableOn(bg, design.text);
  if (ref === 'accent') return side.bg === 'accent' || contrast(design.accent, bg) >= 1.8 ? design.accent : readableOn(bg, design.text);
  return ref;
}

/** 화면에 보일 색 — 잉크가 없는 흰 곳은 고른 종이 색으로 */
export function screenColor(ref: ColorRef, design: CardDesign, side: CardSide): string {
  const hex = colorOf(ref, design, side);
  return design.sheet && hex.toUpperCase() === '#FFFFFF' ? design.sheet : hex;
}

/** 화면 색 → 인쇄 4색(0~1). 회색 성분을 모두 먹(K)으로 보내 검은 글자는 K100 */
export function cmykOf(hex: string): [number, number, number, number] {
  return rgbToCmyk(...rgb(hex));
}

const MAX_INK = PROOF_PRINT_SPEC.maxInkPercent / 100;

export function rgbToCmyk(r: number, g: number, b: number): [number, number, number, number] {
  const max = Math.max(r, g, b);
  // 검정과 거의 검은 회색은 먹 하나로 — 사진 압축으로 살짝 물든 검은 글자도 여러 색이 겹쳐 번지지 않게
  if (max === 0 || (max <= 0.13 && max - Math.min(r, g, b) < 0.06)) return [0, 0, 0, 1];
  const k = 1 - max;
  const color = [1 - r / max, 1 - g / max, 1 - b / max];
  // 잉크 총량이 한도를 넘으면 뒷장에 묻어납니다. 먹은 그대로 두고 나머지를 같은 비율로 줄이면 색감이 남습니다.
  const rate = Math.min(1, (MAX_INK - k) / (color[0] + color[1] + color[2]));
  return [color[0] * rate, color[1] * rate, color[2] * rate, k];
}

// ── 주문서 글자 ───────────────────────────────────────────────────────────────

export interface FieldText {
  key: string;
  label: string;
  text: string;
}

const EXTRA_MARK = { phone: 'T', mobile: 'M', fax: 'F', email: 'E', kakao: '카톡', daangn: '당근' } as const;
const EXTRA_LABEL = { phone: '전화', mobile: '휴대폰', fax: '팩스', email: '이메일', kakao: '카톡 아이디', daangn: '당근 아이디' } as const;

/** 명함에 들어갈 글자 — 주문서에 적은 것만 */
export function fieldTexts(info: CardInfo, english: boolean): FieldText[] {
  const rows: FieldText[] = [
    { key: 'name', label: '이름', text: info.name },
    { key: 'title', label: '직함', text: info.title },
    { key: 'company', label: '회사', text: info.company },
    { key: 'english', label: '영문명', text: english ? info.englishName : '' },
    { key: 'phone', label: '연락처', text: info.phone },
    ...cleanExtraContacts(info.extraContacts).map((row, index) => ({
      key: `extra${index}`,
      label: EXTRA_LABEL[row.kind],
      text: `${EXTRA_MARK[row.kind]} ${row.value}`,
    })),
    { key: 'email', label: '이메일', text: info.email },
    { key: 'address', label: '주소', text: info.address },
    { key: 'license', label: '등록번호', text: licenseText(info.license) },
  ];
  return rows.map((row) => ({ ...row, text: row.text.trim() })).filter((row) => row.text);
}

const flat = (text: string) => text.replace(/\s+/g, ' ').trim();

/** 전화번호를 끊어 읽는 대로 나눕니다 (010 · 1234 · 5678) */
function phoneParts(text: string): string[] {
  const parts = text.split(/[^0-9]+/).filter(Boolean);
  if (parts.length > 1) return parts.length > 3 ? [...parts.slice(0, 2), parts.slice(2).join('')] : parts;
  const all = parts[0] ?? '';
  if (all.length < 9) return all.length > 4 ? [all.slice(0, -4), all.slice(-4)] : [all];
  const head = all.startsWith('02') ? 2 : 3;
  return [all.slice(0, head), all.slice(head, -4), all.slice(-4)];
}

/** 칸 하나를 나눠 쓰는 글자 — 'phone/0' 은 번호의 첫 토막, 'extra0/id' 는 '카톡' 을 뺀 아이디 */
export function fieldText(texts: Map<string, string>, field: string): string | undefined {
  const [key, part] = field.split('/');
  const text = texts.get(key);
  if (part === undefined || text === undefined) return text;
  return part === 'id' ? text.replace(/^\S+\s+/, '') : phoneParts(text)[Number(part)];
}

/** 주문서 글자가 바뀌면 손대지 않은 글자만 따라 바꿉니다. 바뀐 게 없으면 받은 것을 그대로 돌려줍니다. */
export function syncDesign(design: CardDesign, fields: FieldText[]): CardDesign {
  const texts = new Map(fields.map((row) => [row.key, row.text]));
  let changed = false;
  const side = (value: CardSide): CardSide => ({
    ...value,
    items: value.items.flatMap((item): CardItem[] => {
      if (item.kind !== 'text' || !item.field || item.typed) return [item];
      const text = fieldText(texts, item.field);
      if (text === undefined && item.sample) return [item];
      // 틀이 줄을 나눠 놓은 글자는 내용이 같으면 그대로 둡니다.
      if (text !== undefined && flat(text) === flat(item.text)) return [item];
      changed = true;
      return text === undefined ? [] : [{ ...item, text, sample: undefined }];
    }),
  });
  const next = { ...design, front: side(design.front), back: side(design.back) };
  return changed ? next : design;
}

// ── 크기·자리 ─────────────────────────────────────────────────────────────────

/** 규격이 바뀌면 자리만 비율대로 옮깁니다 (글자 크기는 그대로). 세로 명함은 세로인 채로 둡니다. */
export function resizeDesign(design: CardDesign, size: CardSizeOption): CardDesign {
  const tall = design.heightMm > design.widthMm;
  const widthMm = tall ? size.heightMm : size.widthMm;
  const heightMm = tall ? size.widthMm : size.heightMm;
  if (widthMm === design.widthMm && heightMm === design.heightMm) return design;
  const kx = widthMm / design.widthMm;
  const ky = heightMm / design.heightMm;
  const side = (value: CardSide): CardSide => ({
    ...value,
    items: value.items.map((item) =>
      !isMovable(item) ? { ...item, x: item.x * kx, y: item.y * ky, w: item.w * kx, h: item.h * ky } : { ...item, x: item.x * kx, y: item.y * ky },
    ),
  });
  return { ...design, widthMm, heightMm, front: side(design.front), back: side(design.back) };
}

export function hasLogo(design: CardDesign): boolean {
  return [design.front, design.back].some((side) => side.items.some((item) => item.kind === 'logo'));
}

export interface SnapLine {
  axis: 'x' | 'y';
  at: number;
}

/** 자석 — 가까운 가운데·안전선·다른 글자의 줄에 붙입니다. 옮길 거리와 보여 줄 선을 돌려줍니다. */
export function snapMove(box: Box, others: Box[], widthMm: number, heightMm: number, reach: number): { dx: number; dy: number; lines: SnapLine[] } {
  const nearest = (pairs: [number, number][]) => {
    let best: { shift: number; at: number } | null = null;
    pairs.forEach(([from, to]) => {
      const shift = to - from;
      if (Math.abs(shift) <= reach && (!best || Math.abs(shift) < Math.abs(best.shift) - 0.001)) best = { shift, at: to };
    });
    return best as { shift: number; at: number } | null;
  };
  const mid = (a: number, b: number) => (a + b) / 2;
  const x = nearest([
    [mid(box.l, box.r), widthMm / 2],
    [box.l, SAFE_MM],
    [box.r, widthMm - SAFE_MM],
    ...others.flatMap((row): [number, number][] => [
      [box.l, row.l],
      [box.r, row.r],
      [mid(box.l, box.r), mid(row.l, row.r)],
    ]),
  ]);
  const y = nearest([
    [mid(box.t, box.b), heightMm / 2],
    [box.t, SAFE_MM],
    [box.b, heightMm - SAFE_MM],
    ...others.flatMap((row): [number, number][] => [
      [box.b, row.b],
      [box.t, row.t],
      [mid(box.t, box.b), mid(row.t, row.b)],
    ]),
  ]);
  return {
    dx: x?.shift ?? 0,
    dy: y?.shift ?? 0,
    lines: [...(x ? [{ axis: 'x' as const, at: x.at }] : []), ...(y ? [{ axis: 'y' as const, at: y.at }] : [])],
  };
}

export function logoBox(item: LogoItem, logo: CardLogo): Box {
  return { l: item.x, t: item.y, r: item.x + item.w, b: item.y + (item.w * logo.height) / logo.width };
}

// ── 확인 ──────────────────────────────────────────────────────────────────────

export interface Problem {
  side: SideKey;
  itemId: string | null;
  /** true 면 고쳐야 끝낼 수 있고, false 면 알려만 줍니다. */
  block: boolean;
  message: string;
}

/** ink: 실제로 칠해지는 자리 / missing: 글꼴에 없는 글자 */
export type Measure = (item: MovableItem) => { ink: Box; missing: string[] } | null;

export function findProblems(design: CardDesign, sides: SideKey[], measure: Measure, logo: CardLogo | null): Problem[] {
  return sides.flatMap((key) => {
    const items = design[key].items.filter(isMovable);
    const found: Problem[] = [];
    const add = (itemId: string | null, block: boolean, message: string) => found.push({ side: key, itemId, block, message });
    if (key === 'front' && !items.some((item) => item.kind === 'text' && item.text.trim())) add(null, true, '앞면에 글자가 없어요. 글자를 넣어 주세요.');
    const inks: { item: MovableItem; ink: Box }[] = [];
    items.forEach((item) => {
      const short = item.kind === 'text' ? `‘${flat(item.text).slice(0, 12)}’` : '로고';
      if (item.kind === 'text' && item.sample) return add(item.id, true, `예시 글자 ${short}가 남아 있어요. 고치거나 빼 주세요.`);
      if (item.kind === 'logo' && !logo) return add(item.id, true, '로고 그림이 없어요. 로고를 다시 넣거나 빼 주세요.');
      const measured = measure(item);
      if (!measured) return;
      const { ink, missing } = measured;
      if (missing.length > 0) add(item.id, true, `‘${missing.join('')}’ 글자는 인쇄할 수 없어요. 다른 글자로 바꿔 주세요.`);
      if (ink.r <= ink.l) return;
      if (ink.l < 0 || ink.t < 0 || ink.r > design.widthMm || ink.b > design.heightMm) add(item.id, false, `${short} 일부가 잘려 나가요.`);
      else if (ink.l < SAFE_MM - 0.05 || ink.t < SAFE_MM - 0.05 || ink.r > design.widthMm - SAFE_MM + 0.05 || ink.b > design.heightMm - SAFE_MM + 0.05)
        add(item.id, false, `${short} 자리가 가장자리에 가까워 잘릴 수 있어요.`);
      if (item.kind === 'text' && item.sizePt < TEXT_PT.small) add(item.id, false, `${short} 글자가 작아 읽기 어려울 수 있어요.`);
      if (item.kind === 'logo' && logo && logo.width / (item.w / 25.4) < LOGO_SOFT_DPI) add(item.id, false, '로고가 흐리게 인쇄될 수 있어요. 더 작게 하거나 큰 그림으로 바꿔 주세요.');
      const under = inks.find((row) => Math.min(row.ink.r, ink.r) - Math.max(row.ink.l, ink.l) > 0.3 && Math.min(row.ink.b, ink.b) - Math.max(row.ink.t, ink.t) > 0.3);
      if (under) add(item.id, false, `${short} 자리가 ${under.item.kind === 'text' ? `‘${flat(under.item.text).slice(0, 12)}’` : '로고'}와 겹쳐요.`);
      inks.push({ item, ink });
    });
    return found;
  });
}

// ── 저장된 값 읽기 ────────────────────────────────────────────────────────────

const HEX = /^#[0-9a-f]{6}$/i;
const isColor = (value: unknown): value is ColorRef => typeof value === 'string' && (['text', 'accent', 'onAccent', 'soft', 'tint', 'deep', 'paper'].includes(value) || HEX.test(value));
const num = (value: unknown, low: number, high: number) => (typeof value === 'number' && Number.isFinite(value) ? Math.min(high, Math.max(low, value)) : null);

/** 저장된 주문에서 꺼낸 값이 이상하면 null — 다시 주문할 때 화면이 깨지지 않게 */
export function readDesign(value: unknown): CardDesign | null {
  const raw = value as CardDesign | null | undefined;
  if (!raw || raw.v !== 1 || !HEX.test(String(raw.text)) || !HEX.test(String(raw.accent))) return null;
  const widthMm = num(raw.widthMm, 40, 100);
  const heightMm = num(raw.heightMm, 40, 100);
  if (widthMm === null || heightMm === null) return null;
  const side = (input: CardSide | undefined): CardSide | null => {
    if (!input || !isColor(input.bg) || !Array.isArray(input.items)) return null;
    const items = input.items.slice(0, ITEM_MAX).flatMap((item): CardItem[] => {
      const x = num(item?.x, -100, 200);
      const y = num(item?.y, -100, 200);
      if (x === null || y === null || typeof item.id !== 'string') return [];
      if (item.kind === 'logo') {
        const w = num(item.w, LOGO_MM.min, LOGO_MM.max);
        return w === null ? [] : [{ kind: 'logo', id: item.id, x, y, w }];
      }
      if (item.kind === 'rect' || item.kind === 'shape') {
        const w = num(item.w, 0, 200);
        const h = num(item.h, 0, 200);
        if (w === null || h === null || !isColor(item.color)) return [];
        if (item.kind === 'rect') return [{ kind: 'rect', id: item.id, x, y, w, h, color: item.color }];
        return typeof item.shape === 'string' && /^[a-z0-9-]{1,40}$/.test(item.shape) ? [{ kind: 'shape', id: item.id, shape: item.shape, x, y, w, h, color: item.color }] : [];
      }
      const sizePt = num((item as TextItem).sizePt, TEXT_PT.min, TEXT_PT.max);
      if (item.kind !== 'text' || typeof item.text !== 'string' || sizePt === null || !(item.font in CARD_FONTS) || !isColor(item.color)) return [];
      return [
        {
          kind: 'text',
          id: item.id,
          field: typeof item.field === 'string' ? item.field : undefined,
          typed: item.typed === true || undefined,
          text: item.text.slice(0, TEXT_MAX),
          font: item.font,
          bold: item.bold === true,
          sizePt,
          spacing: num(item.spacing, -0.1, 1) ?? 0,
          color: item.color,
          align: item.align === 'center' || item.align === 'right' ? item.align : 'left',
          x,
          y,
        },
      ];
    });
    return { bg: input.bg, items };
  };
  const front = side(raw.front);
  const back = side(raw.back);
  if (!front || !back) return null;
  const made = raw.made === 'template' ? { made: raw.made } : {};
  const trade = typeof raw.trade === 'string' ? { trade: raw.trade.slice(0, 20) } : {};
  const works = Array.isArray(raw.works) ? { works: raw.works.filter((row) => typeof row === 'string').slice(0, 4).map((row) => row.slice(0, 12)) } : {};
  const sheet = HEX.test(String(raw.sheet)) ? { sheet: raw.sheet } : {};
  const fill = raw.fill === 'one' || raw.fill === 'none' ? { fill: raw.fill } : {};
  const single = raw.single === true ? { single: raw.single } : {};
  return { v: 1, template: String(raw.template), ...made, ...trade, ...works, ...sheet, ...fill, ...single, widthMm, heightMm, text: raw.text, accent: raw.accent, front, back, edited: true };
}

export const ptToMm = (pt: number) => pt * MM_PER_PT;
