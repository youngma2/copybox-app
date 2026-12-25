/**
 * QR로 휴대폰 파일 받기 — 상태는 D1(drop-schema.sql), 파일은 비공개 R2 drop/ 아래에 잠깐 둡니다.
 *
 *   홈페이지  POST /drop/open {kind} → {id, key, phoneKey, no, expiresAt}
 *             POST /drop/poll · /drop/file {fileId} · /drop/done {fileId, ok, reason} · /drop/close   (Authorization: Bearer <key>)
 *   휴대폰    POST /drop/phone/status · /drop/phone/progress {percent} · /drop/phone/upload           (Authorization: Bearer <phoneKey>)
 *   사진 명함(PC→휴대폰)  POST /drop/give/open → {key, phoneKey} · /drop/give/upload (<key>, 확인·닫기는 /drop/poll · /drop/close)
 *             POST /drop/give/status · /drop/give/file {fileId}   (Authorization: Bearer <phoneKey>)
 *   3060      POST /pc/drop/open · poll · file · done · close (X-Drop-Key, 형식은 docs/qr-drop-api.md)
 *
 * 휴대폰 열쇠(QR 안)로는 넣기만 하고 파일을 읽지 못합니다. 사진 명함 QR은 거꾸로 읽기만 합니다. 3060은 자기가 연 QR만 봅니다.
 */
import { DROP_KINDS, isDropKind, PHONE_GIVE, SENDING_STALE_MS, WEB_DROP, type DropKind } from '../../src/config/qr-drop';
import { HttpError } from './http-error';

export interface DropEnv {
  BUCKET: R2Bucket;
  DROP_DB?: D1Database;
  /** 3060이 여는 QR 전용 열쇠 (wrangler secret put DROP_PC_KEY). PC_API_KEY 와 다른 값이어야 합니다. */
  DROP_PC_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  SITE_URL?: string;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
/** 3060이 못 가져간 파일을 지우는 때 */
const PC_KEEP_MS = 3 * DAY;
/** 홈페이지 QR은 창을 닫으면 가져갈 곳이 없어 금방 지웁니다. */
const WEB_KEEP_MS = HOUR;
const UPLOAD_STALE_MS = 10 * MINUTE;

const LIMIT = {
  opensPerHour: 30,
  bytesPerDay: 300 * 1024 * 1024,
  allBytesPerDay: 2 * 1024 * 1024 * 1024,
  fileBytes: 50 * 1024 * 1024,
  files: 10,
  minutes: 60,
  /** SVG는 내용을 모두 읽어 보므로 작게 받습니다. */
  svgBytes: 5 * 1024 * 1024,
};

interface Box {
  id: string;
  source: 'web' | 'pc';
  kind: DropKind | typeof PHONE_GIVE.kind;
  no: number;
  exts: string;
  max_bytes: number;
  max_files: number;
  expires_at: number;
  closed_at: number | null;
  opened: number;
  sending: number | null;
  sending_at: number;
}

interface FileRow {
  id: string;
  box_id: string;
  name: string;
  size: number;
  sha256: string;
  state: 'uploading' | 'ready' | 'ok' | 'bad';
  reason: string | null;
}

const hex = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
const hash = async (text: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
const objectKey = (boxId: string, fileId: string) => `drop/${boxId}/${fileId}`;

/** 추측할 수 없는 128비트 글자 (영문·숫자·-·_) */
function randomKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function bearer(request: Request): string {
  const key = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
  if (!key) throw new HttpError(401, 'QR을 다시 찍어 주세요.');
  return key;
}

async function jsonBody(request: Request): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => null);
  return body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
}

/* ── 장난 막기 ── */

/** 접속 주소는 되돌릴 수 없는 값으로만 셉니다. IPv6는 한 집이 쓰는 앞부분(/64)만 봅니다. */
export async function visitor(request: Request, env: DropEnv): Promise<string> {
  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  const place = ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.SUPABASE_SERVICE_ROLE_KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`drop:${place}`)));
}

/** 정한 양을 넘지 않을 때만 더합니다. */
export async function spend(db: D1Database, bucket: string, who: string, amount: number, limit: number): Promise<boolean> {
  const row = await db
    .prepare(
      `insert into drop_usage (bucket, who, used, created_at) values (?1, ?2, ?3, ?5)
       on conflict (bucket, who) do update set used = used + excluded.used where used + excluded.used <= ?4
       returning used`,
    )
    .bind(bucket, who, amount, limit, Date.now())
    .first();
  return row !== null;
}

const dayBucket = () => `bytes ${new Date().toISOString().slice(0, 10)}`;

/* ── QR 열기·찾기 ── */

interface NewBox {
  source: Box['source'];
  kind: Box['kind'];
  no: number;
  exts: string[];
  maxBytes: number;
  maxFiles: number;
  minutes: number;
}

async function createBox(db: D1Database, box: NewBox) {
  const id = randomKey();
  const phoneKey = randomKey();
  const key = randomKey();
  const now = Date.now();
  const expiresAt = now + box.minutes * MINUTE;
  await db
    .prepare(
      `insert into drop_boxes (id, source, kind, no, exts, max_bytes, max_files, phone_hash, owner_hash, created_at, expires_at)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(id, box.source, box.kind, box.no, box.exts.join(','), box.maxBytes, box.maxFiles, await hash(phoneKey), box.source === 'web' ? await hash(key) : null, now, expiresAt)
    .run();
  return { id, key, phoneKey, no: box.no, expiresAt };
}

async function boxBy(db: D1Database, column: 'phone_hash' | 'owner_hash', key: string): Promise<Box> {
  const box = await db.prepare(`select * from drop_boxes where ${column} = ?`).bind(await hash(key)).first<Box>();
  if (!box) throw new HttpError(410, 'QR 시간이 지났어요.');
  return box;
}

async function pcBox(db: D1Database, id: unknown): Promise<Box> {
  const box = await db.prepare(`select * from drop_boxes where id = ? and source = 'pc'`).bind(String(id ?? '')).first<Box>();
  if (!box) throw new HttpError(404, '없는 QR이에요.');
  return box;
}

const sendingOf = (box: Box) => (box.sending !== null && box.sending_at > Date.now() - SENDING_STALE_MS ? box.sending : null);

/** 새 파일을 받아도 되는지. 여러 개를 보내는 도중에 시간이 다 되면 그 묶음까지는 받습니다. */
function accepting(box: Box): boolean {
  if (box.closed_at !== null && box.source === 'web') return false;
  return (box.closed_at === null && box.expires_at > Date.now()) || sendingOf(box) !== null;
}

/* ── 받는 쪽(홈페이지·3060)이 함께 쓰는 일 ── */

async function describeBoxes(db: D1Database, boxes: Box[]) {
  if (boxes.length === 0) return [];
  const { results } = await db
    .prepare(`select * from drop_files where state = 'ready' and box_id in (${boxes.map(() => '?').join(',')}) order by created_at`)
    .bind(...boxes.map((box) => box.id))
    .all<FileRow>();
  return boxes.map((box) => ({
    id: box.id,
    opened: box.opened === 1,
    sending: sendingOf(box),
    files: results.filter((file) => file.box_id === box.id).map(({ id, name, size, sha256 }) => ({ id, name, size, sha256 })),
  }));
}

async function readFile(env: DropEnv, db: D1Database, box: Box, fileId: unknown): Promise<Response> {
  const file = await db.prepare(`select * from drop_files where id = ? and box_id = ? and state = 'ready'`).bind(String(fileId ?? ''), box.id).first<FileRow>();
  const object = file && (await env.BUCKET.get(objectKey(box.id, file.id)));
  if (!object) throw new HttpError(404, '없는 파일이에요.');
  return new Response(object.body, {
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(object.size),
      'Content-Disposition': 'attachment',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
    },
  });
}

/** 가져갔거나 못 쓰는 파일 — R2에서 바로 지우고 이름도 비웁니다. 같은 소식이 두 번 와도 괜찮습니다. */
async function finishFile(env: DropEnv, db: D1Database, box: Box, body: Record<string, unknown>, fileId: unknown) {
  const id = String(fileId ?? '');
  const ok = body.ok === true;
  const reason = ok ? null : typeof body.reason === 'string' && body.reason.trim() ? body.reason.trim().slice(0, 200) : '파일을 열지 못했어요. 다른 파일을 보내 주세요.';
  const done = await db
    .prepare(`update drop_files set state = ?, reason = ?, name = '' where id = ? and box_id = ? and state = 'ready'`)
    .bind(ok ? 'ok' : 'bad', reason, id, box.id)
    .run();
  if (done.meta.changes > 0) await env.BUCKET.delete(objectKey(box.id, id));
  return {};
}

const isGive = (box: Box) => box.kind === PHONE_GIVE.kind;

/** 파일을 먼저 지워야, 중간에 실패해도 1분 예약이 다시 지웁니다. */
async function removeBox(env: DropEnv, db: D1Database, id: string) {
  const files = await db.prepare('select id from drop_files where box_id = ?').bind(id).all<{ id: string }>();
  if (files.results.length > 0) await env.BUCKET.delete(files.results.map((file) => objectKey(id, file.id)));
  await db.batch([db.prepare('delete from drop_files where box_id = ?').bind(id), db.prepare('delete from drop_boxes where id = ?').bind(id)]);
}

async function closeBox(env: DropEnv, db: D1Database, box: Box) {
  await db.prepare('update drop_boxes set closed_at = ? where id = ? and closed_at is null').bind(Date.now(), box.id).run();
  if (isGive(box)) await removeBox(env, db, box.id);
  return {};
}

/* ── 휴대폰 ── */

async function phoneStatus(db: D1Database, box: Box) {
  if (!box.opened) await db.prepare('update drop_boxes set opened = 1 where id = ?').bind(box.id).run();
  const { results } = await db.prepare('select * from drop_files where box_id = ? order by created_at').bind(box.id).all<FileRow>();
  return {
    state: accepting(box) ? 'open' : box.closed_at !== null ? 'closed' : 'expired',
    kind: box.kind,
    no: box.no,
    exts: box.exts.split(','),
    maxBytes: box.max_bytes,
    maxFiles: box.max_files,
    files: results.map(({ id, state, reason }) => ({ id, state, reason })),
  };
}

async function phoneProgress(db: D1Database, box: Box, body: Record<string, unknown>) {
  if (!accepting(box)) throw new HttpError(410, 'QR 시간이 지났어요.');
  const percent = typeof body.percent === 'number' && Number.isFinite(body.percent) ? Math.min(100, Math.max(0, Math.round(body.percent))) : null;
  await db.prepare('update drop_boxes set sending = ?, sending_at = ? where id = ?').bind(percent, Date.now(), box.id).run();
  return {};
}

const starts = (head: Uint8Array, ...bytes: number[]) => bytes.every((byte, index) => head[index] === byte);

/** 이름만 바꾼 파일을 거릅니다. */
function looksLike(ext: string, head: Uint8Array): boolean {
  const text = new TextDecoder('latin1').decode(head);
  const pdf = text.includes('%PDF-');
  const postscript = text.startsWith('%!PS') || starts(head, 0xc5, 0xd0, 0xd3, 0xc6);
  switch (ext) {
    case 'jpg':
    case 'jpeg':
      return starts(head, 0xff, 0xd8, 0xff);
    case 'png':
      return starts(head, 0x89, 0x50, 0x4e, 0x47);
    case 'webp':
      return text.startsWith('RIFF') && text.slice(8, 12) === 'WEBP';
    case 'heic':
    case 'heif':
      return /^ftyp(hei|hev|mif1|msf1)/.test(text.slice(4, 12));
    case 'tif':
    case 'tiff':
      return starts(head, 0x49, 0x49, 0x2a, 0) || starts(head, 0x4d, 0x4d, 0, 0x2a);
    case 'psd':
      return text.startsWith('8BPS');
    case 'pdf':
      return pdf;
    case 'ai':
      return pdf || postscript;
    case 'eps':
      return postscript;
    case 'svg':
      return !text.includes('\0');
    default:
      return false;
  }
}

const KNOWN_EXTS = ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif', 'tif', 'tiff', 'psd', 'pdf', 'ai', 'eps', 'svg'];

/** 받는 쪽에서 실행되거나 바깥을 부를 수 있는 SVG */
const svgHasCode = (text: string) => /<\s*(\w+:)?(script|foreignObject|iframe|object|embed)\b|[\s"'/]on[a-z]+\s*=|javascript:|<!ENTITY[^>]*&#/i.test(text);

async function fileProblem(env: DropEnv, key: string, ext: string): Promise<string | null> {
  const wrong = '파일 속 내용이 이름과 달라요. 다른 파일을 보내 주세요.';
  if (ext !== 'svg') {
    const head = await env.BUCKET.get(key, { range: { offset: 0, length: 1024 } });
    return head && looksLike(ext, new Uint8Array(await head.arrayBuffer())) ? null : wrong;
  }
  const text = (await (await env.BUCKET.get(key))?.text()) ?? '';
  if (!/<(\w+:)?svg[\s>]/i.test(text) || !looksLike('svg', new TextEncoder().encode(text.slice(0, 1024)))) return wrong;
  return svgHasCode(text) ? '이 SVG에는 실행되는 코드가 들어 있어 받을 수 없어요. PNG나 PDF로 보내 주세요.' : null;
}

/** 저장할 이름 — 경로 글자와 제어 글자를 뺍니다. */
function cleanName(value: string | null): string {
  let name = '';
  try {
    name = decodeURIComponent(value ?? '');
  } catch {
    /* 아래에서 확장자가 없어 거절합니다. */
  }
  return name
    .normalize('NFC')
    .replace(/[\\/:*?"<>|\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '_')
    .trim()
    .slice(-120);
}

const mb = (bytes: number) => `${Math.floor(bytes / 1024 / 1024)}MB`;

async function phoneUpload(request: Request, env: DropEnv, db: D1Database, box: Box) {
  if (!accepting(box)) throw new HttpError(410, 'QR 시간이 지났어요.');
  const name = cleanName(request.headers.get('X-File-Name'));
  const sha256 = (request.headers.get('X-File-Sha256') ?? '').toLowerCase();
  const size = Number(request.headers.get('Content-Length'));
  const ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : '';
  if (!box.exts.split(',').includes(ext)) throw new HttpError(400, '여기에는 넣을 수 없는 파일이에요.');
  if (!/^[0-9a-f]{64}$/.test(sha256) || !Number.isInteger(size) || size <= 0 || !request.body) throw new HttpError(400, '파일을 읽지 못했어요. 다시 보내 주세요.');
  const limit = ext === 'svg' ? Math.min(box.max_bytes, LIMIT.svgBytes) : box.max_bytes;
  if (size > limit) throw new HttpError(413, `한 파일은 ${mb(limit)}까지 보낼 수 있어요.`);

  const id = randomKey();
  const now = Date.now();
  // 개수는 한 문장으로 세고 넣어, 동시에 보내도 넘지 않습니다.
  const reserved = await db
    .prepare(
      `insert into drop_files (id, box_id, name, size, sha256, state, created_at)
       select ?1, ?2, ?3, ?4, ?5, 'uploading', ?6
       where (select count(*) from drop_files where box_id = ?2 and (state in ('ready', 'ok') or (state = 'uploading' and created_at > ?7))) < ?8
         and (select count(*) from drop_files where box_id = ?2) < ?8 * 5 + 5`,
    )
    .bind(id, box.id, name, size, sha256, now, now - UPLOAD_STALE_MS, box.max_files)
    .run();
  if (reserved.meta.changes === 0) throw new HttpError(409, `이 QR로는 ${box.max_files}개까지 보낼 수 있어요. 더 보내려면 QR을 새로 열어 주세요.`);

  const key = objectKey(box.id, id);
  try {
    if (!(await spend(db, dayBucket(), await visitor(request, env), size, LIMIT.bytesPerDay)) || !(await spend(db, dayBucket(), 'all', size, LIMIT.allBytesPerDay))) {
      throw new HttpError(429, '오늘은 더 보낼 수 없어요. PC에서 직접 넣어 주세요.');
    }
    // R2가 받은 내용으로 sha256을 다시 셈해 다르면 저장하지 않습니다.
    await env.BUCKET.put(key, request.body, { sha256, httpMetadata: { contentType: 'application/octet-stream' } }).catch(() => {
      throw new HttpError(400, '보내는 중에 끊겼어요. 다시 보내 주세요.');
    });
    const problem = await fileProblem(env, key, ext);
    if (problem) throw new HttpError(400, problem);
    const saved = await db.prepare(`update drop_files set state = 'ready' where id = ? and state = 'uploading'`).bind(id).run();
    if (saved.meta.changes === 0) throw new HttpError(410, 'QR 시간이 지났어요.');
    return { id };
  } catch (error) {
    await env.BUCKET.delete(key);
    // 보낸 횟수는 남겨 끝없이 보내지 못하게 합니다.
    await db.prepare(`update drop_files set state = 'bad', name = '', reason = ? where id = ?`).bind(error instanceof HttpError ? error.message : null, id).run();
    throw error;
  }
}

/* ── 주소 ── */

function database(env: DropEnv): D1Database {
  if (!env.DROP_DB) throw new HttpError(503, 'QR로 받기가 아직 연결되지 않았어요.');
  return env.DROP_DB;
}

async function spendOpen(request: Request, env: DropEnv, db: D1Database) {
  if (!(await spend(db, `opens ${new Date().toISOString().slice(0, 13)}`, await visitor(request, env), 1, LIMIT.opensPerHour))) {
    throw new HttpError(429, 'QR을 너무 많이 열었어요. 한 시간 뒤에 다시 열어 주세요.');
  }
}

/** 사진 명함 — PC가 올리고 휴대폰이 읽기만 합니다. */
async function handleGive(path: string, request: Request, env: DropEnv, db: D1Database): Promise<unknown> {
  if (path === '/drop/give/open') {
    await spendOpen(request, env, db);
    return createBox(db, { source: 'web', ...PHONE_GIVE, no: 1 });
  }
  const box = await boxBy(db, path === '/drop/give/upload' ? 'owner_hash' : 'phone_hash', bearer(request));
  if (!isGive(box) || !accepting(box)) throw new HttpError(410, 'QR 시간이 지났어요.');
  if (path === '/drop/give/upload') return phoneUpload(request, env, db, box);
  if (path === '/drop/give/status') {
    await db.prepare('update drop_boxes set opened = 1 where id = ?').bind(box.id).run();
    return { files: (await describeBoxes(db, [box]))[0].files.map(({ id, name }) => ({ id, name })) };
  }
  if (path === '/drop/give/file') return readFile(env, db, box, (await jsonBody(request)).fileId);
  throw new HttpError(404, '없는 주소예요.');
}

async function handleWeb(path: string, request: Request, env: DropEnv): Promise<unknown> {
  const db = database(env);
  if (path === '/drop/open') {
    const { kind } = await jsonBody(request);
    if (!isDropKind(kind)) throw new HttpError(400, '받을 칸을 골라 주세요.');
    await spendOpen(request, env, db);
    const no = 1 + (crypto.getRandomValues(new Uint32Array(1))[0] % 99);
    return createBox(db, { source: 'web', kind, no, exts: WEB_DROP.exts[kind], maxBytes: WEB_DROP.maxBytes, maxFiles: WEB_DROP.maxFiles, minutes: WEB_DROP.minutes });
  }

  if (path.startsWith('/drop/give/')) return handleGive(path, request, env, db);

  if (path.startsWith('/drop/phone/')) {
    const box = await boxBy(db, 'phone_hash', bearer(request));
    if (isGive(box)) throw new HttpError(410, 'QR 시간이 지났어요.');
    if (path === '/drop/phone/status') return phoneStatus(db, box);
    if (path === '/drop/phone/progress') return phoneProgress(db, box, await jsonBody(request));
    if (path === '/drop/phone/upload') return phoneUpload(request, env, db, box);
    throw new HttpError(404, '없는 주소예요.');
  }

  const box = await boxBy(db, 'owner_hash', bearer(request));
  const body = await jsonBody(request);
  if (path === '/drop/poll') return { ...(await describeBoxes(db, [box]))[0], live: accepting(box) };
  if (path === '/drop/file') return readFile(env, db, box, body.fileId);
  if (path === '/drop/done') return finishFile(env, db, box, body, body.fileId);
  if (path === '/drop/close') return closeBox(env, db, box);
  throw new HttpError(404, '없는 주소예요.');
}

async function assertDropKey(request: Request, env: DropEnv): Promise<void> {
  const want = env.DROP_PC_KEY ?? '';
  if (want.length < 24) throw new HttpError(503, 'QR 연결 열쇠(DROP_PC_KEY)가 설정되지 않았어요.');
  // 해시끼리 비교해 걸린 시간으로 열쇠를 알아내지 못하게 합니다.
  if ((await hash(request.headers.get('X-Drop-Key') ?? '')) !== (await hash(want))) throw new HttpError(401, 'QR 연결 열쇠가 맞지 않아요.');
}

function wholeNumber(value: unknown, max: number, what: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > max) throw new HttpError(400, `${what}은(는) 1~${max} 사이의 정수여야 해요.`);
  return value;
}

async function handlePc(path: string, request: Request, env: DropEnv): Promise<unknown> {
  await assertDropKey(request, env);
  const db = database(env);
  const body = await jsonBody(request);

  if (path === '/pc/drop/open') {
    if (!isDropKind(body.kind)) throw new HttpError(400, `kind는 ${Object.keys(DROP_KINDS).join('·')} 가운데 하나여야 해요.`);
    const exts = Array.isArray(body.exts) ? [...new Set(body.exts.map((ext) => String(ext).toLowerCase().replace(/^\./, '')))] : [];
    const unknown = exts.filter((ext) => !KNOWN_EXTS.includes(ext));
    if (exts.length === 0 || unknown.length > 0) throw new HttpError(400, unknown.length > 0 ? `받을 수 없는 형식이에요: ${unknown.join(', ').slice(0, 80)}` : 'exts가 필요해요.');
    const box = await createBox(db, {
      source: 'pc',
      kind: body.kind,
      no: wholeNumber(body.no, 99, 'no'),
      exts,
      maxBytes: wholeNumber(body.max_bytes, LIMIT.fileBytes, 'max_bytes'),
      maxFiles: wholeNumber(body.max_files, LIMIT.files, 'max_files'),
      minutes: wholeNumber(body.minutes, LIMIT.minutes, 'minutes'),
    });
    const site = (env.SITE_URL ?? '').replace(/\/*$/, '/');
    return { id: box.id, url: `${site}#/u?k=${box.phoneKey}` };
  }

  if (path === '/pc/drop/poll') {
    if (body.ids !== undefined && !Array.isArray(body.ids)) throw new HttpError(400, 'ids는 목록이어야 해요.');
    const ids = (body.ids as unknown[] | undefined)?.slice(0, 50).map(String);
    if (ids?.length === 0) return { boxes: [] };
    const found = ids
      ? db.prepare(`select * from drop_boxes where source = 'pc' and id in (${ids.map(() => '?').join(',')})`).bind(...ids)
      : db.prepare(`select * from drop_boxes where source = 'pc' and id in (select box_id from drop_files where state = 'ready') order by created_at limit 50`);
    return { boxes: await describeBoxes(db, (await found.all<Box>()).results) };
  }

  if (path === '/pc/drop/file') return readFile(env, db, await pcBox(db, body.id), body.file_id);
  if (path === '/pc/drop/done') return finishFile(env, db, await pcBox(db, body.id), body, body.file_id);
  if (path === '/pc/drop/close') return closeBox(env, db, await pcBox(db, body.id));
  throw new HttpError(404, '없는 주소예요.');
}

/** 파일을 주는 주소만 Response, 나머지는 JSON으로 보낼 값을 돌려줍니다. */
export function handleDrop(path: string, request: Request, env: DropEnv): Promise<unknown> {
  return path.startsWith('/pc/') ? handlePc(path, request, env) : handleWeb(path, request, env);
}

/** 1분마다 — 안 가져간 파일과 끝난 QR을 지웁니다. */
export async function cleanDrop(env: DropEnv, now = Date.now()): Promise<void> {
  const db = env.DROP_DB;
  if (!db) return;
  const { results } = await db
    .prepare(`select id from drop_boxes where (source = 'web' and coalesce(closed_at, expires_at) < case when kind = ? then ? else ? end) or (source = 'pc' and created_at < ?) limit 50`)
    .bind(PHONE_GIVE.kind, now, now - WEB_KEEP_MS, now - PC_KEEP_MS)
    .all<{ id: string }>();
  for (const { id } of results) await removeBox(env, db, id);
  await db.prepare('delete from drop_usage where created_at < ?').bind(now - 2 * DAY).run();
}
