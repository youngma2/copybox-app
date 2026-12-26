import { ITEM_MAX } from '../config/card-design';
import { colorOf, isMovable, logoBox, luminance, ptToMm, LINE_HEIGHT, type Box, type CardDesign, type CardItem, type CardLogo, type CardSide, type ColorRef, type FieldText, type SideKey, type TextItem } from './card-design';
import { roughWidth, wrap } from './card-templates';

/** 고친 명함에도 꼭 있어야 하는 등록번호 — 인쇄할 면에 없으면 앞면의 빈자리에 넣습니다 (어떤 업종인지는 config/license.ts) */

const ADDED = 'license-front';
/** 명함 가장자리에서 띄우는 거리 */
const EDGE = 4;
const GAP = 0.6;

const digits = (text: string) => text.replace(/\D/g, '');

function says(side: CardSide, license: string): boolean {
  return side.items.some((item) => item.kind === 'text' && (item.field === 'license' || item.text.includes('등록')) && digits(item.text).includes(digits(license)));
}

const licenseOf = (fields: FieldText[]) => fields.find((row) => row.key === 'license')?.text;

/** 등록번호를 적어야 하는데 인쇄할 면 어디에도 없는지 */
export function licenseMissing(design: CardDesign, fields: FieldText[], sides: SideKey[]): boolean {
  const license = licenseOf(fields);
  return license !== undefined && !sides.some((key) => says(design[key], license));
}

const crosses = (a: Box, b: Box, gap: number) => a.l < b.r + gap && b.l < a.r + gap && a.t < b.b + gap && b.t < a.b + gap;
const holds = (out: Box, box: Box) => out.l <= box.l - 0.5 && out.t <= box.t - 0.5 && out.r >= box.r + 0.5 && out.b >= box.b + 0.5;

/** 글자가 차지하는 자리 (어림) */
function textBox({ text, x, y, sizePt, spacing, align, font }: TextItem): Box {
  const lines = text.split('\n');
  const size = ptToMm(sizePt);
  const w = Math.max(...lines.map((row) => roughWidth(row, spacing, font))) * size;
  const l = align === 'left' ? x : align === 'right' ? x - w : x - w / 2;
  return { l, t: y - size * 0.85, r: l + w, b: y + (lines.length - 1) * size * LINE_HEIGHT + size * 0.2 };
}

function boxOf(item: CardItem, logo: CardLogo | null): Box | null {
  if (item.kind === 'text') return textBox(item);
  if (item.kind === 'logo') return logo && logoBox(item, logo);
  return { l: item.x, t: item.y, r: item.x + item.w, b: item.y + item.h };
}

/** 이 자리에 놓을 수 있으면 글자 색, 다른 것과 겹치면 null */
function colorAt(box: Box, design: CardDesign, logo: CardLogo | null, overArt: boolean): ColorRef | null {
  let color: ColorRef = 'text';
  for (const item of design.front.items) {
    // 명함 전체에 깔린 옅은 무늬는 바탕으로 봅니다
    if (item.kind === 'shape' && item.w * item.h > design.widthMm * design.heightMm * 0.8 && (overArt || item.color === 'soft')) continue;
    const other = boxOf(item, logo);
    if (!other) continue;
    if (item.kind === 'rect' && holds(other, box)) color = item.color === 'accent' ? 'onAccent' : luminance(colorOf(item.color, design, design.front)) > 0.3 ? '#1E1E1E' : '#FFFFFF';
    else if (crosses(box, other, isMovable(item) ? GAP : 0.3)) return null;
  }
  return color;
}

/** 빈자리를 아래쪽 가운데부터 찾습니다. 자리가 없으면 맨 아래에 놓고, 겹친다고 편집 화면이 알려 줍니다 */
function place(text: string, design: CardDesign, logo: CardLogo | null): TextItem {
  const { widthMm: w, heightMm: h } = design;
  const make = (sizePt: number, align: TextItem['align'], y: number, max: number, color: ColorRef = 'text'): TextItem => {
    const lines = wrap(text, max / ptToMm(sizePt));
    return { kind: 'text', id: ADDED, field: 'license', text: lines, font: 'gothic', bold: true, sizePt, spacing: 0, color, align, x: align === 'center' ? w / 2 : align === 'left' ? EDGE : w - EDGE, y: y - (lines.split('\n').length - 1) * ptToMm(sizePt) * LINE_HEIGHT };
  };
  // 진한 무늬가 전체에 깔렸으면 무늬가 몰린 오른쪽은 피합니다
  for (const overArt of [false, true]) {
    for (const max of [w - EDGE * 2, w * 0.45]) {
      for (const sizePt of [6.5, 5.5]) {
        for (let y = h - EDGE; y > EDGE + 2; y -= 0.5) {
          for (const align of overArt ? (['center', 'left'] as const) : (['center', 'right', 'left'] as const)) {
            const item = make(sizePt, align, y, max);
            const box = textBox(item);
            if (box.t < EDGE - 0.5 || box.l < EDGE - 0.5 || box.r > w - EDGE + 0.5) continue;
            const color = colorAt(box, design, logo, overArt);
            if (color) return { ...item, color };
          }
        }
      }
    }
  }
  return make(5.5, 'center', h - EDGE, w - EDGE * 2);
}

/** 손님이 고친 명함을 주문서에 맞출 때 — 양면으로 돌아가 뒷면에 번호가 있으면 넣었던 것은 다시 뺍니다 */
export function keepLicense(design: CardDesign, fields: FieldText[], single: boolean, logo: CardLogo | null): CardDesign {
  const license = licenseOf(fields);
  const items = design.front.items.filter((item) => item.id !== ADDED);
  const bare = items.length === design.front.items.length ? design : { ...design, front: { ...design.front, items } };
  if (license === undefined || !licenseMissing(bare, fields, single ? ['front'] : ['front', 'back'])) return bare;
  // 이미 넣은 번호는 손님이 옮긴 자리 그대로
  if (says(design.front, license)) return design;
  return items.length >= ITEM_MAX ? bare : { ...bare, front: { ...bare.front, items: [...items, place(license, bare, logo)] } };
}
