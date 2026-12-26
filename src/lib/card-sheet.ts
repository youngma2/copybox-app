import { artOf } from './card-art';
import { colorOf, luminance, type CardDesign, type CardItem, type CardSide, type ColorRef, type SideKey } from './card-design';

/**
 * 바탕을 채우지 않는 용지(business-card.ts 의 fill: 'none')에서의 모습 — 바탕 전체나 넓은 면을 덮는 색만 걷어 종이 결이 보이게 하고, 글자·로고·선과 작은 색 조각은 남깁니다(영민님 2026-12-26).
 * 색 면은 같은 이름에 '-line' 을 붙인 선 그림(card-art-lines.ts)이 있으면 그것으로, 없으면 뺍니다.
 */

/** 이만한 작은 색 네모(이름표·도장)는 그대로 둡니다 */
const SMALL_MM2 = 120;
/** 넓게 덮지 않는 작은 색 그림 */
const SMALL_ART = /^(chip$|box-|truck-|bricks-|drops-)/;
/** 이보다 얇은 사각형은 면이 아니라 선 */
const LINE_MM = 0.9;

/** 흰 종이에서 흐릿한 색은 포인트 색으로 */
const inkOn = (color: ColorRef): ColorRef =>
  color === 'text' || color === 'accent' || color === 'deep' ? color : color.startsWith('#') && luminance(color) < 0.18 ? color : 'accent';

function bareItem(item: CardItem, side: CardSide, w: number, h: number): CardItem[] {
  if (item.kind === 'logo') return [item];
  const sealed = side.items.some((row) => row.id === 'seal');
  if (sealed && item.id === 'initial') return [item];
  // 글자 하나뿐인 뒷면은 포인트 색으로
  const alone = side.items.filter((row) => row.kind === 'text').length === 1;
  if (item.kind === 'text') return [{ ...item, color: alone ? 'accent' : inkOn(item.color) }];
  if (item.kind === 'shape') {
    // 흰색에 가까운 조각(트럭 짐칸)은 종이 색에 묻히므로 포인트 색으로
    if (SMALL_ART.test(item.shape)) return [item.color.startsWith('#') && luminance(item.color) > 0.85 ? { ...item, color: 'accent' } : item];
    if (item.shape.startsWith('icon')) return item.color === 'soft' ? [] : [{ ...item, shape: item.shape.replace(/^icon-/, 'iconline-'), color: inkOn(item.color) }];
    if (item.shape.endsWith('-line') || item.id.startsWith('mark')) return [{ ...item, color: inkOn(item.color) }];
    return item.color !== 'soft' && artOf(`${item.shape}-line`) ? [{ ...item, shape: `${item.shape}-line`, color: 'accent' }] : [];
  }
  if (Math.min(item.w, item.h) <= LINE_MM) return [{ ...item, color: 'accent' }];
  if (item.color === 'soft' || item.color === 'paper') return [];
  if (item.w * item.h <= SMALL_MM2) return [item];
  // 끝까지 깔린 띠는 안쪽 끝의 선 하나로
  const line = 0.4;
  if (item.w >= w) return [{ ...item, y: item.y > h / 3 ? item.y : item.y + item.h - line, h: line, color: 'accent', x: 0, w }];
  if (item.h >= h) return [{ ...item, x: item.x > w / 3 ? item.x : item.x + item.w - line, w: line, color: 'accent', y: 0, h }];
  return [];
}

export const bareSide = (side: CardSide, w: number, h: number): CardSide => ({ bg: 'paper', items: side.items.flatMap((item) => bareItem(item, side, w, h)) });

/** 이보다 옅은 바탕은 색만 걷어도 위의 그림과 글자가 그대로 읽힙니다 */
const PALE = 0.72;

/** 바탕 전체에 칠한 색의 진하기 (0 = 안 칠함) */
function depth(design: CardDesign, key: SideKey): number {
  const hex = colorOf(design[key].bg, design, design[key]);
  return hex.toUpperCase() === '#FFFFFF' ? 0 : 1 - luminance(hex);
}

const isPale = (design: CardDesign, key: SideKey) => 1 - depth(design, key) > PALE;

/** 한 면의 바탕을 비웁니다 — 옅은 바탕은 바탕만, 짙은 바탕은 그 위의 글자색까지 */
export function clearSide(design: CardDesign, key: SideKey): CardDesign {
  const side = design[key];
  const pale = isPale(design, key) && !side.items.some((item) => item.kind !== 'logo' && item.color === 'paper');
  return { ...design, [key]: pale ? { ...side, bg: 'paper' } : bareSide(side, design.widthMm, design.heightMm) };
}

/** 양면인데 한 면만 채워야 하는 용지에서 두 면을 모두 채웠는지 */
export const filledTwice = (design: CardDesign): boolean => design.fill === 'one' && !design.single && depth(design, 'front') > 0 && depth(design, 'back') > 0;

/** 용지에 맞춥니다. 두 면을 모두 채웠으면 앞면을 남기고, 앞면은 옅은데 뒷면이 짙은 디자인만 뒷면을 남깁니다. 바꿀 것이 없으면 받은 것을 그대로 */
export function onFill(design: CardDesign): CardDesign {
  if (filledTwice(design)) return clearSide(design, isPale(design, 'front') && !isPale(design, 'back') ? 'front' : 'back');
  if (design.fill !== 'none') return design;
  const next = { ...design, front: bareSide(design.front, design.widthMm, design.heightMm), back: bareSide(design.back, design.widthMm, design.heightMm) };
  return JSON.stringify(next) === JSON.stringify(design) ? design : next;
}
