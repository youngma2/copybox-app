/**
 * 추천 로고 — 많이 고른 그림이 앞에 옵니다(영민님 2026-12-25 "선택을 많이 받은 게 상위에").
 * 그림 번호와 횟수만 세고 손님 정보는 보내지 않습니다. 파일 Worker 가 없으면(시안 운영) 이 브라우저에만 셉니다.
 */
import { FILES_API_URL } from '../config/files';
import { kindAt } from '../config/logo-prompts';
import { shuffled, type Plate } from './logo-library';

/** 그림마다 [본 수, 고른 수, 주문한 수] */
export type Picks = Record<string, [number, number, number]>;
type Kind = 'seen' | 'picked' | 'ordered';
const KINDS: Kind[] = ['seen', 'picked', 'ordered'];

/** 몇 번 안 보인 그림이 한 번 뽑혔다고 1등이 되지 않게, 모든 그림을 열 번 보여 한 번 고른 것에서 시작합니다 */
export const score = ([seen, picked, ordered]: Picks[string]) => (picked + 2 * ordered + 1) / (seen + 10);

/**
 * 그 업종 그림에서 많이 고른 것부터, 갈래와 느낌이 서로 다르게. 마지막 한 자리는 가장 덜 보인 그림에 줍니다.
 * 기록이 없을 때는 우리가 정한 목록(list.json) 차례대로 나옵니다.
 */
export function recommend(all: Plate[], trade: string, picks: Picks, name: string, count: number): Plate[] {
  const own = all.filter((row) => row.set === trade);
  const pool = own.length ? own : all.filter((row) => row.set.startsWith('mean-'));
  const at = (row: Plate) => picks[row.id] ?? [0, 0, 0];
  const chosen: Plate[] = [];
  const add = (from: Plate[]) => {
    const rest = from.filter((row) => !chosen.includes(row));
    const newLook = (row: Plate) => chosen.every((other) => other.look !== row.look);
    // 갈래를 나누기 전 그림(-1)은 서로 다른 것으로 봅니다
    const newKind = (row: Plate) => kindAt(row.id) < 0 || chosen.every((other) => kindAt(other.id) !== kindAt(row.id));
    const next = rest.find((row) => newLook(row) && newKind(row)) ?? rest.find(newKind) ?? rest.find(newLook) ?? rest[0];
    if (next) chosen.push(next);
  };
  const best = [...pool].sort((a, b) => score(at(b)) - score(at(a)));
  while (chosen.length < Math.min(count - 1, pool.length)) add(best);
  add(shuffled(pool, name).sort((a, b) => at(a)[0] - at(b)[0]));
  return chosen;
}

const LOCAL = 'copybox.demo.logo-picks';

function localPicks(): Picks {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(LOCAL) ?? 'null');
    return saved && typeof saved === 'object' ? (saved as Picks) : {};
  } catch {
    return {};
  }
}

/** 못 읽으면 null */
export async function readPicks(ms = 3000): Promise<Picks | null> {
  if (!FILES_API_URL) return localPicks();
  try {
    const response = await fetch(`${FILES_API_URL}/logo-library/picks.json`, { signal: AbortSignal.timeout(ms) });
    return response.ok ? ((await response.json()) as Picks) : null;
  } catch {
    return null;
  }
}

/** 못 읽거나 늦으면 기록이 없는 것처럼 — 추천이 막히지 않게 */
export async function loadPicks(): Promise<Picks> {
  return (await readPicks()) ?? {};
}

let held: Promise<Picks> | null = null;

/** 템플릿 차례에 쓰는 기록 — 한 손님이 보는 동안에는 처음 읽은 것을 그대로 써서 차례가 바뀌지 않습니다 */
export function heldPicks(): Promise<Picks> {
  held ??= readPicks(1000).then((picks) => picks ?? {});
  return held;
}

/** 명함 템플릿을 세는 이름 — 로고 그림과 같은 표에 둡니다 */
export const templateKey = (id: string) => `template-${id}`;

/** 이 화면에서 이미 센 것 — 같은 손님이 창을 여러 번 열어도 한 번만 */
const counted = new Set<string>();

export function countPlates(kind: Kind, ids: string[]) {
  const plates = ids.filter((id) => !counted.has(`${kind} ${id}`));
  if (!plates.length) return;
  for (const id of plates) counted.add(`${kind} ${id}`);
  if (FILES_API_URL) {
    // Worker 는 한 번에 12개까지 받습니다
    for (let from = 0; from < plates.length; from += 12) {
      void fetch(`${FILES_API_URL}/logo-library/count`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, plates: plates.slice(from, from + 12) }), keepalive: true }).catch(() => undefined);
    }
    return;
  }
  try {
    const all = localPicks();
    for (const id of plates) (all[id] ??= [0, 0, 0])[KINDS.indexOf(kind)] += 1;
    localStorage.setItem(LOCAL, JSON.stringify(all));
  } catch {
    // 못 세어도 주문에는 지장이 없습니다
  }
}

/** 명함에 넣은 AI 로고 — 그 파일로 주문까지 하면 한 번 더 셉니다 */
const used = new Map<File, string>();

export function pickPlate(file: File, id: string) {
  used.set(file, id);
  countPlates('picked', [id]);
}

export function countOrdered(files: File[]) {
  countPlates('ordered', files.flatMap((file) => used.get(file) ?? []));
}

/** 다음 손님은 처음부터 셉니다 */
export function resetCounted() {
  counted.clear();
  used.clear();
  held = null;
}
