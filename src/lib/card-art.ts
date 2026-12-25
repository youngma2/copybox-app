import { LINE_ART, ring } from './card-art-lines';
import { LOGO_ICONS, type LogoIcon, type LogoIconId } from './logo-icons';

/**
 * 템플릿에 쓰는 그림 모양. 주문에는 이름(shape)만 저장하므로 한 번 쓴 이름은 지우거나 모양을 바꾸지 말고 새 이름을 더하세요.
 * 업종 그림은 로고 만들기와 같은 Phosphor Icons(MIT), 나머지는 직접 그린 도형입니다.
 */
export interface Art {
  /** 그림 칸 크기 — 놓을 자리(w × h)에 맞춰 늘립니다 */
  vw: number;
  vh: number;
  d: string;
}

const circle = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0Z`;

/** 가게 차양 — 한 칸 걸러 한 줄씩 */
const awning = (from: number) =>
  Array.from({ length: 5 }, (_, at) => `M${(at * 2 + from) * 10} 0h10v12a5 5 0 0 1 -10 0Z`).join('');

const grid = () => {
  const line = 0.12;
  const down = Array.from({ length: 19 }, (_, at) => `M${at * 5 - line / 2} 0h${line}v60h${-line}Z`);
  const across = Array.from({ length: 13 }, (_, at) => `M0 ${at * 5 - line / 2}h90v${line}h-90Z`);
  return [...down, ...across].join('');
};

const DROPS: [number, number, number][][] = [
  [[6, 5, 3.4], [84, 9, 5], [70, 4, 1.6], [88, 30, 2.2], [71, 49.5, 3], [80, 45, 4.2]],
  [[15, 3, 1.5], [76, 13, 1.8], [90, 18, 2.8], [72, 38, 1.4], [89, 38, 1.5], [60, 51, 1.6]],
];
const drops = (set: number) => DROPS[set].map(([x, y, r]) => circle(x, y, r)).join('');
const dropRings = (set: number) => DROPS[set].map(([x, y, r]) => ring(x, y, r, 0.3)).join('');

const ART = new Map<string, Art>(Object.entries({
  disc: { vw: 100, vh: 100, d: circle(50, 50, 50) },
  slant: { vw: 100, vh: 100, d: 'M34 0H100V100H0Z' },
  'slant-edge': { vw: 100, vh: 100, d: 'M34 0H42L8 100H0Z' },
  arch: { vw: 60, vh: 90, d: 'M0 90V30a30 30 0 0 1 60 0V90Z' },
  'wave-front': { vw: 100, vh: 30, d: 'M0 12C16 2 30 3 48 9S82 16 100 5V30H0Z' },
  'wave-back': { vw: 100, vh: 30, d: 'M0 6C20 0 34 10 54 9S86 0 100 3V30H0Z' },
  'awning-a': { vw: 100, vh: 17, d: awning(0) },
  'awning-b': { vw: 100, vh: 17, d: awning(1) },
  grid: { vw: 90, vh: 60, d: grid() },
  'drops-a': { vw: 92, vh: 52, d: drops(0) },
  'drops-b': { vw: 92, vh: 52, d: drops(1) },
  'drops-a-line': { vw: 92, vh: 52, d: dropRings(0) },
  'drops-b-line': { vw: 92, vh: 52, d: dropRings(1) },
  ...LINE_ART,
}));

/** 'icon-scissors' 는 속을 채운 업종 그림, 'iconline-scissors' 는 테두리만 */
export function artOf(shape: string): Art | null {
  const [, kind, id] = /^(icon|iconline)-(.+)$/.exec(shape) ?? [];
  if (!id) return ART.get(shape) ?? null;
  const icon = LOGO_ICONS[id as LogoIconId] as LogoIcon | undefined;
  return icon ? { vw: 256, vh: 256, d: icon[kind === 'icon' ? 2 : 1] } : null;
}
