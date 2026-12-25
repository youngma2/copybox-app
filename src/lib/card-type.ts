/**
 * 명함 글자 모양 — 글꼴 파일에서 글자 외곽선을 직접 꺼냅니다.
 * 화면과 인쇄 PDF가 같은 외곽선을 써서 자리와 모양이 똑같고, PDF 글자는 처음부터 아웃라인입니다.
 * 글꼴은 글자 조각 단위(약 10KB)로 쓰는 것만 받습니다.
 */
import { parse, type Font, type Glyph } from 'opentype.js';
import gothicRanges from '@fontsource/noto-sans-kr/unicode.json';
import myeongjoRanges from '@fontsource/noto-serif-kr/unicode.json';
import heavyRanges from '@fontsource/black-han-sans/unicode.json';
import roundRanges from '@fontsource/jua/unicode.json';
import modernRanges from '@fontsource/gugi/unicode.json';
import signRanges from '@fontsource/yeon-sung/unicode.json';
import handRanges from '@fontsource/gaegu/unicode.json';
import brushRanges from '@fontsource/nanum-brush-script/unicode.json';
import brushHanjaRanges from '@fontsource/yuji-syuku/unicode.json';
import playfairRanges from '@fontsource/playfair-display/unicode.json';
import cinzelRanges from '@fontsource/cinzel/unicode.json';
import bebasRanges from '@fontsource/bebas-neue/unicode.json';
import antonRanges from '@fontsource/anton/unicode.json';
import josefinRanges from '@fontsource/josefin-sans/unicode.json';
import pacificoRanges from '@fontsource/pacifico/unicode.json';
import { CARD_FONTS, type CardFont, type CardFontSpec } from '../config/card-design';
import { LINE_HEIGHT, ptToMm, type Box, type TextItem } from './card-design';

const FILES = import.meta.glob<string>(
  [
    '/node_modules/@fontsource/{noto-sans-kr,noto-serif-kr,gaegu,playfair-display,cinzel,josefin-sans}/files/*-{400,700}-normal.woff',
    '/node_modules/@fontsource/{black-han-sans,jua,gugi,yeon-sung,nanum-brush-script,yuji-syuku,bebas-neue,anton,pacifico}/files/*-400-normal.woff',
    '!**/*-{korean,japanese}-*',
    '!**/*-{cyrillic,cyrillic-ext,vietnamese}-*',
  ],
  { eager: true, query: '?url', import: 'default' },
);

const RANGES: Record<CardFont, Record<string, string>> = {
  gothic: gothicRanges,
  myeongjo: myeongjoRanges,
  heavy: heavyRanges,
  round: roundRanges,
  modern: modernRanges,
  sign: signRanges,
  hand: handRanges,
  brush: brushRanges,
  brushHanja: brushHanjaRanges,
  playfair: playfairRanges,
  cinzel: cinzelRanges,
  bebas: bebasRanges,
  anton: antonRanges,
  josefin: josefinRanges,
  pacifico: pacificoRanges,
};

/** 외곽선을 만들 때의 글자 크기 — 화면·PDF에서 필요한 크기로 줄이고 늘립니다 */
const EM = 100;

type Subset = { name: string; ranges: [number, number][] };
const subsetCache = new Map<CardFont, Subset[]>();
function subsets(font: CardFont): Subset[] {
  let list = subsetCache.get(font);
  if (!list) {
    list = Object.entries(RANGES[font]).map(([name, value]) => ({
      name: name.replace(/[[\]]/g, ''),
      ranges: value.split(',').map((part): [number, number] => {
        const [from, to] = part.trim().replace(/^U\+/i, '').split('-');
        return [parseInt(from, 16), parseInt(to ?? from, 16)];
      }),
    }));
    subsetCache.set(font, list);
  }
  return list;
}

function weightOf(font: CardFont, bold: boolean): number {
  return bold && (CARD_FONTS[font].weights as readonly number[]).includes(700) ? 700 : 400;
}

function urlFor(font: CardFont, bold: boolean, char: string): string | null {
  const code = char.codePointAt(0) ?? 0;
  const { pkg } = CARD_FONTS[font];
  for (const subset of subsets(font)) {
    if (!subset.ranges.some(([from, to]) => code >= from && code <= to)) continue;
    const url = FILES[`/node_modules/@fontsource/${pkg}/files/${pkg}-${subset.name}-${weightOf(font, bold)}-normal.woff`];
    if (url) return url;
  }
  return null;
}

const loaded = new Map<string, Font>();
const loading = new Map<string, Promise<void>>();

function load(url: string): Promise<void> {
  let job = loading.get(url);
  if (!job) {
    job = fetch(url)
      .then((response) => {
        if (!response.ok) throw new Error(`font ${response.status}`);
        return response.arrayBuffer();
      })
      .then((buffer) => void loaded.set(url, parse(buffer)))
      .catch((error) => {
        // 다음에 다시 받아 볼 수 있게
        loading.delete(url);
        throw error;
      });
    loading.set(url, job);
  }
  return job;
}

/** 자판이 넣는 호환 한자(李 U+F9E1)와 맥에서 풀어 쓴 한글(ㅎ+ㅏ+ㄴ)을 글꼴이 아는 글자로 맞춥니다 */
const tidy = (text: string) => text.normalize('NFC');

type Found = { state: 'ready'; glyph: Glyph; unit: number } | { state: 'wait'; url: string } | { state: 'none' };

/** 고른 글꼴에서 찾고, 없으면 대신 쓸 글꼴에서 차례로 찾습니다. */
function findGlyph(font: CardFont, bold: boolean, char: string): Found {
  const spec: CardFontSpec = CARD_FONTS[font];
  for (const name of [font, ...(spec.instead as CardFont[])]) {
    const url = urlFor(name, bold || (name !== font && spec.heavy === true), char);
    if (!url) continue;
    const file = loaded.get(url);
    if (!file) return { state: 'wait', url };
    const glyph = file.charToGlyph(char);
    if (glyph.index !== 0) return { state: 'ready', glyph, unit: EM / file.unitsPerEm };
  }
  return { state: 'none' };
}

export type GlyphNeed = Pick<TextItem, 'font' | 'bold' | 'text'>;

/** 필요한 글자 조각을 모두 받습니다. 받아 보니 없는 글자는 대신 쓸 글꼴을 이어서 받습니다. */
export async function loadGlyphs(needs: GlyphNeed[]): Promise<void> {
  for (;;) {
    const urls = new Set<string>();
    needs.forEach((row) =>
      new Set(tidy(row.text).replace(/\s/g, '')).forEach((char) => {
        const found = findGlyph(row.font, row.bold, char);
        if (found.state === 'wait') urls.add(found.url);
      }),
    );
    if (urls.size === 0) return;
    await Promise.all([...urls].map(load));
  }
}

/** 글자 크기 100 기준 외곽선. 원점은 align 쪽 끝·첫 줄 밑선, 아래가 + */
export interface Shape {
  d: string;
  ink: Box;
  /** 자리 맞춤·손가락 잡기에 쓰는 줄 전체 상자 */
  frame: Box;
  missing: string[];
}

const shapes = new Map<string, Shape>();
const round = (value: number) => Math.round(value * 100) / 100;

type Style = Pick<TextItem, 'font' | 'bold' | 'text' | 'spacing' | 'align'>;

/** 글자 조각을 아직 다 못 받았으면 null */
export function shapeText({ font, bold, text, spacing, align }: Style): Shape | null {
  const key = JSON.stringify([font, bold, text, spacing, align]);
  const cached = shapes.get(key);
  if (cached) return cached;

  const ink: Box = { l: Infinity, t: Infinity, r: -Infinity, b: -Infinity };
  const frame: Box = { l: 0, t: -EM * 0.8, r: 0, b: 0 };
  const missing: string[] = [];
  let d = '';
  const rows = tidy(text).split('\n');
  for (const [index, row] of rows.entries()) {
    const chars = Array.from(row);
    const placed = [];
    let pen = 0;
    for (const [at, char] of chars.entries()) {
      const tail = at < chars.length - 1 ? spacing * EM : 0;
      if (/\s/.test(char)) {
        pen += EM * 0.27 + tail;
        continue;
      }
      const found = findGlyph(font, bold, char);
      if (found.state === 'wait') return null;
      if (found.state === 'none') {
        if (!missing.includes(char)) missing.push(char);
        pen += EM * 0.6 + tail;
        continue;
      }
      placed.push({ glyph: found.glyph, x: pen });
      pen += (found.glyph.advanceWidth ?? EM) * found.unit + tail;
    }
    const left = align === 'left' ? 0 : align === 'right' ? -pen : -pen / 2;
    const base = index * EM * LINE_HEIGHT;
    frame.l = Math.min(frame.l, left);
    frame.r = Math.max(frame.r, left + pen);
    frame.b = base;
    placed.forEach(({ glyph, x }) => {
      const path = glyph.getPath(left + x, base, EM);
      if (path.commands.length === 0) return;
      const box = path.getBoundingBox();
      ink.l = Math.min(ink.l, box.x1);
      ink.r = Math.max(ink.r, box.x2);
      ink.t = Math.min(ink.t, box.y1);
      ink.b = Math.max(ink.b, box.y2);
      path.commands.forEach((step) => {
        if (step.type === 'Z') d += 'Z';
        else if (step.type === 'Q') d += `Q${round(step.x1)} ${round(step.y1)} ${round(step.x)} ${round(step.y)}`;
        else if (step.type === 'C') d += `C${round(step.x1)} ${round(step.y1)} ${round(step.x2)} ${round(step.y2)} ${round(step.x)} ${round(step.y)}`;
        else d += `${step.type}${round(step.x)} ${round(step.y)}`;
      });
    });
  }
  const shape: Shape = { d, ink: d ? ink : { l: 0, t: 0, r: 0, b: 0 }, frame, missing };
  if (shapes.size > 600) shapes.clear();
  shapes.set(key, shape);
  return shape;
}

/** 외곽선 1 단위가 몇 mm인지 */
export function shapeScale(item: Pick<TextItem, 'sizePt'>): number {
  return ptToMm(item.sizePt) / EM;
}

export function placeBox(box: Box, item: Pick<TextItem, 'sizePt' | 'x' | 'y'>): Box {
  const k = shapeScale(item);
  return { l: item.x + box.l * k, t: item.y + box.t * k, r: item.x + box.r * k, b: item.y + box.b * k };
}
