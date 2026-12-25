/**
 * 미리 뽑아 둔 AI 로고 그림에서 고르기 — 매장 PC가 꺼져 있어도 바로 보입니다(영민님 2026-12-25).
 * 그림 {id}.png 와 쓰는 목록 list.json 은 깃허브가 아니라 파일 보관함(R2)에 있고 Worker 가 내줍니다(worker/README.md 'AI 로고 그림').
 * 파일 Worker 주소가 없으면 public/logo-library/ 의 빈 목록을 읽어 이 칸이 보이지 않습니다.
 * 같은 업종 손님끼리 겹쳐 보이지 않게 상호마다 그림·색·글꼴 차례를 다르게 섞습니다.
 */
import { FILES_API_URL } from '../config/files';
import { LOGO_KINDS } from '../config/logo-ideas';
import { autoTones, kindAt, LOGO_MEANINGS, LOGO_MORE_TONES, LOGO_TONES, lookOrder, TONE_FAMILY, type LogoLook, type LogoTone, type PlateLook, type PlateTone } from '../config/logo-prompts';

export interface Plate {
  id: string;
  set: string;
  look: PlateLook;
}

export interface LogoWish {
  name: string;
  /** 업종 id. 모르면 '' */
  trade: string;
  look: LogoLook;
  tone: LogoTone;
  /** 명함에 고른 분위기 — '알아서'일 때만 씁니다 */
  mood: string;
}

const folder = `${FILES_API_URL || import.meta.env.BASE_URL.replace(/\/+$/, '')}/logo-library/`;

export const plateUrl = (plate: Plate) => `${folder}${plate.id}.png`;

let library: Promise<Plate[]> | null = null;

/** 쓸 수 있는 그림 목록. 못 읽으면 다음에 다시 읽습니다 */
export function loadLibrary(): Promise<Plate[]> {
  library ??= fetch(`${folder}list.json`)
    .then((response) => (response.ok ? (response.json() as Promise<string[]>) : Promise.reject(new Error('목록을 읽지 못했어요.'))))
    .then((ids) =>
      ids.flatMap((id) => {
        const [, set, look] = /^(.+)-([a-z]+)-\d+$/.exec(id) ?? [];
        return set ? [{ id, set, look: look as PlateLook }] : [];
      }),
    )
    .catch((error: unknown) => {
      library = null;
      throw error;
    });
  return library;
}

/** 상호마다 정해진 차례로 섞기 — 다시 열어도 같은 차례 */
export function shuffled<T>(items: readonly T[], seed: string): T[] {
  const score = (index: number) => {
    const sum = [...`${index}·${seed}`].reduce((all, letter) => Math.imul(all ^ (letter.codePointAt(0) ?? 0), 16777619) >>> 0, 2166136261);
    // 끝 글자만 다른 상호도 차례가 달라지게 한 번 더 섞습니다
    const mixed = Math.imul(sum ^ (sum >>> 15), 2246822507);
    return (mixed ^ (mixed >>> 13)) >>> 0;
  };
  return items.map((item, index) => ({ item, at: score(index) })).sort((a, b) => a.at - b.at).map(({ item }) => item);
}

/** 아직 안 본 그림 가운데 다음에 보여 줄 것. 고른 느낌이 먼저, 갈래는 되도록 모두 다르게, 상호에 뜻이 있으면(달무늬 → 달) 한 장은 그 그림 */
export function nextPlates(all: Plate[], { name, trade, look, mood }: LogoWish, seen: string[], count: number): Plate[] {
  const looks = lookOrder(look, mood);
  const meaning = LOGO_MEANINGS.find((row) => row.words.test(name))?.id;
  const fresh = shuffled(all.filter((row) => !seen.includes(row.id)), name);
  const before = all.filter((row) => seen.includes(row.id));
  const picked: Plate[] = [];
  /** 이번에 보일 세 장은 갈래가 겹치지 않는 것이 먼저. 그다음은 고른 느낌부터, '알아서'면 덜 나온 느낌과 갈래부터 */
  const take = (from: Plate[]) => {
    const like = (rows: Plate[], row: Plate) => (kindAt(row.id) < 0 ? 0 : rows.filter((other) => other.set === row.set && kindAt(other.id) === kindAt(row.id)).length);
    const looked = (rows: Plate[], row: Plate) => rows.filter((other) => other.look === row.look).length;
    const rank = (row: Plate) => {
      const at = looks.indexOf(row.look);
      return look === 'auto' ? [like(picked, row) + looked(picked, row), like(before, row) + looked(before, row), at] : [at, like(picked, row), like(before, row)];
    };
    const compare = (a: number[], b: number[]) => a.map((value, at) => value - b[at]).find((gap) => gap) ?? 0;
    const best = from.filter((row) => !picked.includes(row)).sort((a, b) => compare(rank(a), rank(b)))[0];
    if (best) picked.push(best);
    return Boolean(best);
  };
  const own = fresh.filter((row) => row.set === trade);
  const meant = fresh.filter((row) => row.set === meaning);
  const general = fresh.filter((row) => row.set.startsWith('mean-'));
  while (picked.length < count - (meant.length ? 1 : 0) && take(own));
  if (meant.length) take(meant);
  // 업종을 모르거나 업종 그림을 다 봤으면 해·나무·별 같은 그림으로
  while (picked.length < count && (take(own) || take(meant) || take(general)));
  return picked;
}

/** 그림마다 칠할 색. '알아서'면 갈래에 어울리는 색으로, 한 번에 보이는 것끼리는 다른 계열로, 지금까지(used) 덜 나온 색부터 */
export function tonesFor(plates: Plate[], { name, trade, tone, mood }: LogoWish, used: PlateTone[]): PlateTone[] {
  const now: PlateTone[] = [];
  for (const plate of plates) {
    if (tone !== 'auto') {
      now.push(tone);
      continue;
    }
    const groups = autoTones(mood, LOGO_KINDS[plate.set] ? plate.set : trade, LOGO_KINDS[plate.set]?.[kindAt(plate.id)]).map((group) => {
      const count = (row: PlateTone) => used.filter((other) => other === row).length;
      return shuffled(group, name).sort((a, b) => count(a) - count(b));
    });
    const order = groups.flat();
    now.push(order.find((row) => now.every((other) => TONE_FAMILY[other] !== TONE_FAMILY[row])) ?? order[0]);
  }
  return now;
}

export const toneColors = (tone: PlateTone): [string, string, string] => LOGO_MORE_TONES[tone as keyof typeof LOGO_MORE_TONES] ?? (LOGO_TONES.find((row) => row.id === tone)?.colors as [string, string, string]);
