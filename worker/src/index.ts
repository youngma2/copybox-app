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
 * 권한 판단은 모두 Supabase 쪽 RLS 에 맡깁니다 — 손님의 로그인 토큰으로 DB를 조회해
 * 보이지 않는 주문·파일이면 거절합니다. 서비스 키는 매일 파기(cron)에만 씁니다.
 */

import { AwsClient } from 'aws4fetch';

export interface Env {
  BUCKET: R2Bucket;
  R2_BUCKET: string;
  R2_ACCOUNT_ID: string;
  R2_ACCESS_KEY_ID: string;
  R2_SECRET_ACCESS_KEY: string;
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  ALLOWED_ORIGINS: string;
}

/** 한 파일 최대 크기 — 앱(src/config/files.ts)과 같은 값 */
export const MAX_FILE_BYTES = 200 * 1024 * 1024;
const UPLOAD_URL_SECONDS = 15 * 60;
const DOWNLOAD_URL_SECONDS = 10 * 60;
const BACKUP_URL_SECONDS = 60 * 60;

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

function corsHeaders(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get('Origin') ?? '';
  const allowed = env.ALLOWED_ORIGINS.split(',').map((value) => value.trim());
  return {
    'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : allowed[0] ?? '',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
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

const fileRole = (role: unknown): 'body' | 'cover' => (role === 'cover' ? 'cover' : 'body');
const fileSort = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(999, Math.max(1, Math.floor(value))) : 1;
function filePrefix(role: unknown, sortOrder: unknown): string {
  const seq = String(fileSort(sortOrder)).padStart(2, '0');
  return fileRole(role) === 'cover' ? `cover-${seq}` : seq;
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
  const rows = await db<{ storage_path: string | null; file_name: string }[]>(
    env,
    token,
    `order_files?select=storage_path,file_name&id=eq.${encodeURIComponent(body.fileId)}&limit=1`,
  );
  const file = rows[0];
  if (!file) throw new HttpError(404, '파일을 찾을 수 없어요.');
  if (!file.storage_path) throw new HttpError(410, '보관 기간이 지나 파기된 파일이에요.');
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
      const downloadName = `${orderNumber}_${row.role === 'cover' ? `표지${seq}` : seq}_${row.file_name}`;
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

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    if (request.method !== 'POST') return json(request, env, { error: '지원하지 않는 요청이에요.' }, 405);
    const path = new URL(request.url).pathname.replace(/\/+$/, '');
    try {
      if (path === '/upload-url') return await handleUploadUrl(request, env);
      if (path === '/complete') return await handleComplete(request, env);
      if (path === '/download-url') return await handleDownloadUrl(request, env);
      if (path === '/backup/files') return await handleBackupFiles(request, env);
      return json(request, env, { error: '없는 주소예요.' }, 404);
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      const message = error instanceof Error ? error.message : '알 수 없는 오류';
      return json(request, env, { error: message }, status);
    }
  },

  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(purgeDueFiles(env));
  },
};
