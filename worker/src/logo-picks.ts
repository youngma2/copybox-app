/**
 * 많이 고른 로고 그림과 명함 템플릿이 앞에 오게 세기 (영민님 2026-12-25). 순위는 앱(src/lib/logo-rank.ts)이 매깁니다.
 *
 *   GET  /logo-library/picks.json → {"cafe-line-4": [본 수, 고른 수, 주문한 수]}
 *   POST /logo-library/count {kind, plates: ["cafe-line-4"]} → {ok: true}   kind = seen | picked | ordered
 */
import { DAY, spend, visitor, type DropEnv } from './drop';
import { HttpError } from './http-error';

const KINDS = ['seen', 'picked', 'ordered'] as const;
/** 한 접속 주소가 하루에 셀 수 있는 그림 수 — 매장처럼 여럿이 쓰는 곳도 넉넉하게 */
const MARKS_PER_DAY = 400;
/** 명함 템플릿 — 앱의 GALLERY(src/lib/card-gallery.ts)와 같아야 셉니다. 템플릿을 더하면 여기에도 넣고 Worker 를 다시 올립니다. */
const TEMPLATES = ['awning', 'slant', 'arch', 'blueprint', 'frame', 'bubbles', 'poster', 'wave', 'sign', 'seal', 'talldoor', 'nightcity', 'cartons', 'cargo', 'numberplate', 'recycle', 'bricks', 'threelines'].map((id) => `template-${id}`);

/** 그림 id 에 업종이 들어 있어(cafe-line-4) 그림마다 세면 업종마다 센 것과 같습니다 */
export async function readLogoPicks(env: DropEnv): Promise<Record<string, [number, number, number]>> {
  if (!env.DROP_DB) return {};
  const { results } = await env.DROP_DB.prepare('select plate, seen, picked, ordered from logo_picks').all<{ plate: string; seen: number; picked: number; ordered: number }>();
  return Object.fromEntries(results.map((row) => [row.plate, [row.seen, row.picked, row.ordered]]));
}

export async function countLogoPicks(request: Request, env: DropEnv): Promise<{ ok: true }> {
  const db = env.DROP_DB;
  if (!db) return { ok: true };
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const kind = KINDS.find((row) => row === body?.kind);
  const asked = Array.isArray(body?.plates) ? body.plates : [];
  if (!kind || asked.length === 0 || asked.length > 12) throw new HttpError(400, '요청이 맞지 않아요.');
  // 진짜 있는 그림만 셉니다
  const logos: unknown = asked.every((id) => TEMPLATES.includes(id as string)) ? [] : await (await env.BUCKET.get('logo-library/list.json'))?.json().catch(() => null);
  const known: unknown[] = [...TEMPLATES, ...(Array.isArray(logos) ? logos : [])];
  const plates = [...new Set(asked)].filter((id): id is string => typeof id === 'string' && known.includes(id));
  if (plates.length === 0) return { ok: true };
  const now = Date.now();
  const day = new Date(now).toISOString().slice(0, 10);
  const who = await visitor(request, env);
  if (!(await spend(db, `logo ${day}`, who, plates.length, MARKS_PER_DAY))) return { ok: true };
  const fresh = await db.batch(
    plates.map((id) => db.prepare('insert into logo_marks (who, what, created_at) values (?, ?, ?) on conflict do nothing').bind(who, `${day} ${kind} ${id}`, now)),
  );
  const counted = plates.filter((_, index) => fresh[index].meta.changes > 0);
  if (counted.length > 0) {
    await db.batch(
      counted.map((id) => db.prepare(`insert into logo_picks (plate, ${kind}) values (?, 1) on conflict (plate) do update set ${kind} = ${kind} + 1`).bind(id)),
    );
  }
  return { ok: true };
}

/** 하루 한 번 — 지난 표시를 지웁니다. 횟수는 남습니다. */
export async function cleanLogoMarks(env: DropEnv, now = Date.now()): Promise<void> {
  await env.DROP_DB?.prepare('delete from logo_marks where created_at < ?').bind(now - 2 * DAY).run();
}
