/**
 * 카피박스 파일 Worker (Cloudflare Workers + R2)
 *
 * 손님 PDF는 Worker를 거치지 않고 브라우저 → R2 로 바로 올라갑니다(서명 URL).
 * 그래서 Worker 요청 크기 제한(무료 100MB)에 걸리지 않고, 한 파일 최대 200MB까지 받습니다.
 *
 *   POST /upload-url   손님: 내 주문에 올릴 서명 URL 발급 (15분)
 *   POST /complete     손님: 업로드 확인 → 크기 검사 → order_files 에 주문자·주문과 연결해 기록
 *   POST /download-url 손님(본인 파일)·사장님: 내려받기 서명 URL (10분)
 *   POST /backup/files 사장님: 기간 안 파일 목록 + 내려받기 URL (백업용, 1시간)
 *   cron (매일)        파기 예정일이 지난 PDF를 R2에서 지우고 DB 기록을 '파기됨'으로 바꿉니다.
 *
 *   POST /card-picture 손님(결제하고 후기를 쓴 본인): 사진 명함용 그림 받기 주소 (10분)
 *   POST /proof-images 손님(보이는 시안만)·사장님: 시안 그림 보기 주소 (1시간)
 *   cron (매일)        보관 기간이 끝난 주문의 이름·연락처·주소 등을 지웁니다.
 *   cron (매일)        3년 보관이 끝나기 30일 전 손님께 메일로 알립니다 (info-notice.ts, AUTO_MAIL = "on" 일 때만).
 *   cron (매일)        14일 지난 '안 고른 시안' 그림·탈퇴 손님 시안 그림을 R2에서 지웁니다.
 *
 *   ── 매장 PC(3060 로컬 AI) 시안 연동 (schema_batch8·9.sql · docs/ai-proof-pc-api.md) ──
 *   POST /pc/jobs/next            PC: 새 작업 하나 가져가기 (영업시간 10초마다) · {"peek":true}면 연결 시험(안 가져감)
 *   POST /pc/jobs/previews        PC: 워터마크 시안 그림 올리기 → R2 저장, DB엔 주소만 → '사장님 확인 중'
 *                                 type "ready" = 확정 끝(확정 그림 한 장만, PDF는 3060 안에만)
 *   POST /pc/jobs/card-image      PC: 확정할 때 사진 명함용 앞면 PNG(워터마크 없음) → R2 저장. 결제하고 후기를 쓴 손님에게만 줌
 *   POST /pc/jobs/status          PC: 영민님이 3060에서 [접수함] → 상태만 (received)
 *   POST /pc/jobs/fail            PC: 실패 알림 (3번까지 다시 시도)
 *   POST /pc/jobs/progress        PC: 시안을 만드는 동안 단계와 숫자 (손님 화면 게이지, pc-progress.ts)
 *   PC는 헤더 `X-PC-Key` 로 인증합니다 (wrangler secret PC_API_KEY). 포트를 열 필요가 없습니다.
 *
 *   ── QR로 휴대폰 파일 받기 (drop.ts) ──
 *   POST /drop/*                  홈페이지 칸과 휴대폰 · POST /pc/drop/* 3060 (헤더 `X-Drop-Key`)
 *   cron (1분)                    안 가져간 파일과 끝난 QR 지우기
 *
 *   ── 주문 파일 보관 (3060·NAS, vault.ts · docs/order-file-vault-api.md) ──
 *   POST /pc/files/next · stored · restored · failed · deleted   PC: 하루 한 번 받아 두기, 꺼내기, 지우기
 *   cron (매일)                    3060·NAS 두 곳에 있다고 확인된 끝난 주문 파일을 R2에서 지웁니다.
 *
 *   ── 고객 알림 ──
 *   POST /notify/proof-ready      사장님: [고객에게 보내기]를 누를 때만 시안 알림 (처음엔 메일 → 나중에 알림톡)
 *   cron (1분)                    주문 접수·문의·답글 메일 (mail.ts, AUTO_MAIL = "on" 일 때만)
 *   POST /notify/ready-sms         사장님: [문자 보내기]를 누를 때만 [찾으러 오세요] 문자 (sms.ts, READY_SMS = "on" 일 때만) · -status 는 켜졌는지
 *   cron (1분)                    보낸 문자가 도착했는지 확인 (보내지는 않음)
 *
 * 권한 판단은 모두 Supabase 쪽 RLS 에 맡깁니다 — 손님의 로그인 토큰으로 DB를 조회해
 * 보이지 않는 주문·파일이면 거절합니다. 서비스 키는 매일 파기(cron)에만 씁니다.
 */

import { handleLogoLibrary } from './logo-library';
import { cleanLogoMarks, countLogoPicks, readLogoPicks } from './logo-picks';
import { AwsClient } from 'aws4fetch';
import { cleanDrop, handleDrop, type DropEnv } from './drop';
import { HttpError } from './http-error';
import { smsTextProblem } from '../../src/config/sms';
import { proofProductName } from '../../src/config/goods';
import { buildPcJob, cardPictureProblem, CARD_PICTURE_MAX_BYTES, FormatError, parseUpload, pickBackFile, pickLogoFile, type ClaimedRow, type ParsedImage, type ParsedUpload } from './pc-format';
import { customerHtml, escapeHtml, orderLink, sendMail, sendQueuedMail } from './mail';
import { sendInfoNotices, type NoticeEnv } from './info-notice';
import { checkSentSms, sendReadySms, smsEnabled } from './sms';
import { handlePcFiles, releaseStoredFiles, requestFromVault, vaultProblem, type VaultDeps } from './vault';
import { parseProgress } from './pc-progress';
import { cleanMirror, findGaps, lastMirroredAt, mirrorOrders, restoreGaps, type Rpc } from './mirror';

export interface Env extends DropEnv {
  BUCKET: R2Bucket;
  R2_BUCKET: string;
  R2_ACCOUNT_ID: string;
  R2_ACCESS_KEY_ID: string;
  R2_SECRET_ACCESS_KEY: string;
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  ALLOWED_ORIGINS: string;
  /** 매장 PC 전용 열쇠 (wrangler secret put PC_API_KEY) — 없으면 /pc/* 를 막습니다. */
  PC_API_KEY?: string;
  /** 고객 알림 방법 — email(지금) / alimtalk(나중) / off */
  NOTIFY_CHANNEL?: string;
  /** 시안 확인 화면 주소 앞부분 (예: https://copybox.newdnp.com/) */
  SITE_URL?: string;
  /** 메일 발송 (Resend) — wrangler secret put RESEND_API_KEY */
  RESEND_API_KEY?: string;
  /** 보내는 사람 (예: 카피박스 <proof@도메인>) */
  MAIL_FROM?: string;
  /** 주문·결제 사본 (Cloudflare D1) — 연결하지 않으면 사본 기능만 쉽니다. */
  MIRROR_DB?: D1Database;
  /** 사장님 메일 — DB 백업이나 주문 사본이 밀리거나 한 달 주문이 30건을 넘으면 알림 (wrangler secret put OWNER_EMAIL). 없으면 메일은 안 보냅니다. */
  OWNER_EMAIL?: string;
  /** 주문 접수·문의·답글 메일 스위치 — "on" 이 아니면 보내지 않습니다 (출시 때 켬). */
  AUTO_MAIL?: string;
  /** [찾으러 오세요] 문자 (NHN Cloud, sms.ts) — "on" 과 열쇠 두 개가 다 있어야 보냅니다. */
  READY_SMS?: string;
  NHN_SMS_APP_KEY?: string;
  NHN_SMS_SECRET_KEY?: string;
}

/** 한 파일 최대 크기 — 앱(src/config/files.ts)과 같은 값 */
const MAX_FILE_BYTES = 200 * 1024 * 1024;
const UPLOAD_URL_SECONDS = 15 * 60;
const DOWNLOAD_URL_SECONDS = 10 * 60;
const BACKUP_URL_SECONDS = 60 * 60;
/** wrangler.toml 의 1분 예약과 같은 값 */
const MINUTE_CRON = '* * * * *';

function corsHeaders(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get('Origin') ?? '';
  const allowed = env.ALLOWED_ORIGINS.split(',').map((value) => value.trim());
  return {
    'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : allowed[0] ?? '',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-File-Name, X-File-Sha256',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function json(request: Request, env: Env, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders(request, env) },
  });
}

/** 손님 로그인 토큰으로 PostgREST 를 부릅니다 (RLS 그대로 적용). */
async function db<T>(env: Env, token: string, path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: env.SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
      ...(init.headers ?? {}),
    },
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new HttpError(response.status === 401 ? 401 : 400, `DB 요청 실패 (${response.status}) ${detail.slice(0, 200)}`);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

async function currentUserId(env: Env, token: string): Promise<string> {
  const response = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw new HttpError(401, '로그인이 만료됐어요. 새로고침 후 다시 시도해 주세요.');
  const user = (await response.json()) as { id?: string };
  if (!user.id) throw new HttpError(401, '로그인 정보를 확인하지 못했어요.');
  return user.id;
}

function bearer(request: Request): string {
  const header = request.headers.get('Authorization') ?? '';
  const token = header.replace(/^Bearer\s+/i, '').trim();
  if (!token) throw new HttpError(401, '로그인이 필요합니다.');
  return token;
}

function s3(env: Env): AwsClient {
  return new AwsClient({
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    service: 's3',
    region: 'auto',
  });
}

function objectUrl(env: Env, key: string): URL {
  const path = key.split('/').map(encodeURIComponent).join('/');
  return new URL(`https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${env.R2_BUCKET}/${path}`);
}

async function presign(
  env: Env,
  key: string,
  method: 'PUT' | 'GET',
  seconds: number,
  options: { downloadName?: string; contentLength?: number } = {},
): Promise<string> {
  const url = objectUrl(env, key);
  url.searchParams.set('X-Amz-Expires', String(seconds));
  if (options.downloadName) {
    url.searchParams.set(
      'response-content-disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(options.downloadName)}`,
    );
  }
  const headers: Record<string, string> = {};
  // 올릴 때는 신청한 크기 그대로만 받도록 Content-Length 를 서명에 넣습니다.
  if (options.contentLength !== undefined) headers['content-length'] = String(options.contentLength);
  const signed = await s3(env).sign(url.toString(), {
    method,
    headers,
    aws: { signQuery: true, allHeaders: options.contentLength !== undefined },
  });
  return signed.url;
}

/** 파일 이름을 저장 경로에 안전한 글자로 바꿉니다 (한글은 그대로 둡니다). */
function safeName(name: string): string {
  const cleaned = name
    .normalize('NFC')
    .replace(/[\\/:*?"<>|#%\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(-120);
  return cleaned || 'file';
}

interface OrderRow {
  id: string;
  customer_id: string;
  order_number: string;
  status: string;
  customers?: { auth_user_id: string | null } | null;
}

/** 내 주문인지 확인 — RLS 로 보이는 주문 중, 연결된 손님 계정이 나인지까지 봅니다. */
async function ownOrder(env: Env, token: string, orderId: string): Promise<OrderRow> {
  const userId = await currentUserId(env, token);
  const rows = await db<OrderRow[]>(
    env,
    token,
    `orders?select=id,customer_id,order_number,status,customers(auth_user_id)&id=eq.${encodeURIComponent(orderId)}&limit=1`,
  );
  const order = rows[0];
  if (!order || order.customers?.auth_user_id !== userId) {
    throw new HttpError(403, '본인 주문에만 파일을 올릴 수 있어요.');
  }
  if (order.status === 'canceled') throw new HttpError(400, '취소된 주문에는 파일을 올릴 수 없어요.');
  return order;
}

/** 저장 경로 규칙 — orders/{손님 id}/{주문번호}/{랜덤}-{파일명}. DB(schema_batch6)도 같은 규칙을 검사합니다. */
function orderPrefix(order: Pick<OrderRow, 'customer_id' | 'order_number'>): string {
  return `orders/${order.customer_id}/${order.order_number}/`;
}

/** 손님이 올릴 수 있는 파일 종류 — 인쇄 PDF(print)는 PC만 올립니다. */
type CustomerFileRole = 'body' | 'cover' | 'logo' | 'sample' | 'back';
const fileRole = (role: unknown): CustomerFileRole =>
  role === 'cover' || role === 'logo' || role === 'sample' || role === 'back' ? role : 'body';
const fileSort = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(999, Math.max(1, Math.floor(value))) : 1;
function filePrefix(role: unknown, sortOrder: unknown): string {
  const seq = String(fileSort(sortOrder)).padStart(2, '0');
  const kind = fileRole(role);
  return kind === 'body' ? seq : `${kind}-${seq}`;
}

async function handleUploadUrl(request: Request, env: Env): Promise<Response> {
  const token = bearer(request);
  const body = (await request.json()) as { orderId?: string; fileName?: string; size?: number; role?: string; sortOrder?: number };
  if (!body.orderId || !body.fileName || typeof body.size !== 'number') {
    throw new HttpError(400, '주문 번호·파일 이름·크기가 필요해요.');
  }
  if (body.size <= 0 || body.size > MAX_FILE_BYTES) {
    throw new HttpError(400, '파일은 한 개당 200MB까지 올릴 수 있어요.');
  }
  const order = await ownOrder(env, token, body.orderId);
  // 이름 앞에 묶는 순서를 붙입니다 — 본문 01-, 02- … / 표지 cover-01- (앱 src/lib/order-files.ts 와 같은 규칙)
  const key = `${orderPrefix(order)}${filePrefix(body.role, body.sortOrder)}-${crypto.randomUUID().slice(0, 8)}-${safeName(body.fileName)}`;
  const uploadUrl = await presign(env, key, 'PUT', UPLOAD_URL_SECONDS, { contentLength: body.size });
  return json(request, env, { uploadUrl, key, expiresIn: UPLOAD_URL_SECONDS });
}

async function handleComplete(request: Request, env: Env): Promise<Response> {
  const token = bearer(request);
  const body = (await request.json()) as {
    orderId?: string;
    key?: string;
    fileName?: string;
    pages?: number | null;
    role?: string;
    sortOrder?: number;
  };
  if (!body.orderId || !body.key || !body.fileName) throw new HttpError(400, '업로드 정보가 부족해요.');
  const order = await ownOrder(env, token, body.orderId);
  if (!body.key.startsWith(orderPrefix(order))) throw new HttpError(403, '이 주문의 파일 경로가 아니에요.');

  const head = await env.BUCKET.head(body.key);
  if (!head) throw new HttpError(400, '올린 파일을 찾지 못했어요. 다시 올려 주세요.');
  if (head.size > MAX_FILE_BYTES) {
    await env.BUCKET.delete(body.key);
    throw new HttpError(400, '파일은 한 개당 200MB까지 올릴 수 있어요.');
  }

  // 손님의 토큰으로 기록 — RLS(본인 주문만) + 트리거(주문자 일치·경로 규칙)가 한 번 더 확인합니다.
  const rows = await db<unknown[]>(env, token, 'order_files', {
    method: 'POST',
    body: JSON.stringify({
      order_id: order.id,
      customer_id: order.customer_id,
      file_name: body.fileName.slice(0, 255),
      file_size: head.size,
      page_count: body.pages && body.pages > 0 ? Math.floor(body.pages) : null,
      role: fileRole(body.role),
      sort_order: fileSort(body.sortOrder),
      storage_path: body.key,
    }),
  });
  return json(request, env, rows[0] ?? null);
}

async function handleDownloadUrl(request: Request, env: Env): Promise<Response> {
  const token = bearer(request);
  const body = (await request.json()) as { fileId?: string };
  if (!body.fileId) throw new HttpError(400, '파일을 골라 주세요.');
  // RLS 덕분에 본인 파일 또는 사장님만 행이 보입니다.
  const rows = await db<{ storage_path: string | null; file_name: string; in_vault: boolean }[]>(
    env,
    token,
    `order_files?select=storage_path,file_name,in_vault&id=eq.${encodeURIComponent(body.fileId)}&limit=1`,
  );
  const file = rows[0];
  if (!file) throw new HttpError(404, '파일을 찾을 수 없어요.');
  if (!file.storage_path) throw new HttpError(410, '보관 기간이 지나 파기된 파일이에요.');
  // R2에 없으면 3060·NAS에 있는 사본을 꺼내 달라고 합니다. 화면은 잠시 뒤 다시 물어봅니다.
  const missing = !file.in_vault && !(await env.BUCKET.head(file.storage_path));
  if (file.in_vault || missing) {
    const vault = await requestFromVault(vaultDeps(env), body.fileId, missing);
    if (vault.state === 'waiting') return json(request, env, { preparing: true, pcOnline: vault.pc_online === true });
    if (vault.state === 'failed') throw new HttpError(503, '보관해 둔 파일을 꺼내지 못했어요. 10분쯤 뒤에 다시 눌러 주세요.');
    if (vault.state === 'missing') throw new HttpError(404, '파일을 찾지 못했어요. 문의를 남겨 주세요.');
  }
  const url = await presign(env, file.storage_path, 'GET', DOWNLOAD_URL_SECONDS, { downloadName: file.file_name });
  return json(request, env, { url, expiresIn: DOWNLOAD_URL_SECONDS });
}

interface BackupRow {
  id: string;
  file_name: string;
  file_size: number | null;
  storage_path: string | null;
  created_at: string;
  retain: boolean;
  role: string | null;
  sort_order: number | null;
  orders: { order_number: string; pdf_purge_at: string | null; customers: { name: string } | null } | null;
}

async function handleBackupFiles(request: Request, env: Env): Promise<Response> {
  const token = bearer(request);
  const staff = await db<boolean>(env, token, 'rpc/is_copybox_staff', { method: 'POST', body: '{}' });
  if (!staff) throw new HttpError(403, '사장님 계정만 백업할 수 있어요.');
  const body = (await request.json()) as { from?: string; to?: string };
  const params = [
    'select=id,file_name,file_size,storage_path,created_at,retain,role,sort_order,orders(order_number,pdf_purge_at,customers(name))',
    'storage_path=not.is.null',
    'in_vault=is.false', // 3060·NAS로 옮긴 파일은 그쪽에 이미 있습니다
    'order=created_at.asc',
    'limit=1000',
  ];
  if (body.from) params.push(`created_at=gte.${encodeURIComponent(body.from)}`);
  if (body.to) params.push(`created_at=lt.${encodeURIComponent(body.to)}`);
  const rows = await db<BackupRow[]>(env, token, `order_files?${params.join('&')}`);
  const files = await Promise.all(
    rows.map(async (row) => {
      const orderNumber = row.orders?.order_number ?? 'unknown';
      // 내려받을 때 이름: 주문번호_순서_파일명 (본문 01, 02… / 표지) — 받은 폴더에서 묶는 순서대로 정렬됩니다.
      const seq = String(row.sort_order ?? 1).padStart(2, '0');
      const label = row.role === 'cover' ? `표지${seq}` : row.role === 'logo' ? `로고${seq}` : row.role === 'sample' ? `기존명함${seq}` : row.role === 'back' ? `추천뒷면${seq}` : row.role === 'print' ? `인쇄용${seq}` : row.role === 'design' ? `시안용${seq}` : seq;
      const downloadName = `${orderNumber}_${label}_${row.file_name}`;
      return {
        id: row.id,
        orderNumber,
        customerName: row.orders?.customers?.name ?? '',
        fileName: row.file_name,
        fileSize: row.file_size,
        createdAt: row.created_at,
        // [보관] 체크한 파일은 파기하지 않으므로 파기 예정일이 없습니다.
        purgeAt: row.retain ? null : row.orders?.pdf_purge_at ?? null,
        retain: Boolean(row.retain),
        downloadName,
        url: await presign(env, row.storage_path as string, 'GET', BACKUP_URL_SECONDS, { downloadName }),
      };
    }),
  );
  return json(request, env, { files, expiresIn: BACKUP_URL_SECONDS });
}

/** 매일 — 파기 예정일이 지난 PDF를 R2에서 지우고 DB 기록을 '파기됨'으로 바꿉니다. */
async function purgeDueFiles(env: Env): Promise<void> {
  const service = env.SUPABASE_SERVICE_ROLE_KEY;
  const due = await db<{ file_id: string; storage_path: string }[]>(env, service, 'rpc/copybox_purge_due_pdfs', {
    method: 'POST',
    body: '{}',
  });
  for (const file of due) {
    await env.BUCKET.delete(file.storage_path);
    await db(env, service, 'rpc/copybox_mark_file_purged', {
      method: 'POST',
      body: JSON.stringify({ p_file_id: file.file_id }),
    });
  }
}

/** 매일 — 보관 기간이 끝난 주문의 이름·연락처·주소 등을 지웁니다 (규칙은 schema_batch21.sql). 파일·시안 그림은 다음 날까지 이어서 지웁니다. */
async function purgeDuePersonalInfo(env: Env): Promise<void> {
  await db<number>(env, env.SUPABASE_SERVICE_ROLE_KEY, 'rpc/copybox_purge_due_personal_info', { method: 'POST', body: '{}' });
}

/** 매일 — 파기 예정일이 지난 주문의 방문 수령 사진(DB에 저장)을 지웁니다. [받았어요] 시각은 남습니다. */
async function purgeDuePickupPhotos(env: Env): Promise<void> {
  await db<number>(env, env.SUPABASE_SERVICE_ROLE_KEY, 'rpc/copybox_purge_due_pickup_photos', { method: 'POST', body: '{}' });
}

/* ------------------------------------------------------------------ */
/* 매장 PC(로컬 AI · 3060) 시안 연동 — 형식: worker/src/pc-format.ts       */
/* ------------------------------------------------------------------ */

const PC_FILE_URL_SECONDS = 10 * 60;
/** 시안 그림 보기 주소 유효 시간 (손님·사장님 화면) */
const PROOF_IMAGE_URL_SECONDS = 60 * 60;

/** 같은 길이로 비교해 시간 차이로 열쇠를 알아내지 못하게 합니다. */
function safeEqual(a: string, b: string): boolean {
  const left = new TextEncoder().encode(a);
  const right = new TextEncoder().encode(b);
  let diff = left.length ^ right.length;
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) diff |= (left[i] ?? 0) ^ (right[i] ?? 0);
  return diff === 0;
}

function assertPc(request: Request, env: Env): void {
  const key = request.headers.get('X-PC-Key') ?? '';
  if (!env.PC_API_KEY || env.PC_API_KEY.length < 24) throw new HttpError(503, 'PC 연결 열쇠(PC_API_KEY)가 설정되지 않았어요.');
  if (!safeEqual(key, env.PC_API_KEY)) throw new HttpError(401, 'PC 열쇠가 맞지 않아요.');
}

function rpcService<T>(env: Env, name: string, args: Record<string, unknown>): Promise<T> {
  return db<T>(env, env.SUPABASE_SERVICE_ROLE_KEY, `rpc/${name}`, { method: 'POST', body: JSON.stringify(args) });
}

const vaultDeps = (env: Env): VaultDeps => ({
  bucket: env.BUCKET,
  rpc: (name, args) => rpcService(env, name, args),
  paths: (ids) =>
    db(env, env.SUPABASE_SERVICE_ROLE_KEY, `order_files?select=id,storage_path&storage_path=not.is.null&id=in.(${ids.join(',')})`),
  waitingMd5: async (fileId) => {
    const rows = await db<{ md5: string | null }[]>(env, env.SUPABASE_SERVICE_ROLE_KEY, `file_vault?select=md5&requested_at=not.is.null&file_id=eq.${fileId}&limit=1`);
    return rows[0]?.md5 ?? null;
  },
  presign: (key, method, seconds, contentLength) => presign(env, key, method, seconds, { contentLength }),
});

interface JobRow {
  id: string;
  kind: string;
  status: string;
  orders: { customer_id: string; order_number: string } | null;
}

async function claimedJob(env: Env, jobId: string, kind: string): Promise<JobRow> {
  const rows = await db<JobRow[]>(
    env,
    env.SUPABASE_SERVICE_ROLE_KEY,
    `ai_proof_jobs?select=id,kind,status,orders(customer_id,order_number)&id=eq.${jobId}&limit=1`,
  );
  const job = rows[0];
  if (!job || job.status !== 'claimed' || job.kind !== kind || !job.orders) throw new HttpError(409, '가져간 작업이 아니에요.');
  return job;
}

/** 시안 그림 저장 경로 — proofs/{손님 id}/{주문번호}/… (DB 함수도 같은 앞부분을 검사) */
function proofPrefix(order: { customer_id: string; order_number: string }): string {
  return `proofs/${order.customer_id}/${order.order_number}/`;
}

async function handlePc(path: string, request: Request, env: Env): Promise<Response> {
  assertPc(request, env);
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;

  if (path.startsWith('/pc/files/')) {
    const result = await handlePcFiles(path, body, vaultDeps(env));
    if ('error' in result) throw new HttpError(result.status, result.error);
    return json(request, env, result.body);
  }

  if (path === '/pc/jobs/next') {
    const agent = String(body.pc ?? body.agent ?? '').slice(0, 80);
    // 연결 시험: 가져가지 않고 있는지만
    if (body.peek === true) {
      const peek = await rpcService<Record<string, unknown>>(env, 'copybox_pc_claim_job', { p_agent: agent, p_peek: true });
      const queued = Number(peek?.queued ?? 0);
      return json(request, env, {
        job: queued > 0 ? { job_id: peek.job_id, type: peek.type === 'make_print_pdf' ? 'confirm' : 'previews', order_number: peek.order_number } : null,
        peek: true,
        queued,
      });
    }
    const row = await rpcService<ClaimedRow | null>(env, 'copybox_pc_claim_job', { p_agent: agent, p_peek: false });
    if (!row) return json(request, env, { job: null });
    // 로고·기존 명함 사진은 10분짜리 받기 주소로만 넘깁니다 (저장 경로는 숨김).
    const files = await Promise.all(
      (row.files ?? []).map(async (file) => ({
        role: file.role,
        name: file.name,
        url: await presign(env, file.storage_path, 'GET', PC_FILE_URL_SECONDS, { downloadName: file.name }),
      })),
    );
    const logo = pickLogoFile(row.files ?? []);
    const logoUrl = logo ? await presign(env, logo.storage_path, 'GET', PC_FILE_URL_SECONDS, { downloadName: logo.name }) : null;
    const back = pickBackFile(row.files ?? []);
    const backUrl = back ? await presign(env, back.storage_path, 'GET', PC_FILE_URL_SECONDS, { downloadName: back.name }) : null;
    return json(request, env, { job: buildPcJob(row, logoUrl, files, backUrl) });
  }

  // 시안 그림 올리기 — 그림은 R2에, DB엔 주소만 (③). 확정 끝(ready)도 같은 주소로 그림 한 장만.
  if (path === '/pc/jobs/previews') {
    let upload: ParsedUpload;
    try {
      upload = parseUpload(body);
    } catch (error) {
      if (error instanceof FormatError) throw new HttpError(400, error.message);
      throw error;
    }
    if (upload.type === 'redrawn') throw new HttpError(400, "카피박스는 아직 '다시 그리기(redraw)' 작업을 보내지 않아요.");
    const kind = upload.type === 'ready' ? 'make_print_pdf' : 'make_previews';
    const job = await claimedJob(env, upload.jobId, kind);
    const order = job.orders!;
    if (upload.orderNumber && upload.orderNumber !== order.order_number) throw new HttpError(409, '주문번호가 작업과 맞지 않아요.');

    const stored: string[] = [];
    const put = async (image: ParsedImage, name: string): Promise<string> => {
      const key = `${proofPrefix(order)}${upload.type === 'ready' ? 'final' : `r${upload.round}`}-${name}-${crypto.randomUUID().slice(0, 8)}.${image.ext}`;
      await env.BUCKET.put(key, image.bytes, { httpMetadata: { contentType: image.contentType } });
      stored.push(key);
      return key;
    };
    try {
      const items = [];
      for (const draft of upload.drafts) {
        const imageKey = await put(draft.front, `${draft.no}-front`);
        const backKey = draft.back ? await put(draft.back, `${draft.no}-back`) : null;
        items.push({ image_key: imageKey, back_key: backKey, meta: draft.meta, name: `시안_${upload.round}-${draft.no}.${draft.front.ext}` });
      }
      const count =
        upload.type === 'ready'
          ? await rpcService<number>(env, 'copybox_pc_add_ready', { p_job_id: upload.jobId, p_item: { ...items[0], name: `확정시안.${upload.drafts[0].front.ext}` } })
          : await rpcService<number>(env, 'copybox_pc_add_previews', { p_job_id: upload.jobId, p_drafts: items });
      // 그사이 고객이 확정해 작업이 취소됐으면(count 0) 올린 그림은 지웁니다.
      if (!count) await Promise.all(stored.map((key) => env.BUCKET.delete(key)));
      return json(request, env, { ok: true, count });
    } catch (error) {
      await Promise.all(stored.map((key) => env.BUCKET.delete(key).catch(() => undefined)));
      throw error;
    }
  }

  // ② 확정 PDF는 받지 않음 — 영민님이 3060에서 [접수함]을 누르면 상태만
  if (path === '/pc/jobs/status') {
    const orderNumber = typeof body.order_number === 'string' ? body.order_number.slice(0, 40) : '';
    if (!orderNumber) throw new HttpError(400, '주문번호(order_number)가 필요해요.');
    if (body.status !== 'received') throw new HttpError(400, "status는 'received'(접수함)만 받아요.");
    await rpcService<boolean>(env, 'copybox_pc_set_status', { p_order_number: orderNumber, p_status: 'received' });
    return json(request, env, { ok: true });
  }

  // 늦게 왔거나 이미 끝난 작업의 것이면 DB가 버립니다. 3060은 할 일이 없으므로 똑같이 ok 로 답합니다.
  if (path === '/pc/jobs/progress') {
    await rpcService<boolean>(env, 'copybox_pc_set_progress', { ...parseProgress(body) });
    return json(request, env, { ok: true });
  }

  if (path === '/pc/jobs/fail') {
    const jobId = String(body.job_id ?? body.jobId ?? '');
    if (!/^[0-9a-f-]{36}$/i.test(jobId)) throw new HttpError(400, '작업 번호(job_id)가 필요해요.');
    const reason = body.reason ?? body.error;
    const args = { p_job_id: jobId, p_error: typeof reason === 'string' ? reason.slice(0, 500) : '알 수 없는 오류' };
    // 용지와 시안이 안 맞으면 다시 해도 똑같으므로 손님이 다시 고르게 합니다.
    if (body.code === 'paper' && (await rpcService<boolean>(env, 'copybox_pc_paper_mismatch', args))) {
      return json(request, env, { ok: true, repick: true });
    }
    // 모르는 용지는 되풀이하지 않고 멈춰 관리 화면에 알립니다.
    await rpcService<void>(env, body.code === 'paper_unknown' ? 'copybox_pc_stop_job' : 'copybox_pc_fail_job', args);
    return json(request, env, { ok: true });
  }

  if (path === '/pc/jobs/print-upload-url' || path === '/pc/jobs/print-complete') {
    throw new HttpError(410, '확정 PDF는 카피박스에 올리지 않아요 (3060 안에만). 확정 그림은 /pc/jobs/previews type "ready", 접수는 /pc/jobs/status.');
  }

  throw new HttpError(404, '없는 주소예요.');
}

/** 3060 — 확정할 때 사진 명함용 앞면 PNG. 본문이 그림 그대로라 handlePc(JSON)와 따로 받습니다. */
async function handleCardImage(request: Request, env: Env): Promise<Response> {
  assertPc(request, env);
  const query = new URL(request.url).searchParams;
  const jobId = query.get('job_id') ?? '';
  if (!/^[0-9a-f-]{36}$/i.test(jobId)) throw new HttpError(400, '작업 번호(job_id)가 필요해요.');
  if (query.get('side') !== 'front') throw new HttpError(400, "side는 'front'(앞면)만 받아요.");
  if (Number(request.headers.get('Content-Length') ?? 0) > CARD_PICTURE_MAX_BYTES) throw new HttpError(413, '그림이 너무 커요.');
  const bytes = new Uint8Array(await request.arrayBuffer());
  const problem = cardPictureProblem(bytes);
  if (problem) throw new HttpError(400, problem);
  const order = (await claimedJob(env, jobId, 'make_print_pdf')).orders!;
  const key = `${proofPrefix(order)}card-${crypto.randomUUID()}.png`;
  await env.BUCKET.put(key, bytes, { httpMetadata: { contentType: 'image/png' } });
  try {
    const old = await rpcService<string | null>(env, 'copybox_pc_set_card_picture', { p_job_id: jobId, p_image_key: key });
    if (old) await env.BUCKET.delete(old);
  } catch (error) {
    await env.BUCKET.delete(key).catch(() => undefined);
    throw error;
  }
  return json(request, env, { ok: true });
}

/** 손님 — 사진 명함용 그림 받기 주소. 결제·후기·본인인지는 DB가 판단합니다. */
async function handleCardPicture(request: Request, env: Env): Promise<Response> {
  const token = bearer(request);
  const body = (await request.json()) as { orderId?: string };
  if (!body.orderId || !/^[0-9a-f-]{36}$/i.test(body.orderId)) throw new HttpError(400, '주문을 골라 주세요.');
  const key = await db<string | null>(env, token, 'rpc/copybox_my_card_picture', { method: 'POST', body: JSON.stringify({ p_order_id: body.orderId }) });
  if (!key) throw new HttpError(404, '사진 명함 그림이 없어요.');
  return json(request, env, { url: await presign(env, key, 'GET', DOWNLOAD_URL_SECONDS), expiresIn: DOWNLOAD_URL_SECONDS });
}

/** 매일 — 보관 기간이 끝난 사진 명함용 그림을 R2에서 지웁니다. */
async function purgeDueCardPictures(env: Env): Promise<void> {
  const due = await rpcService<{ order_id: string; image_key: string }[]>(env, 'copybox_due_card_pictures', {});
  for (const row of due) {
    await env.BUCKET.delete(row.image_key);
    await rpcService<void>(env, 'copybox_card_picture_purged', { p_order_id: row.order_id, p_image_key: row.image_key });
  }
}

/** 손님·사장님 — 시안 그림 보기 주소 (보이는 시안만: 권한은 DB RLS가 판단) */
async function handleProofImages(request: Request, env: Env): Promise<Response> {
  const token = bearer(request);
  const body = (await request.json()) as { orderId?: string };
  if (!body.orderId || !/^[0-9a-f-]{36}$/i.test(body.orderId)) throw new HttpError(400, '주문을 골라 주세요.');
  const rows = await db<{ id: string; image_key: string | null; back_key: string | null }[]>(
    env,
    token,
    `card_proof_logs?select=id,image_key,back_key&order_id=eq.${body.orderId}&image_key=not.is.null&limit=200`,
  );
  const images: Record<string, { front: string; back: string | null }> = {};
  for (const row of rows) {
    if (!row.image_key) continue;
    images[row.id] = {
      front: await presign(env, row.image_key, 'GET', PROOF_IMAGE_URL_SECONDS),
      back: row.back_key ? await presign(env, row.back_key, 'GET', PROOF_IMAGE_URL_SECONDS) : null,
    };
  }
  return json(request, env, { images, expiresIn: PROOF_IMAGE_URL_SECONDS });
}

/** 매일 — 14일 지난 '안 고른 시안' 그림과 탈퇴 손님 시안 그림을 R2에서 지웁니다 (3060 정리 규칙과 같음). */
async function purgeDueProofImages(env: Env): Promise<void> {
  const service = env.SUPABASE_SERVICE_ROLE_KEY;
  const due = await db<{ log_id: string; image_key: string; back_key: string | null }[]>(env, service, 'rpc/copybox_purge_due_proof_images', {
    method: 'POST',
    body: '{}',
  });
  for (const row of due) {
    await env.BUCKET.delete(row.image_key);
    if (row.back_key) await env.BUCKET.delete(row.back_key);
    await db(env, service, 'rpc/copybox_mark_proof_image_purged', { method: 'POST', body: JSON.stringify({ p_log_id: row.log_id }) });
  }
}

/* ------------------------------------------------------------------ */
/* 고객 알림 — 시안 준비 (처음엔 메일, 나중에 카카오 알림톡)                  */
/* ------------------------------------------------------------------ */

interface ProofReadyMessage {
  to: { name: string; email: string | null; phone: string };
  orderNumber: string;
  /** 명함 · 봉투 · 전단지 */
  item: string;
  link: string;
}

/** 알림 보내기 — 방법이 바뀌어도(메일 → 알림톡) 이 함수 하나만 고칩니다. */
async function sendProofReady(env: Env, message: ProofReadyMessage): Promise<{ channel: string; detail: string }> {
  const channel = (env.NOTIFY_CHANNEL ?? 'email').trim();
  if (channel === 'email') {
    if (!env.RESEND_API_KEY || !env.MAIL_FROM) throw new HttpError(501, '메일 발송 설정(RESEND_API_KEY·MAIL_FROM)이 아직 없어요.');
    if (!message.to.email) throw new HttpError(400, '고객 이메일이 없어 메일 알림을 보낼 수 없어요. 안내 문구를 복사해 문자로 보내 주세요.');
    const response = await sendMail(env, {
      to: message.to.email,
      subject: `[카피박스] ${message.item} 시안 확인 요청 - ${message.orderNumber}`,
      html: customerHtml(
        `<p>${escapeHtml(message.to.name)}님, 주문하신 ${message.item} 시안이 준비됐어요.</p>\n<p>아래 버튼을 누르면 시안 확인 화면으로 바로 들어가요.</p>`,
        { label: '시안 확인하기', link: message.link },
        message.orderNumber,
      ),
    });
    if (!response.ok) throw new HttpError(502, `메일을 보내지 못했어요 (${response.status}).`);
    return { channel, detail: 'sent' };
  }
  if (channel === 'alimtalk') {
    // 나중에: 카카오 알림톡(비즈 채널·템플릿 승인 후) — 같은 message 로 보내면 됩니다.
    throw new HttpError(501, '알림톡은 아직 연결 전이에요.');
  }
  throw new HttpError(501, '고객 알림이 꺼져 있어요.');
}

/* ------------------------------------------------------------------ */
/* 주문·결제 사본                                                        */

const mirrorRpc = (env: Env): Rpc => (name, args) => rpcService(env, name, args);

async function handleMirror(path: string, request: Request, env: Env): Promise<Response> {
  const token = bearer(request);
  const staff = await db<boolean>(env, token, 'rpc/is_copybox_staff', { method: 'POST', body: '{}' });
  if (!staff) throw new HttpError(403, '사장님 계정만 볼 수 있어요.');
  const d1 = env.MIRROR_DB;
  if (path === '/mirror/status') return json(request, env, { enabled: Boolean(d1), lastSavedAt: d1 ? await lastMirroredAt(d1) : null });
  if (!d1) throw new HttpError(501, '주문 사본 보관이 아직 연결 전이에요.');
  if (path === '/mirror/check') {
    const { gaps, withdrawn } = await findGaps(d1, mirrorRpc(env));
    return json(request, env, {
      gaps: gaps.map(({ payload: _payload, ...gap }) => gap),
      withdrawnCount: (await stillActive(env, withdrawn)).length,
    });
  }
  if (path === '/mirror/restore') {
    // 백업 뒤에 탈퇴한 손님부터 다시 탈퇴 처리합니다.
    const active = await stillActive(env, (await findGaps(d1, mirrorRpc(env))).withdrawn);
    for (const id of active.slice(0, 10)) {
      await db(env, token, 'rpc/copybox_delete_my_data', { method: 'POST', body: JSON.stringify({ p_customer_id: id }) });
    }
    const result = await restoreGaps(d1, mirrorRpc(env));
    return json(request, env, { ...result, withdrawnCount: Math.min(active.length, 10), remaining: result.remaining + Math.max(0, active.length - 10) });
  }
  return json(request, env, { error: '없는 주소예요.' }, 404);
}

/** 사본에서는 탈퇴했는데 DB에는 아직 탈퇴 전으로 있는 손님 */
async function stillActive(env: Env, ids: string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = await db<{ id: string }[]>(
    env,
    env.SUPABASE_SERVICE_ROLE_KEY,
    `customers?select=id&deleted_at=is.null&id=in.(${ids.slice(0, 200).join(',')})`,
  );
  return rows.map((row) => row.id);
}

/** 주문 사본이 한 시간 넘게 밀렸으면 이유를 돌려줍니다. */
async function lateMirror(env: Env): Promise<string | null> {
  if (!env.MIRROR_DB) return null;
  const rows = await db<{ queued_at: string }[]>(
    env,
    env.SUPABASE_SERVICE_ROLE_KEY,
    'order_mirror_queue?select=queued_at&order=queued_at.asc&limit=1',
  ).catch(() => null);
  if (!rows) return '주문 사본 목록을 읽지 못했어요.';
  const oldest = rows[0]?.queued_at;
  return oldest && Date.now() - Date.parse(oldest) > 60 * 60 * 1000 ? '주문 사본이 한 시간 넘게 밀려 있어요. Cloudflare 상태를 확인해 주세요.' : null;
}

/** 매장 PC 백업(새벽 3시 30분) 뒤인 4시에 확인 — 하루 넘게 성공이 없으면 사장님께 메일 (PC가 꺼져 있어도 알 수 있게) */
const BACKUP_LATE_MS = 24 * 60 * 60 * 1000;

async function alertLateBackup(env: Env): Promise<void> {
  if (!env.OWNER_EMAIL || !env.RESEND_API_KEY || !env.MAIL_FROM) return;
  const problems: string[] = [];
  const mirror = await lateMirror(env);
  if (mirror) problems.push(mirror);
  const vault = await vaultProblem(vaultDeps(env));
  if (vault) problems.push(vault);
  try {
    const rows = await db<{ created_at: string; ok: boolean }[]>(
      env,
      env.SUPABASE_SERVICE_ROLE_KEY,
      'backup_runs?select=created_at,ok&ok=is.true&order=created_at.desc&limit=1',
    );
    const lastOk = rows[0]?.created_at;
    if (!lastOk || Date.now() - Date.parse(lastOk) > BACKUP_LATE_MS) {
      const last = lastOk
        ? `마지막으로 성공한 DB 백업은 ${new Date(lastOk).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}이에요.`
        : '성공한 DB 백업 기록이 아직 없어요.';
      problems.push(`${last} 매장 PC와 NAS가 켜져 있는지 보고, PC 바탕화면의 [카피박스 지금 백업]을 더블클릭해 주세요.`);
    }
  } catch {
    problems.push('백업 기록을 읽지 못했어요. DB가 멈췄을 수도 있어요.');
  }
  if (problems.length === 0) return;
  const response = await mailOwner(env, '[카피박스] 백업을 확인해 주세요', problems.join('\n'));
  if (!response.ok) console.error(`백업 알림 메일 실패 (${response.status})`);
}

/** 사장님께만 보내는 메일 */
function mailOwner(env: Env, subject: string, text: string): Promise<Response> {
  return sendMail(env, { to: env.OWNER_EMAIL!, subject, text });
}

/** 한 달 주문이 이 건수를 넘으면 알림 — 앱(src/lib/order.ts)과 같은 값 */
const MONTHLY_ORDER_ALERT = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const KST_MS = 9 * 60 * 60 * 1000;

/**
 * 매일 새벽 4시 — 한 달 주문이 30건을 넘으면 사장님께 메일 한 번 (택배사 계약을 알아볼 때).
 * '어제'가 든 달을 세므로, 말일에 넘어도 다음 달 1일 새벽에 잡힙니다. 메일이 실패하면 적지 않아 다음 날 다시 보냅니다.
 */
async function alertBusyMonth(env: Env, now: number): Promise<void> {
  if (!env.OWNER_EMAIL || !env.RESEND_API_KEY || !env.MAIL_FROM) return;
  const service = env.SUPABASE_SERVICE_ROLE_KEY;
  const yesterday = new Date(now - DAY_MS + KST_MS);
  const [year, monthIndex] = [yesterday.getUTCFullYear(), yesterday.getUTCMonth()];
  const month = yesterday.toISOString().slice(0, 7);
  const monthStart = (index: number) => new Date(Date.UTC(year, index, 1) - KST_MS).toISOString();
  try {
    const sent = await db<unknown[]>(env, service, `monthly_order_alerts?select=month&month=eq.${month}&limit=1`);
    if (sent.length > 0) return;
    const orders = await db<unknown[]>(
      env,
      service,
      `orders?select=id&payment_status=neq.unpaid&status=neq.canceled&created_at=gte.${monthStart(monthIndex)}&created_at=lt.${monthStart(monthIndex + 1)}&limit=1000`,
    );
    if (orders.length <= MONTHLY_ORDER_ALERT) return;
    const response = await mailOwner(
      env,
      `[카피박스] ${monthIndex + 1}월 주문이 ${MONTHLY_ORDER_ALERT}건을 넘었어요`,
      `${monthIndex + 1}월 주문이 ${orders.length}건이에요(취소 제외).\n대한통운 같은 택배사와 계약을 알아볼 때예요.\n이 메일은 한 달에 한 번만 보내요.`,
    );
    if (!response.ok) throw new Error(`메일 실패 (${response.status})`);
    await db(env, service, 'monthly_order_alerts', { method: 'POST', body: JSON.stringify({ month, order_count: orders.length }) });
  } catch (error) {
    // 같이 도는 파기·백업 확인을 막지 않게 여기서 끝냅니다.
    console.error('월 주문 알림 실패', error);
  }
}

async function handleNotifyProofReady(request: Request, env: Env): Promise<Response> {
  const token = bearer(request);
  const staff = await db<boolean>(env, token, 'rpc/is_copybox_staff', { method: 'POST', body: '{}' });
  if (!staff) throw new HttpError(403, '사장님 계정만 알림을 보낼 수 있어요.');
  const body = (await request.json()) as { orderId?: string };
  if (!body.orderId) throw new HttpError(400, '주문을 골라 주세요.');
  const rows = await db<{ id: string; order_number: string; product: string; proof_status: string; customers: { name: string; email: string | null; phone: string } | null }[]>(
    env,
    token,
    `orders?select=id,order_number,product,proof_status,customers(name,email,phone)&id=eq.${encodeURIComponent(body.orderId)}&limit=1`,
  );
  const order = rows[0];
  if (!order || !order.customers) throw new HttpError(404, '주문을 찾을 수 없어요.');
  // [고객에게 보내기](시안 확인) 뒤에만 — 확인 전 시안을 알리지 않습니다.
  if (order.proof_status !== 'requested') throw new HttpError(400, '시안을 확인해 고객에게 공개한 뒤에 알릴 수 있어요.');
  const link = orderLink(env, await rpcService<string>(env, 'copybox_order_key', { p_order_id: order.id }));
  let result: { channel: string; detail: string };
  try {
    result = await sendProofReady(env, { to: order.customers, orderNumber: order.order_number, item: proofProductName(order.product), link });
  } catch (error) {
    await db(env, env.SUPABASE_SERVICE_ROLE_KEY, 'notification_logs', {
      method: 'POST',
      body: JSON.stringify({ order_id: order.id, channel: env.NOTIFY_CHANNEL === 'alimtalk' ? 'alimtalk' : 'email', ok: false, detail: error instanceof Error ? error.message.slice(0, 300) : 'error' }),
    }).catch(() => undefined);
    throw error;
  }
  await db(env, env.SUPABASE_SERVICE_ROLE_KEY, 'notification_logs', {
    method: 'POST',
    body: JSON.stringify({ order_id: order.id, channel: result.channel, ok: true, detail: result.detail }),
  });
  return json(request, env, { ok: true, channel: result.channel });
}

/** 사장님 — [찾으러 오세요] 문자. 화면에서 받는 번호와 문구를 확인하고 누를 때만 옵니다. */
async function handleReadySms(path: string, request: Request, env: Env): Promise<Response> {
  const token = bearer(request);
  const staff = await db<boolean>(env, token, 'rpc/is_copybox_staff', { method: 'POST', body: '{}' });
  if (!staff) throw new HttpError(403, '사장님 계정만 문자를 보낼 수 있어요.');
  if (path === '/notify/ready-sms-status') return json(request, env, { enabled: smsEnabled(env) });
  if (!smsEnabled(env)) throw new HttpError(501, '문자 보내기가 꺼져 있어요. 문자 앱이나 문구 복사로 보내 주세요.');
  const body = (await request.json()) as { orderId?: string; requestId?: string; phone?: string; text?: string; again?: boolean };
  if (!body.orderId || !body.requestId || !body.phone || typeof body.text !== 'string') throw new HttpError(400, '문자 내용이 부족해요.');
  const problem = smsTextProblem(body.text);
  if (problem) throw new HttpError(400, problem);
  const staffRpc: Rpc = (name, args) =>
    db<never>(env, token, `rpc/${name}`, { method: 'POST', body: JSON.stringify(args) }).catch((error: Error) => {
      // DB가 거절한 이유(한글 안내)만 화면에 보여 줍니다.
      const said = error.message.match(/"message":\s*"([^"]+)"/)?.[1];
      throw said ? new HttpError(400, said) : error;
    });
  const { status, detail } = await sendReadySms(env, staffRpc, mirrorRpc(env), {
    orderId: body.orderId,
    requestId: body.requestId,
    phone: body.phone,
    text: body.text,
    again: body.again === true,
  });
  return json(request, env, { status, detail });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    const path = new URL(request.url).pathname.replace(/\/+$/, '');
    // 표를 아직 안 만들었어도 추천은 목록 차례대로 나오게
    if (path === '/logo-library/picks.json' && request.method === 'GET') return json(request, env, await readLogoPicks(env).catch(() => ({})));
    const plate = await handleLogoLibrary(path, request, env.BUCKET);
    if (plate) return plate;
    if (request.method !== 'POST') return json(request, env, { error: '지원하지 않는 요청이에요.' }, 405);
    try {
      if (path === '/upload-url') return await handleUploadUrl(request, env);
      if (path === '/complete') return await handleComplete(request, env);
      if (path === '/download-url') return await handleDownloadUrl(request, env);
      if (path === '/backup/files') return await handleBackupFiles(request, env);
      if (path.startsWith('/mirror/')) return await handleMirror(path, request, env);
      if (path === '/proof-images') return await handleProofImages(request, env);
      if (path === '/logo-library/count') return json(request, env, await countLogoPicks(request, env));
      if (path.startsWith('/drop/') || path.startsWith('/pc/drop/')) {
        const result = await handleDrop(path, request, env);
        if (!(result instanceof Response)) return json(request, env, result);
        for (const [name, value] of Object.entries(corsHeaders(request, env))) result.headers.set(name, value);
        return result;
      }
      if (path === '/card-picture') return await handleCardPicture(request, env);
      if (path === '/pc/jobs/card-image') return await handleCardImage(request, env);
      if (path.startsWith('/pc/')) return await handlePc(path, request, env);
      if (path === '/notify/proof-ready') return await handleNotifyProofReady(request, env);
      if (path === '/notify/ready-sms' || path === '/notify/ready-sms-status') return await handleReadySms(path, request, env);
      return json(request, env, { error: '없는 주소예요.' }, 404);
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      const message = error instanceof Error ? error.message : '알 수 없는 오류';
      return json(request, env, { error: message }, status);
    }
  },

  async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    if (event.cron === MINUTE_CRON) {
      ctx.waitUntil(sendQueuedMail(env, mirrorRpc(env)));
      ctx.waitUntil(checkSentSms(env, mirrorRpc(env)));
      ctx.waitUntil(cleanDrop(env));
      if (env.MIRROR_DB) ctx.waitUntil(mirrorOrders(env.MIRROR_DB, mirrorRpc(env)));
      return;
    }
    ctx.waitUntil(
      Promise.all([
        purgeDuePersonalInfo(env),
        sendInfoNotices(env as NoticeEnv, mirrorRpc(env), event.scheduledTime),
        purgeDueFiles(env),
        purgeDueProofImages(env),
        purgeDueCardPictures(env),
        releaseStoredFiles(vaultDeps(env)),
        purgeDuePickupPhotos(env),
        alertLateBackup(env),
        // 표를 아직 안 만들었어도 다른 청소가 멈추지 않게
        cleanLogoMarks(env).catch(() => undefined),
        alertBusyMonth(env, event.scheduledTime),
        env.MIRROR_DB ? cleanMirror(env.MIRROR_DB, mirrorRpc(env)) : undefined,
      ]),
    );
  },
};
