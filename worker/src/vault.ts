/**
 * 주문 파일 보관 — 원본은 3060(매장 PC)과 NAS에, R2는 작업하는 동안만 (영민님 2026-12-25)
 *
 * 3060은 포트를 열지 않고 밖으로만 묻습니다(X-PC-Key). 형식: docs/order-file-vault-api.md, DB: schema_batch36.sql·37
 * R2에서 지우는 조건은 DB가 판단하고, 사본이 원본과 같은지는 3060의 말이 아니라 R2가 가진 md5·크기로 여기서 맞춰 봅니다.
 */

export interface VaultDeps {
  bucket: R2Bucket;
  rpc: <T>(name: string, args: Record<string, unknown>) => Promise<T>;
  paths: (fileIds: string[]) => Promise<{ id: string; storage_path: string }[]>;
  /** 꺼내 달라고 한 파일의 md5. 부탁한 적이 없으면 null */
  waitingMd5: (fileId: string) => Promise<string | null>;
  presign: (key: string, method: 'GET' | 'PUT', seconds: number, contentLength?: number) => Promise<string>;
}

type PcResult = { body: unknown } | { status: number; error: string };

const URL_SECONDS = 60 * 60;
/** 하루 한 번 옮기므로 이틀 넘게 밀리면 문제로 봅니다. */
const LATE_MS = 2 * 24 * 60 * 60 * 1000;
const MAX_FILES = 100;
const isId = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
const isMd5 = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{32}$/.test(value);

/** R2가 저장할 때 계산해 둔 md5 (나눠 올리지 않은 파일에는 늘 있음) */
function storedMd5(head: R2Object): string | null {
  const md5 = head.checksums.md5;
  return md5 ? [...new Uint8Array(md5)].map((byte) => byte.toString(16).padStart(2, '0')).join('') : null;
}

interface NextRows {
  store: (Record<string, unknown> & { storage_path: string })[];
  restore: { file_id: string; order_number: string; size: number; md5: string; storage_path: string }[];
  delete: { file_id: string; order_number: string }[];
}

/** 3060이 만들어 둔 것 중 지울 것 — 주문번호, 손님은 customers.id */
interface PurgeRows {
  purge_drafts: string[];
  purge_orders: string[];
  purge_customers: string[];
}

async function next(body: Record<string, unknown>, deps: VaultDeps): Promise<PcResult> {
  const [rows, purges] = await Promise.all([
    deps.rpc<NextRows>('copybox_vault_next', {
      p_agent: String(body.pc ?? '').slice(0, 80),
      p_store: body.store === true,
    }),
    deps.rpc<PurgeRows>('copybox_vault_purge_next', {}),
  ]);
  return {
    body: {
      store: await Promise.all(
        rows.store.map(async ({ storage_path, ...file }) => ({ ...file, url: await deps.presign(storage_path, 'GET', URL_SECONDS) })),
      ),
      restore: await Promise.all(
        rows.restore.map(async ({ storage_path, ...file }) => ({
          ...file,
          upload_url: await deps.presign(storage_path, 'PUT', URL_SECONDS, file.size),
        })),
      ),
      delete: rows.delete,
      ...purges,
    },
  };
}

/** 3060이 받아 둔 사본 보고 — 원본과 다르면 적지 않고, 그 파일은 R2에 그대로 남습니다. */
async function stored(body: Record<string, unknown>, deps: VaultDeps): Promise<PcResult> {
  const files = (Array.isArray(body.files) ? body.files : []) as { file_id?: unknown; size?: unknown; md5?: unknown; pc?: unknown; nas?: unknown }[];
  if (files.length === 0 || files.length > MAX_FILES || !files.every((file) => isId(file?.file_id) && isMd5(file.md5) && typeof file.size === 'number')) {
    return { status: 400, error: `files 는 1~${MAX_FILES}개, 하나마다 file_id·size·md5(소문자 32자)가 필요해요.` };
  }
  const paths = new Map((await deps.paths(files.map((file) => file.file_id as string))).map((row) => [row.id, row.storage_path]));
  const results = await Promise.all(
    files.map(async (file) => {
      const path = paths.get(String(file.file_id).toLowerCase());
      if (!path) return { file, reason: 'gone' }; // 그사이 파기됨 — 다음 next 의 delete 에 나옵니다
      const head = await deps.bucket.head(path);
      if (!head) return { file, reason: 'missing' };
      return { file, reason: head.size === file.size && storedMd5(head) === file.md5 ? null : 'mismatch' };
    }),
  );
  const good = results.filter((row) => !row.reason).map((row) => row.file);
  if (good.length > 0) {
    await deps.rpc('copybox_vault_stored', {
      p_files: good.map((file) => ({ file_id: file.file_id, md5: file.md5, pc: file.pc === true, nas: file.nas === true })),
    });
  }
  return {
    body: {
      ok: true,
      accepted: good.map((file) => file.file_id),
      rejected: results.filter((row) => row.reason).map((row) => ({ file_id: row.file.file_id, reason: row.reason })),
    },
  };
}

/** 3060이 다시 올린 파일 확인 — 보관할 때 적어 둔 md5와 같아야 손님·사장님에게 엽니다. */
async function restored(fileId: string, deps: VaultDeps): Promise<PcResult> {
  const [row] = await deps.paths([fileId]);
  if (!row) return { status: 410, error: '이미 파기된 파일이에요.' };
  const md5 = await deps.waitingMd5(fileId);
  if (!md5) return { body: { ok: true } }; // 두 번 보고한 것
  const head = await deps.bucket.head(row.storage_path);
  if (!head) return { status: 409, error: '올린 파일이 없어요. upload_url 에 다시 올려 주세요.' };
  if (storedMd5(head) !== md5) {
    await deps.bucket.delete(row.storage_path);
    return { status: 409, error: '보관할 때와 내용이 달라요. NAS 사본으로 다시 올려 주세요.' };
  }
  await deps.rpc('copybox_vault_restored', { p_file_id: fileId });
  return { body: { ok: true } };
}

/** 3060·NAS에서 다 지웠다는 답. 지금 지울 것이 아닌 번호는 세지 않습니다. */
async function purged(body: Record<string, unknown>, deps: VaultDeps): Promise<PcResult> {
  const lists = { drafts: body.drafts ?? [], orders: body.orders ?? [], customers: body.customers ?? [] };
  const isList = (value: unknown): value is string[] =>
    Array.isArray(value) && value.length <= MAX_FILES && value.every((name) => typeof name === 'string' && name.length <= 40);
  if (!Object.values(lists).every(isList) || Object.values(lists).every((list) => (list as string[]).length === 0)) {
    return { status: 400, error: `drafts·orders(주문번호)·customers(손님 번호) 중 하나 이상, 하나마다 ${MAX_FILES}개까지 보내 주세요.` };
  }
  return { body: { ok: true, count: Number(await deps.rpc<number>('copybox_vault_purged', { p_done: lists })) } };
}

export async function handlePcFiles(path: string, body: Record<string, unknown>, deps: VaultDeps): Promise<PcResult> {
  if (path === '/pc/files/next') return next(body, deps);
  if (path === '/pc/files/stored') return stored(body, deps);
  if (path === '/pc/files/purged') return purged(body, deps);
  if (path === '/pc/files/deleted') {
    const ids = Array.isArray(body.file_ids) ? body.file_ids : [];
    if (ids.length === 0 || ids.length > MAX_FILES || !ids.every(isId)) return { status: 400, error: `file_ids 는 1~${MAX_FILES}개가 필요해요.` };
    return { body: { ok: true, count: Number(await deps.rpc<number>('copybox_vault_deleted', { p_file_ids: ids })) } };
  }
  if (path === '/pc/files/restored' || path === '/pc/files/failed') {
    if (!isId(body.file_id)) return { status: 400, error: '파일 번호(file_id)가 필요해요.' };
    if (path === '/pc/files/restored') return restored(body.file_id, deps);
    await deps.rpc('copybox_vault_failed', { p_file_id: body.file_id, p_reason: typeof body.reason === 'string' ? body.reason : '알 수 없는 오류' });
    return { body: { ok: true } };
  }
  return { status: 404, error: '없는 주소예요.' };
}

export function requestFromVault(deps: VaultDeps, fileId: string, r2Missing: boolean) {
  return deps.rpc<{ state: 'ready' | 'waiting' | 'failed' | 'missing'; pc_online?: boolean }>('copybox_vault_request', {
    p_file_id: fileId,
    p_r2_missing: r2Missing,
  });
}

/** 매일 새벽 — 3060·NAS에 있는 끝난 주문 파일을 R2에서 지웁니다. */
export async function releaseStoredFiles(deps: VaultDeps): Promise<void> {
  const rows = await deps.rpc<{ file_id: string; storage_path: string }[]>('copybox_vault_release', {});
  if (rows.length === 0) return;
  await deps.bucket.delete(rows.map((row) => row.storage_path));
  await deps.rpc('copybox_vault_removed', { p_file_ids: rows.map((row) => row.file_id) });
}

/** 옮기기·지우기가 이틀 넘게 밀렸으면 이유. 3060 연결을 켜기 전에는 null */
export async function vaultProblem(deps: VaultDeps): Promise<string | null> {
  const status = await deps
    .rpc<{ last_at: string | null; waiting_since: string | null; deleting_since: string | null }>('copybox_vault_status', {})
    .catch(() => null);
  if (!status) return '주문 파일 보관 상태를 읽지 못했어요.';
  const late = (since: string | null) => since !== null && Date.now() - Date.parse(since) > LATE_MS;
  if (late(status.deleting_since)) return '보관 기간이 끝난 파일이나 시안이 3060이나 NAS에 이틀 넘게 남아 있어요. 두 기기가 켜져 있는지 봐 주세요.';
  if (status.last_at && late(status.waiting_since)) return '주문 파일을 이틀 넘게 3060·NAS로 못 옮겼어요. 두 기기가 켜져 있는지 봐 주세요.';
  return null;
}
