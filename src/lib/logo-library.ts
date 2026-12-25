/**
 * 미리 뽑아 둔 AI 로고 그림에서 고르기 — 매장 PC가 꺼져 있어도 바로 보입니다(영민님 2026-12-25).
 * 그림 {id}.png 와 쓰는 목록 list.json 은 깃허브가 아니라 파일 보관함(R2)에 있고 Worker 가 내줍니다(worker/README.md 'AI 로고 그림').
 * 파일 Worker 주소가 없으면 public/logo-library/ 의 빈 목록을 읽어 이 칸이 보이지 않습니다.
 * 같은 업종 손님끼리 겹쳐 보이지 않게 상호마다 그림·색·글꼴 차례를 다르게 섞습니다.
 */
import { FILES_API_URL } from '../config/files';
import { autoTones, LOGO_MEANINGS, LOGO_TONES, lookOrder, type LogoLook, type LogoTone, type PlateLook } from '../config/logo-prompts';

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
  const score = (index: number) => [...`${index}·${seed}`].reduce((sum, letter) => Math.imul(sum ^ (letter.codePointAt(0) ?? 0), 16777619) >>> 0, 2166136261);
  return items.map((item, index) => ({ item, at: score(index) })).sort((a, b) => a.at - b.at).map(({ item }) => item);
}

/** 아직 안 본 그림 가운데 다음에 보여 줄 것. 고른 느낌이 먼저, 상호에 뜻이 있으면(달무늬 → 달) 한 장은 그 그림 */
export function nextPlates(all: Plate[], { name, trade, look, mood }: LogoWish, seen: string[], count: number): Plate[] {
  const looks = lookOrder(look, mood);
  const meaning = LOGO_MEANINGS.find((row) => row.words.test(name))?.id;
  const fresh = shuffled(all.filter((row) => !seen.includes(row.id)), name);
  const seenLooks = all.filter((row) => seen.includes(row.id)).map((row) => row.look);
  const picked: Plate[] = [];
  /** '알아서'는 아직 안 나온 느낌부터, 고른 느낌이 있으면 그 느낌부터 */
  const take = (from: Plate[]) => {
    const used = [...seenLooks, ...picked.map((row) => row.look)];
    const rank = (row: Plate) => looks.indexOf(row.look) + (look === 'auto' ? used.filter((id) => id === row.look).length * looks.length : 0);
    const best = from.filter((row) => !picked.includes(row)).sort((a, b) => rank(a) - rank(b))[0];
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

/** 그림마다 칠할 색. '알아서'면 업종에 어울리는 색 가운데 상호마다 다르게, 그림마다 돌아가며 */
export function toneFor({ name, trade, tone, mood }: LogoWish, index: number): Exclude<LogoTone, 'auto'> {
  if (tone !== 'auto') return tone;
  const tones = shuffled(autoTones(mood, trade), name);
  return tones[index % tones.length];
}

export const toneColors = (tone: LogoTone) => LOGO_TONES.find((row) => row.id === tone)?.colors as [string, string, string];
