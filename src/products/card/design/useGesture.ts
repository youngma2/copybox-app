import { useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { LOGO_MM, TEXT_PT } from '../../../config/card-design';
import { isMovable, ptToMm, snapMove, type Box, type CardDesign, type CardLogo, type MovableItem, type SideKey, type SnapLine } from '../../../lib/card-design';
import { frameOf } from './CardFace';

/** 명함 둘레에 보이는 여백 (mm) */
const PAD = 5;
const MAX_ZOOM = 5;
/** 손가락 기준 거리 (화면 px) */
const GRAB = 16;
const SNAP = 7;
const SLOP = 5;

export interface View {
  zoom: number;
  cx: number;
  cy: number;
}

type Point = { x: number; y: number };
type Action =
  | { type: 'move' | 'resize'; id: string; from: Point; screen: Point; base: CardDesign; frame: Box; started: boolean }
  | { type: 'pan'; screen: Point; view: View; started: boolean }
  | { type: 'pinch'; distance: number; anchor: Point; view: View };

const between = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

export function patchItem(design: CardDesign, side: SideKey, id: string, change: (item: MovableItem) => MovableItem): CardDesign {
  return { ...design, edited: true, [side]: { ...design[side], items: design[side].items.map((item) => (item.id === id && isMovable(item) ? change(item) : item)) } };
}

export function moveBy(item: MovableItem, dx: number, dy: number): MovableItem {
  const round = (value: number) => Math.round(value * 100) / 100;
  return { ...item, x: round(item.x + dx), y: round(item.y + dy) };
}

/** 왼쪽 위를 그대로 두고 크기를 바꿉니다 */
export function resizeTo(item: MovableItem, frame: Box, ratio: number): MovableItem {
  if (item.kind === 'logo') return { ...item, w: Math.round(between(item.w * ratio, LOGO_MM.min, LOGO_MM.max) * 10) / 10 };
  const sizePt = Math.round(between(item.sizePt * ratio, TEXT_PT.min, TEXT_PT.max) * 2) / 2;
  const width = ((frame.r - frame.l) * sizePt) / item.sizePt;
  const x = item.align === 'left' ? frame.l : item.align === 'right' ? frame.l + width : frame.l + width / 2;
  return { ...item, sizePt, x, y: frame.t + ptToMm(sizePt) * 0.8 };
}

export function viewBoxOf(design: CardDesign, view: View): string {
  const w = (design.widthMm + PAD * 2) / view.zoom;
  const h = (design.heightMm + PAD * 2) / view.zoom;
  return `${view.cx - w / 2} ${view.cy - h / 2} ${w} ${h}`;
}

export const wholeView = (design: CardDesign): View => ({ zoom: 1, cx: design.widthMm / 2, cy: design.heightMm / 2 });

/** 명함 그림 위의 손가락 — 한 손가락은 끌어 옮기기·크기, 두 손가락은 확대 */
export function useGesture({
  svg,
  design,
  side,
  logo,
  selected,
  view,
  setView,
  select,
  begin,
  change,
}: {
  svg: RefObject<SVGSVGElement>;
  design: CardDesign;
  side: SideKey;
  logo: CardLogo | null;
  selected: string | null;
  view: View;
  setView: (view: View) => void;
  select: (id: string | null) => void;
  /** 끌기 시작 — 되돌리기 한 칸 */
  begin: (before: CardDesign) => void;
  /** 끄는 동안의 모습 */
  change: (next: CardDesign) => void;
}) {
  const pointers = useRef(new Map<number, Point>());
  const action = useRef<Action | null>(null);
  const [lines, setLines] = useState<SnapLine[]>([]);
  const [dragging, setDragging] = useState(false);

  const matrix = () => svg.current?.getScreenCTM() ?? new DOMMatrix();
  const toMm = (point: Point): Point => {
    const { x, y } = new DOMPoint(point.x, point.y).matrixTransform(matrix().inverse());
    return { x, y };
  };
  const mmPerPx = () => 1 / (matrix().a || 1);

  /** 화면의 point 자리에 anchor(mm)가 오도록 */
  function viewAt(zoom: number, anchor: Point, point: Point): View {
    const box = svg.current?.getBoundingClientRect();
    if (!box || zoom <= 1.02) return wholeView(design);
    const px = (matrix().a / view.zoom) * zoom;
    return {
      zoom,
      cx: between(anchor.x - (point.x - box.left - box.width / 2) / px, 0, design.widthMm),
      cy: between(anchor.y - (point.y - box.top - box.height / 2) / px, 0, design.heightMm),
    };
  }

  function hit(at: Point): { item: MovableItem; frame: Box } | null {
    const reach = GRAB * mmPerPx();
    const found = design[side].items.filter(isMovable).flatMap((item) => {
      const frame = frameOf(item, logo);
      if (!frame) return [];
      const far = Math.hypot(Math.max(frame.l - at.x, 0, at.x - frame.r), Math.max(frame.t - at.y, 0, at.y - frame.b));
      return far <= reach ? [{ item, frame, far, area: (frame.r - frame.l) * (frame.b - frame.t) }] : [];
    });
    // 고른 것을 다시 잡으면 겹쳐 있어도 그것부터, 아니면 가장 가까운 것
    return found.find((row) => row.item.id === selected && row.far === 0) ?? found.sort((a, b) => a.far - b.far || a.area - b.area)[0] ?? null;
  }

  function stop() {
    action.current = null;
    setLines([]);
    setDragging(false);
  }

  function onPointerDown(event: ReactPointerEvent<SVGSVGElement>) {
    if (event.button !== 0) return;
    svg.current?.setPointerCapture(event.pointerId);
    const screen = { x: event.clientX, y: event.clientY };
    pointers.current.set(event.pointerId, screen);

    if (pointers.current.size === 2) {
      // 확대하려던 손가락에 글자가 밀리지 않게 끌던 것을 되돌립니다.
      const now = action.current;
      if (now && 'base' in now && now.started) change(now.base);
      stop();
      const [a, b] = [...pointers.current.values()];
      action.current = { type: 'pinch', distance: Math.hypot(a.x - b.x, a.y - b.y), anchor: toMm({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }), view };
      return;
    }
    if (pointers.current.size > 2) return;

    const from = toMm(screen);
    const current = design[side].items.find((item) => item.id === selected);
    const frame = current && isMovable(current) ? frameOf(current, logo) : null;
    if (current && frame && Math.hypot(from.x - frame.r, from.y - frame.b) <= GRAB * 1.3 * mmPerPx()) {
      const grip = (event.target as Element).closest('[data-grip]') !== null;
      // 작은 글자는 손잡이와 글자가 가까우니, 글자 안쪽을 잡으면 옮기기로 봅니다.
      if (grip || from.x > frame.r || from.y > frame.b) {
        action.current = { type: 'resize', id: current.id, from, screen, base: design, frame, started: false };
        return;
      }
    }
    const target = hit(from);
    if (target) {
      select(target.item.id);
      action.current = { type: 'move', id: target.item.id, from, screen, base: design, frame: target.frame, started: false };
    } else {
      action.current = { type: 'pan', screen, view, started: false };
    }
  }

  function onPointerMove(event: ReactPointerEvent<SVGSVGElement>) {
    if (!pointers.current.has(event.pointerId)) return;
    const screen = { x: event.clientX, y: event.clientY };
    pointers.current.set(event.pointerId, screen);
    const now = action.current;
    if (!now) return;

    if (now.type === 'pinch') {
      const [a, b] = [...pointers.current.values()];
      if (!b) return;
      const zoom = between((now.view.zoom * Math.hypot(a.x - b.x, a.y - b.y)) / Math.max(1, now.distance), 1, MAX_ZOOM);
      setView(viewAt(zoom, now.anchor, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }));
      return;
    }

    if (!now.started) {
      if (Math.hypot(screen.x - now.screen.x, screen.y - now.screen.y) < SLOP) return;
      now.started = true;
      if (now.type !== 'pan') {
        begin(now.base);
        setDragging(true);
      }
    }
    if (now.type === 'pan') {
      if (now.view.zoom > 1) {
        const k = mmPerPx();
        setView({
          ...now.view,
          cx: between(now.view.cx - (screen.x - now.screen.x) * k, 0, design.widthMm),
          cy: between(now.view.cy - (screen.y - now.screen.y) * k, 0, design.heightMm),
        });
      }
      return;
    }

    const at = toMm(screen);
    const { base, frame, from, id } = now;
    if (now.type === 'resize') {
      const size = (point: Point) => Math.max(1, point.x - frame.l + (point.y - frame.t));
      change(patchItem(base, side, id, (item) => resizeTo(item, frame, size(at) / size(from))));
      return;
    }
    // 끌어도 명함 밖으로 완전히 나가 잃어버리지는 않게
    const dx = between(at.x - from.x, 2 - frame.r, base.widthMm - 2 - frame.l);
    const dy = between(at.y - from.y, 2 - frame.b, base.heightMm - 2 - frame.t);
    const others = base[side].items.filter(isMovable).flatMap((item) => (item.id === id ? [] : frameOf(item, logo) ?? []));
    const snap = snapMove({ l: frame.l + dx, r: frame.r + dx, t: frame.t + dy, b: frame.b + dy }, others, base.widthMm, base.heightMm, SNAP * mmPerPx());
    setLines(snap.lines);
    change(patchItem(base, side, id, (item) => moveBy(item, dx + snap.dx, dy + snap.dy)));
  }

  function onPointerUp(event: ReactPointerEvent<SVGSVGElement>) {
    if (!pointers.current.delete(event.pointerId)) return;
    const now = action.current;
    if (now?.type === 'pan' && !now.started) select(null);
    // 두 손가락 중 하나를 떼면, 남은 손가락으로 글자가 끌리지 않게 모두 뗄 때까지 기다립니다.
    stop();
  }

  return {
    lines,
    dragging,
    zoomTo: (zoom: number) => {
      const target = design[side].items.find((item) => item.id === selected);
      const frame = target && isMovable(target) ? frameOf(target, logo) : null;
      if (zoom <= 1) setView(wholeView(design));
      else setView({ zoom: Math.min(MAX_ZOOM, zoom), cx: frame ? (frame.l + frame.r) / 2 : view.cx, cy: frame ? (frame.t + frame.b) / 2 : view.cy });
    },
    handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp },
  };
}

