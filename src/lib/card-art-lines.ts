import type { Art } from './card-art';

/** 전화번호가 큰 업종 명함의 그림과, 색을 빼는 용지에서 색 면 대신 쓰는 가는 선 그림('…-line'). 모두 직접 그린 도형입니다. */

type Point = [number, number];
const f = (value: number) => String(Math.round(value * 100) / 100);
const at = ([x, y]: Point) => `${f(x)} ${f(y)}`;
const poly = (points: Point[]) => `M${points.map(at).join('L')}Z`;
const box = (x: number, y: number, w: number, h: number) => `M${f(x)} ${f(y)}h${f(w)}v${f(h)}h${f(-w)}Z`;
const disc = (x: number, y: number, r: number) => `M${f(x - r)} ${f(y)}a${r} ${r} 0 1 1 ${f(r * 2)} 0a${r} ${r} 0 1 1 ${f(-r * 2)} 0Z`;
/** 안쪽 구멍 — disc·round 와 반대로 돕니다 */
const hole = (x: number, y: number, r: number) => `M${f(x - r)} ${f(y)}a${r} ${r} 0 1 0 ${f(r * 2)} 0a${r} ${r} 0 1 0 ${f(-r * 2)} 0Z`;
/** 가는 동그라미 */
export const ring = (x: number, y: number, r: number, line: number) => disc(x, y, r) + hole(x, y, r - line);
const round = (x: number, y: number, w: number, h: number, r: number) =>
  `M${f(x + r)} ${f(y)}H${f(x + w - r)}a${r} ${r} 0 0 1 ${r} ${r}V${f(y + h - r)}a${r} ${r} 0 0 1 ${-r} ${r}H${f(x + r)}a${r} ${r} 0 0 1 ${-r} ${-r}V${f(y + r)}a${r} ${r} 0 0 1 ${r} ${-r}Z`;
const roundHole = (x: number, y: number, w: number, h: number, r: number) =>
  `M${f(x + r)} ${f(y)}a${r} ${r} 0 0 0 ${-r} ${r}V${f(y + h - r)}a${r} ${r} 0 0 0 ${r} ${r}H${f(x + w - r)}a${r} ${r} 0 0 0 ${r} ${-r}V${f(y + r)}a${r} ${r} 0 0 0 ${-r} ${-r}Z`;

/** 점을 잇는 가는 선 — 인쇄 PDF 도 면으로 칠하게 선을 면으로 바꿉니다 */
function line(points: Point[], width: number, closed = false): string {
  const half = width / 2;
  const ends = closed ? [...points, points[0]] : points;
  const bars = ends.slice(1).map((b, index) => {
    const a = ends[index];
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const n: Point = [(-(b[1] - a[1]) / long) * half, ((b[0] - a[0]) / long) * half];
    return poly([[a[0] - n[0], a[1] - n[1]], [b[0] - n[0], b[1] - n[1]], [b[0] + n[0], b[1] + n[1]], [a[0] + n[0], a[1] + n[1]]]);
  });
  return bars.join('') + points.map(([x, y]) => disc(x, y, half)).join('');
}

function curve(a: Point, b: Point, c: Point, d: Point): Point[] {
  return Array.from({ length: 13 }, (_, step) => {
    const t = step / 12;
    const u = 1 - t;
    const mix = (axis: 0 | 1) => u ** 3 * a[axis] + 3 * u * u * t * b[axis] + 3 * u * t * t * c[axis] + t ** 3 * d[axis];
    return [mix(0), mix(1)] as Point;
  });
}

const turn = (points: Point[], degrees: number, dx = 0, dy = 0): Point[] => {
  const [cos, sin] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
  return points.map(([x, y]) => [x * cos - y * sin + dx, x * sin + y * cos + dy]);
};

// ── 밤 도심 — 90 × 10, 아래가 건물 바닥
const HOUSES = [[7, 5], [5, 8], [8, 4], [6, 7], [4, 8], [8, 5], [6, 8], [7, 4], [5, 9], [8, 6], [6, 4], [5, 7], [7, 5], [5, 9], [8, 5]];
const city = () => {
  let x = -1;
  let walls = '';
  let lights = '';
  const edge: Point[] = [];
  HOUSES.forEach(([w, h], house) => {
    walls += box(x, 10 - h, w + 0.05, h + 1);
    edge.push([x, 10 - h], [x + w, 10 - h]);
    for (let column = 0; column * 1.7 + 1 < w - 1; column++)
      for (let row = 0; row * 1.9 + 1.2 < h - 1; row++) if ((house * 5 + column * 3 + row * 7 + column * row) % 9 < 4) lights += box(x + 1 + column * 1.7, 11.2 - h + row * 1.9, 0.8, 0.95);
    x += w;
  });
  return { walls, lights, edge };
};
const CITY = city();

// ── 쌓은 상자 하나 — 가로 √3, 세로 2 (×10)
const A = 8.66;
const tape = poly([[A * 0.42, 2.9], [A * 1.42, 7.9], [A * 1.58, 7.1], [A * 0.58, 2.1]]) + poly([[A * 1.42, 7.9], [A * 1.58, 7.1], [A * 1.58, 10.1], [A * 1.42, 10.9]]);

// ── 트럭 — 30 × 14
const TRUCK = {
  ribs: Array.from({ length: 9 }, (_, index) => box(1.4 + index * 2.2, 1.3, 0.25, 7.9)).join(''),
  dark: `${box(-0.3, 10.5, 29.3, 1.1)}M20.7 10.6V2.6h4.4c.7 0 1.2.3 1.5.9l2 3.9v3.2Z${[3.6, 17, 25].map((x) => disc(x, 11.9, 2.1)).join('')}`,
  hubs: [3.6, 17, 25].map((x) => disc(x, 11.9, 0.95)).join(''),
};

// ── 도는 화살표 셋 — 가운데가 (12, 12)
const ARROW: Point[] = [...curve([-5.6, -8.2], [-2.6, -10.3], [2.2, -10.6], [5.4, -8.2]), [7.3, -10.3], [8.6, -3.2], [1.7, -3.9], ...curve([3.5, -5.9], [1.2, -7.4], [-1.8, -7.2], [-3.8, -5.8])];
const recycle = [0, 120, 240].map((degrees) => poly(turn(ARROW, degrees, 12, 12))).join('');

// ── 무너지는 벽돌 — 32 × 19, 오른쪽 위 구석
const BRICKS: { spot: Point; turned: number; tone: number }[] = [];
[80, 77, 74, 73, 72, 71].forEach((from, row) => {
  for (let column = 0; column < 5; column++) {
    const x = 70 + column * 6.4 + (row % 2 ? -3.2 : 0);
    if (x >= from) BRICKS.push({ spot: [x - 60, row * 3.1 - 0.8], turned: 0, tone: (column * 2 + row) % 3 });
  }
});
BRICKS.push({ spot: [8.5, 2.6], turned: -28, tone: 0 }, { spot: [3.5, 8.6], turned: 24, tone: 1 }, { spot: [6, 14.6], turned: -14, tone: 2 });
const brick = ({ spot, turned }: (typeof BRICKS)[number]) => turn([[0, 0], [6, 0], [6, 2.7], [0, 2.7]], turned, ...spot);
const bricks = (tone: number) => BRICKS.filter((row) => row.tone === tone).map((row) => poly(brick(row))).join('');

const arch: Point[] = [[0, 90], ...Array.from({ length: 25 }, (_, step): Point => [30 - 30 * Math.cos((step * Math.PI) / 24), 30 - 30 * Math.sin((step * Math.PI) / 24)]), [60, 90]];
const scallops = Array.from({ length: 10 }, (_, index) =>
  line([[index * 10, 0], [index * 10, 12], ...Array.from({ length: 13 }, (__, step): Point => [index * 10 + 5 - 5 * Math.cos((step * Math.PI) / 12), 12 + 5 * Math.sin((step * Math.PI) / 12)])], 0.4),
).join('');

export const LINE_ART: Record<string, Art> = {
  city: { vw: 90, vh: 10, d: CITY.walls },
  'city-lights': { vw: 90, vh: 10, d: CITY.lights },
  'city-line': { vw: 90, vh: 10, d: line(CITY.edge, 0.3) },
  'box-top': { vw: A * 2, vh: 20, d: poly([[A, 0], [A * 2, 5], [A, 10], [0, 5]]) },
  'box-left': { vw: A * 2, vh: 20, d: poly([[0, 5], [A, 10], [A, 20], [0, 15]]) },
  'box-right': { vw: A * 2, vh: 20, d: poly([[A * 2, 5], [A, 10], [A, 20], [A * 2, 15]]) },
  'box-tape': { vw: A * 2, vh: 20, d: tape },
  'truck-box': { vw: 30, vh: 14, d: round(0, 0, 20, 10.5, 0.5) },
  'truck-ribs': { vw: 30, vh: 14, d: TRUCK.ribs },
  'truck-dark': { vw: 30, vh: 14, d: TRUCK.dark },
  'truck-window': { vw: 30, vh: 14, d: 'M21.8 3.7h2.9l1.7 3.3h-4.6Z' },
  'truck-light': { vw: 30, vh: 14, d: box(27.6, 8.6, 1.2, 1) },
  'truck-hubs': { vw: 30, vh: 14, d: TRUCK.hubs },
  'plate-face': { vw: 84, vh: 20, d: round(0, 0, 84, 20, 2.6) },
  'plate-frame': { vw: 84, vh: 20, d: round(0, 0, 84, 20, 2.6) + roundHole(0.6, 0.6, 82.8, 18.8, 2.1) + round(1.7, 1.7, 80.6, 16.6, 1.4) + roundHole(2.05, 2.05, 79.9, 15.9, 1.1) },
  recycle: { vw: 24, vh: 24, d: recycle },
  'bricks-a': { vw: 32, vh: 19, d: bricks(0) },
  'bricks-b': { vw: 32, vh: 19, d: bricks(1) },
  'bricks-c': { vw: 32, vh: 19, d: bricks(2) },
  'bricks-a-line': { vw: 32, vh: 19, d: BRICKS.map((row) => line(brick(row), 0.25, true)).join('') },
  hazard: { vw: 21, vh: 10, d: [0, 1, 2].map((index) => poly([[index * 5.5 - 3, 10], [index * 5.5 + 7, 0], [index * 5.5 + 9.5, 0], [index * 5.5 - 0.5, 10]])).join('') },
  chip: { vw: 10, vh: 10, d: round(0, 0, 10, 10, 1.6) },

  // 원래 템플릿의 색 면을 대신하는 선
  'disc-line': { vw: 100, vh: 100, d: ring(50, 50, 50, 1.4) },
  'slant-line': { vw: 100, vh: 100, d: poly([[34, 0], [36, 0], [2, 100], [0, 100]]) },
  'arch-line': { vw: 60, vh: 90, d: line(arch, 0.8) },
  'wave-front-line': { vw: 100, vh: 30, d: line([...curve([0, 12], [16, 2], [30, 3], [48, 9]), ...curve([48, 9], [66, 15], [82, 16], [100, 5])], 0.5) },
  'awning-a-line': { vw: 100, vh: 17, d: scallops },
};
