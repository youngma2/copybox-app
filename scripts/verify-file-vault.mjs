/**
 * 주문 파일 3060·NAS 보관 시험 — 진짜 Worker 코드 + 로컬 R2(miniflare) + 로컬 PostgreSQL. 3060은 이 스크립트가 흉내 냅니다.
 *   COPYBOX_TEST_PG=postgresql://postgres:비밀번호@127.0.0.1:5432/postgres node scripts/verify-file-vault.mjs
 * 시험용 DB 하나를 만들고 지웁니다. 실제 DB 주소를 넣지 마세요. (먼저 worker 에서 npm install)
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(import.meta.dirname, '..');
const workerRequire = createRequire(join(root, 'worker/package.json'));
const { build } = workerRequire('esbuild');
const { Miniflare } = workerRequire('miniflare');
const admin = new URL(process.env.COPYBOX_TEST_PG ?? 'http://none');
if (!['127.0.0.1', 'localhost'].includes(admin.hostname)) throw new Error('COPYBOX_TEST_PG 에 로컬 PostgreSQL 주소를 넣어 주세요.');
const DB = 'copybox_vault_test';
function psql(name, text) {
  const url = Object.assign(new URL(admin), { pathname: `/${name}` }).href;
  const run = spawnSync('psql', [url, '-XqAt', '-v', 'ON_ERROR_STOP=1'], { input: text, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (run.status !== 0) throw new Error(run.stderr.trim());
  return run.stdout.trim();
}
const sql = (text) => psql(DB, text);
const quote = (value) => `'${String(value).replaceAll("'", "''")}'`;
let failed = 0;
function check(label, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${ok ? '' : ` ${JSON.stringify(detail)}`}`);
  if (!ok) failed += 1;
}

const STAFF = '00000000-0000-0000-0000-000000000001';
const GUEST = '00000000-0000-0000-0000-00000000000a';
const OTHER = '00000000-0000-0000-0000-00000000000b';
const CUSTOMER = '00000000-0000-0000-0000-0000000000ca';
const PC_KEY = 'test-key-test-key-test-key-1234';
const id = (kind, n) => `00000000-0000-0000-0000-0000000000${kind}${n}`;
const folder = mkdtempSync(join(tmpdir(), 'copybox-vault-'));
let mf;

/** orders(product,customers(name)) 처럼 딸린 표를 같이 읽는 select 를 SQL 로 */
const PARENT = { orders: 'order_id', customers: 'customer_id' };
function columns(select, from) {
  const parts = select.match(/\w+\((?:[^()]|\([^()]*\))*\)|[^,]+/g);
  return parts.map((part) => {
    const [, table, inner] = /^(\w+)\((.*)\)$/.exec(part) ?? [];
    return table ? `(select to_json(x) from (select ${columns(inner, table)} from public.${table} where ${table}.id = ${from}.${PARENT[table]}) x) as ${table}` : part;
  }).join(',');
}

/* ---- Supabase REST 흉내: 권한(role)을 실제로 바꿔 부릅니다 ---- */
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(String(input));
  if (url.hostname !== 'db.test') throw new Error(`시험 중 밖으로 나가는 요청: ${url.hostname}`);
  const token = init.headers.Authorization.replace('Bearer ', '');
  const role = token === 'service' ? 'set role service_role;' : `set role authenticated; set request.jwt.claim.sub = '${token}';`;
  const path = url.pathname.replace('/rest/v1/', '');
  try {
    if (path.startsWith('rpc/')) {
      const args = Object.entries(JSON.parse(init.body)).map(([key, value]) =>
        `${key} => ${Array.isArray(value) && typeof value[0] === 'string' ? `array[${value.map(quote)}]::uuid[]` : quote(typeof value === 'object' ? JSON.stringify(value) : value)}`);
      const name = path.slice(4);
      const [setOf, isVoid] = sql(`select proretset, prorettype = 'void'::regtype from pg_proc where proname = ${quote(name)}`).split('|');
      const out = sql(setOf === 't' ? `${role} select coalesce(json_agg(r), '[]') from public.${name}(${args}) r;` : `${role} select ${isVoid === 't' ? '' : 'to_json('}public.${name}(${args})${isVoid === 't' ? '' : ')'};`);
      return isVoid === 't' ? new Response(null, { status: 204 }) : new Response(out || 'null');
    }
    const where = [...url.searchParams].filter(([key]) => !['select', 'order', 'limit'].includes(key)).map(([key, value]) =>
      value === 'not.is.null' ? `${key} is not null` : value === 'is.false' ? `not ${key}` : value.startsWith('in.(') ? `${key} in (${value.slice(4, -1).split(',').map(quote)})` : `${key} = ${quote(value.replace('eq.', ''))}`);
    return new Response(sql(`${role} select coalesce(json_agg(r), '[]') from (select ${columns(url.searchParams.get('select'), path)} from public.${path} where ${where.join(' and ') || 'true'}) r;`));
  } catch (error) {
    return new Response(JSON.stringify({ message: error.message }), { status: 400 });
  }
};

try {
  psql('postgres', `drop database if exists ${DB} with (force);`);
  psql('postgres', `create database ${DB};`);
  sql(readFileSync(join(root, 'tools/db-backup/test_backup.py'), 'utf8').match(/SUPABASE = """([\s\S]*?)"""/)[1]);
  const order = (name) => Number(name.replace(/\D/g, '') || 0);
  const files = readdirSync(join(root, 'supabase')).filter((name) => /^schema.*\.sql$/.test(name)).sort((a, b) => order(a) - order(b));
  sql([...files, 'schema_batch37.sql', 'schema_batch44.sql'].map((file) => readFileSync(join(root, 'supabase', file), 'utf8')).join('\n')); // 37차는 두 번 (다시 실행하면 44차도 다시)

  await build({ entryPoints: [join(root, 'worker/src/index.ts')], bundle: true, format: 'esm', outfile: join(folder, 'worker.mjs'), logLevel: 'error' });
  const worker = (await import(pathToFileURL(join(folder, 'worker.mjs')))).default;
  mf = new Miniflare({ modules: true, script: 'export default {}', r2Buckets: ['BUCKET'] });
  const bucket = await mf.getR2Bucket('BUCKET');
  const env = {
    SUPABASE_URL: 'http://db.test', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service', ALLOWED_ORIGINS: 'http://app.test',
    BUCKET: bucket, R2_BUCKET: 'b', R2_ACCOUNT_ID: 'a', R2_ACCESS_KEY_ID: 'k', R2_SECRET_ACCESS_KEY: 's', PC_API_KEY: PC_KEY,
  };
  async function call(path, body, headers) {
    const response = await worker.fetch(new Request(`http://worker.test${path}`, { method: 'POST', headers, body: JSON.stringify(body) }), env);
    return { status: response.status, body: await response.json() };
  }
  const pc = (path, body = {}) => call(`/pc/files/${path}`, body, { 'X-PC-Key': PC_KEY });
  const open = (n, who = GUEST) => call('/download-url', { fileId: id('f', n) }, { Authorization: `Bearer ${who}` });
  const night = async () => {
    const jobs = [];
    await worker.scheduled({ cron: '0 19 * * *', scheduledTime: Date.now() }, env, { waitUntil: (job) => jobs.push(job) });
    await Promise.all(jobs);
  };
  const key = (n) => `orders/${CUSTOMER}/CB-VAULT-${n}/01-file.pdf`;
  const inR2 = async (n) => Boolean(await bucket.head(key(n)));
  const content = (n) => `file ${n}`;
  const md5 = (data) => createHash('md5').update(data).digest('hex');
  const report = (n, more = {}) => ({ file_id: id('f', n), size: content(n).length, md5: md5(content(n)), pc: true, nas: true, ...more });
  const aged = () => sql(`update public.file_vault set pc_at = pc_at - interval '25 hours', nas_at = nas_at - interval '25 hours', restored_at = restored_at - interval '25 hours', failed_at = failed_at - interval '25 hours';`);

  sql(`insert into auth.users (id, email) values ('${STAFF}', 's@example.com'), ('${GUEST}', null), ('${OTHER}', null);
    insert into public.staff_members (user_id) values ('${STAFF}');
    insert into public.customers (id, auth_user_id, name, phone) values ('${CUSTOMER}', '${GUEST}', '시험손님', '01011112222');`);
  async function add(n, status, pay = 'confirmed', consent = true) {
    sql(`alter table public.orders disable trigger user;
      insert into public.orders (id, order_number, customer_id, status, color_mode, sides, pages, copies, page_unit_price, print_cost, total_price, payment_status, info_retention_consent, file_retention_consent, copyright_confirmed_at, copyright_version, accepted_at)
        values ('${id('d', n)}', 'CB-VAULT-${n}', '${CUSTOMER}', '${status}', 'mono', 'single', 10, 1, 50, 500, 500, '${pay}', ${consent}, ${consent}, now(), '2026-12-24', ${status === 'received' ? 'null' : 'now()'});
      alter table public.orders enable trigger user;
      insert into public.order_files (id, order_id, customer_id, file_name, file_size, storage_path, in_vault) values ('${id('f', n)}', '${id('d', n)}', '${CUSTOMER}', '파일${n}.pdf', ${content(n).length}, '${key(n)}', true);`);
    await bucket.put(key(n), content(n));
  }
  await add(1, 'delivered');
  await add(2, 'printing');
  await add(3, 'received', 'awaiting_deposit');
  await add(4, 'delivered');
  await add(5, 'delivered');

  /* 1) 하루 한 번 받기 */
  check('손님이 in_vault 를 켜서 넣어도 꺼짐', sql('select bool_or(in_vault) from public.order_files') === 'f');
  check('열쇠가 틀리면 막음', (await call('/pc/files/next', {}, { 'X-PC-Key': 'wrong' })).status === 401);
  check('평소 물음에는 새 파일 목록이 없음', (await pc('next', { pc: '3060' })).body.store.length === 0);
  let list = (await pc('next', { pc: '3060', store: true })).body.store;
  check('결제한 주문 파일만, 저장 경로는 숨기고 받기 주소만', list.map((f) => f.order_number).join() === 'CB-VAULT-1,CB-VAULT-2,CB-VAULT-4,CB-VAULT-5' && !('storage_path' in list[0]) && list[0].url.includes('X-Amz-Signature'), list);
  let result = (await pc('stored', { files: [report(1), report(2), report(4, { nas: false }), report(5, { md5: md5('깨진 파일') })] })).body;
  check('원본과 다른 사본은 거절', result.accepted.length === 3 && result.rejected[0]?.reason === 'mismatch', result);
  await night();
  check('사본을 만든 첫날은 R2에 그대로', (await inR2(1)) && (await inR2(4)));
  aged();
  await night();
  check('두 곳에 있고 끝난 주문만 R2에서 지움', !(await inR2(1)) && (await inR2(2)) && (await inR2(4)) && (await inR2(5)), [await inR2(1), await inR2(2)]);
  list = (await pc('next', { store: true })).body.store;
  check('NAS 사본이 없거나 거절된 파일은 다시 줌', list.map((f) => `${f.order_number}:${f.pc}:${f.nas}`).join() === 'CB-VAULT-4:true:false,CB-VAULT-5:false:false', list);
  sql(`alter table public.orders disable trigger user; update public.orders set status = 'done' where id = '${id('d', 2)}'; alter table public.orders enable trigger user;`);
  await night();
  check('작업이 끝나면 그 파일도 지움', !(await inR2(2)));

  /* 접수 전 파일 — 사장님도 못 받고, 컬러 쪽 확인과 손님 본인은 됨 */
  const backup = async () => (await call('/backup/files', {}, { Authorization: `Bearer ${STAFF}` })).body.files.map((f) => f.orderNumber);
  const locked = await open(3, STAFF);
  check('접수 전에는 사장님도 파일을 못 받음', locked.status === 409 && locked.body.error.includes('[접수]'), locked);
  check('접수 전에도 화면 안 쪽 확인은 됨', Boolean((await call('/download-url', { fileId: id('f', 3), check: true }, { Authorization: `Bearer ${STAFF}` })).body.url));
  check('손님은 접수 전에도 자기 파일을 받음', Boolean((await open(3)).body.url));
  check('접수 전 파일은 백업 목록에서도 빠짐', !(await backup()).includes('CB-VAULT-3'));
  sql(`update public.orders set status = 'printing' where id = '${id('d', 3)}';`);
  check('접수하면 받을 수 있음', Boolean((await open(3, STAFF)).body.url) && (await backup()).includes('CB-VAULT-3'));
  sql(`alter table public.orders disable trigger user; update public.orders set status = 'received', accepted_at = null where id = '${id('d', 3)}'; alter table public.orders enable trigger user;`);

  /* 2) 지난 파일 열기 */
  check('남의 파일은 못 엶', (await open(1, OTHER)).status === 404);
  let answer = (await open(1)).body;
  check('3060에 있는 파일을 열면 준비 중', answer.preparing === true && answer.pcOnline === true, answer);
  let restore = (await pc('next')).body.restore;
  check('3060에 다시 올릴 주소를 줌', restore.length === 1 && restore[0].file_id === id('f', 1) && restore[0].md5 === md5(content(1)) && restore[0].upload_url.includes('X-Amz-Signature'), restore);
  check('올리기 전에 끝났다고 하면 거절', (await pc('restored', { file_id: id('f', 1) })).status === 409);
  await bucket.put(key(1), '다른 내용');
  check('내용이 다르면 거절하고 지움', (await pc('restored', { file_id: id('f', 1) })).status === 409 && !(await inR2(1)));
  await bucket.put(key(1), content(1));
  check('제대로 올리면 받기 주소가 나옴', (await pc('restored', { file_id: id('f', 1) })).status === 200 && Boolean((await open(1)).body.url) && (await pc('next')).body.restore.length === 0);
  await night();
  check('꺼낸 파일은 하루 동안 그대로', await inR2(1));
  aged();
  await night();
  check('하루 뒤 다시 지움', !(await inR2(1)));
  sql(`update public.pc_status set last_seen_at = now() - interval '1 hour';`);
  answer = (await open(1, STAFF)).body;
  check('3060이 꺼져 있으면 꺼져 있다고 알림', answer.preparing === true && answer.pcOnline === false, answer);
  await pc('failed', { file_id: id('f', 1), reason: '파일 없음' });
  check('3060이 못 찾으면 10분 동안 실패로 안내', (await open(1)).status === 503);
  aged();
  await open(1);
  check('그 뒤에는 다시 부탁', (await pc('next')).body.restore.length === 1);
  sql(`update public.orders set status = 'printing' where id = '${id('d', 2)}';`);
  check('끝난 주문을 다시 작업 중으로 돌리면 미리 꺼냄', (await pc('next')).body.restore.some((f) => f.file_id === id('f', 2)));
  await pc('stored', { files: [report(4)] });
  await bucket.delete(key(4));
  check('DB와 R2가 어긋나도(되살린 뒤) 3060 사본으로 꺼냄', (await open(4)).body.preparing === true);

  /* 3) 지우기 */
  check('파기 전 파일은 지웠다고 해도 받지 않음', (await pc('deleted', { file_ids: [id('f', 1)] })).body.count === 0);
  sql(`set role authenticated; set request.jwt.claim.sub = '${GUEST}'; select public.copybox_delete_my_data('${CUSTOMER}');`);
  await night();
  const gone = (await pc('next', { store: true })).body;
  check('탈퇴하면 3060·NAS에서 지울 목록에 오름(거절된 사본 포함), 결제 안 한 파일은 준 적이 없어 빠짐', gone.delete.map((f) => f.order_number).sort().join() === 'CB-VAULT-1,CB-VAULT-2,CB-VAULT-4,CB-VAULT-5' && gone.store.length === 0 && gone.restore.length === 0, gone);
  check('R2에도 남지 않음', !(await inR2(2)) && !(await inR2(3)) && !(await inR2(5)));
  check('지웠다는 답을 받으면 목록에서 빠짐', (await pc('deleted', { file_ids: gone.delete.map((f) => f.file_id) })).body.count === 4 && (await pc('next')).body.delete.length === 0);
  check('파기된 파일은 410', (await open(1, STAFF)).status === 410);

  /* 4) 3060이 만들어 둔 것 지우기 — 시안 작업을 가져간 주문만 */
  const P = '00000000-0000-0000-0000-0000000000cb';
  const purges = async () => {
    const { purge_drafts, purge_orders, purge_customers } = (await pc('next')).body;
    return [purge_drafts, purge_orders, purge_customers].map((list) => list.map((name) => name.replace('CB-CARD-', '')).sort().join()).join('|');
  };
  const purged = async (body) => (await pc('purged', body)).body.count;
  const num = (n) => `CB-CARD-${n}`;
  sql(`insert into public.customers (id, auth_user_id, name, phone) values ('${P}', '${OTHER}', '시안손님', '01033334444');`);
  // 시안 작업: 며칠 전에 가져갔는지, 확정했는지. 파일은 하나도 없습니다.
  function card(n, { days, status = 'printing', pay = 'confirmed', info = false, file = false, purge = null, kind = 'make_previews', job = 'done', claimed = true, confirm = false }) {
    const at = `now() - interval '${days} days'`;
    sql(`alter table public.orders disable trigger user; alter table public.card_proof_logs disable trigger user;
      insert into public.orders (id, order_number, customer_id, status, color_mode, sides, pages, copies, page_unit_price, print_cost, total_price, payment_status, info_retention_consent, file_retention_consent, created_at, updated_at, pdf_purge_at)
        values ('${id('e', n)}', '${num(n)}', '${P}', '${status}', 'mono', 'single', 10, 1, 50, 500, 500, '${pay}', ${info}, ${file}, ${at}, ${at}, ${purge === null ? 'null' : `now() - interval '${purge} days'`});
      insert into public.ai_proof_jobs (order_id, kind, status, claimed_at, created_at) values ('${id('e', n)}', '${kind}', '${job}', ${claimed ? at : 'null'}, ${at});
      insert into public.card_proof_logs (order_id, customer_id, kind, version, variant, body, retain, created_at) values ('${id('e', n)}', '${P}', 'proof', 1, 1, '시안', ${file && confirm}, ${at});
      ${confirm ? `insert into public.card_proof_logs (order_id, customer_id, kind, version, variant, body, created_at) values ('${id('e', n)}', '${P}', 'confirm', 1, 1, '확정', ${at});` : ''}
      alter table public.orders enable trigger user; alter table public.card_proof_logs enable trigger user;`);
  }
  check('시안 작업을 넘긴 적 없으면 지울 것도 없음 (탈퇴한 손님도)', (await purges()) === '||', await purges());
  card(1, { days: 13 });
  card(2, { days: 15, confirm: true });
  card(3, { days: 15, job: 'queued' });
  card(4, { days: 15, claimed: false, job: 'canceled' });
  card(5, { days: 200, status: 'delivered', info: true, purge: 1, confirm: true });
  card(6, { days: 200, status: 'delivered', info: true, file: true, purge: 1, confirm: true });
  card(7, { days: 31, status: 'received', pay: 'awaiting_deposit' });
  check('안 고른 시안은 14일 뒤, 기다리는 작업이 있거나 넘긴 적 없으면 빠짐. 파일 보관에 동의 안 한 주문은 통째로', (await purges()) === '2,6,7|5|', await purges());
  await night();
  check('결제 안 한 주문은 30일 뒤 통째로, 진행 중인 주문이 있으면 손님은 안 나옴', (await purges()) === '2,6|5,7|', await purges());
  check('답 모양이 틀리면 400', (await pc('purged', {})).status === 400 && (await pc('purged', { orders: 'CB' })).status === 400 && (await pc('purged', { orders: [1] })).status === 400);
  check('지울 때가 아닌 주문은 지웠다고 해도 세지 않음', (await purged({ drafts: [num(1), num(3)], orders: [num(2), num(6), "x') --"], customers: [P] })) === 0);
  check('밀린 것이 있으면 사장님 화면에 셈', JSON.parse(sql(`set role service_role; select public.copybox_vault_status();`)).deleting === 4);
  check('답할 때까지 계속 알림', (await purges()) === '2,6|5,7|' && (await purges()) === '2,6|5,7|');
  check('해당하는 것만 답해도 됨', (await purged({ drafts: [num(2), num(6)] })) === 2 && (await purged({ orders: [num(5), num(7)] })) === 2 && (await purges()) === '||', await purges());
  check('두 번 답하면 0', (await purged({ orders: [num(5)] })) === 0);
  sql(`update public.pc_purges set done_at = now() - interval '20 days' where ref = '${id('e', 2)}'; insert into public.ai_proof_jobs (order_id, kind, status, claimed_at) values ('${id('e', 2)}', 'make_previews', 'done', now() - interval '15 days');`);
  check('지운 뒤 새 시안을 만들었으면 다시 알림', (await purges()) === '2||', await purges());
  // 취소한 주문: 줄에 있던 작업도, 가져갔다가 15분 넘게 끊긴 작업도 새로 내주지 않음
  const nextJob = async (body = { pc: '3060' }) => (await call('/pc/jobs/next', body, { 'X-PC-Key': PC_KEY })).body;
  const status3 = (value) => sql(`alter table public.orders disable trigger user; update public.orders set status = '${value}' where id = '${id('e', 3)}'; alter table public.orders enable trigger user;`);
  status3('canceled');
  check('취소한 주문의 작업은 내주지 않음', (await nextJob()).job === null && (await nextJob({ peek: true })).queued === 0);
  sql(`update public.ai_proof_jobs set status = 'claimed', claimed_at = now() - interval '20 minutes' where order_id = '${id('e', 3)}';`);
  check('가져갔다가 끊긴 작업도 취소했으면 다시 내주지 않음', (await nextJob()).job === null);
  status3('printing');
  check('취소를 되돌리면 이어서 내줌', (await nextJob()).job?.order_number === num(3));
  sql(`update public.ai_proof_jobs set status = 'done', finished_at = now(), claimed_at = now() - interval '15 days' where order_id = '${id('e', 3)}';`);

  // 3060이 확정 파일을 만드는 사이에 탈퇴: 작업은 취소되지만 3060은 아직 만드는 중
  sql(`insert into public.ai_proof_jobs (order_id, kind, status, claimed_at) values ('${id('e', 1)}', 'make_print_pdf', 'claimed', now());
    set role authenticated; set request.jwt.claim.sub = '${OTHER}'; select public.copybox_delete_my_data('${P}');`);
  check('만드는 중에 탈퇴하면 작업은 취소되고, 그 주문과 손님은 아직 지우라고 하지 않음', sql(`select status from public.ai_proof_jobs where order_id = '${id('e', 1)}' and kind = 'make_print_pdf'`) === 'canceled' && (await purges()) === '|2,3,6|', await purges());
  check('그때 지웠다고 답해도 적지 않음', (await purged({ orders: [num(1)], customers: [P] })) === 0);
  sql(`update public.ai_proof_jobs set claimed_at = now() - interval '16 minutes' where order_id = '${id('e', 1)}' and kind = 'make_print_pdf';`);
  check('작업 시간이 지나면 넘긴 적 있는 주문과 손님을 모두 알림 (답한 것은 빼고)', (await purges()) === `|1,2,3,6|${P}`, await purges());
  check('손님까지 다 지웠다는 답', (await purged({ orders: [1, 2, 3, 6].map(num), customers: [P] })) === 5 && (await purges()) === '||', await purges());

  /* 5) 권한 */
  const status = JSON.parse(sql(`set role authenticated; set request.jwt.claim.sub = '${STAFF}'; select public.copybox_vault_status();`));
  check('사장님은 상태를 봄', status.kept === 0 && status.waiting === 0 && status.deleting === 0, status);
  for (const text of ['select public.copybox_vault_status();', `select public.copybox_vault_request('${id('f', 1)}');`, 'select * from public.file_vault;', 'select public.copybox_vault_release();', 'select public.copybox_vault_purge_next();', "select public.copybox_vault_purged('{}');", 'select * from public.copybox_vault_purges();', 'select * from public.pc_purges;']) {
    let denied = false;
    try { sql(`set role authenticated; set request.jwt.claim.sub = '${GUEST}'; ${text}`); } catch { denied = true; }
    check(`손님은 못 부름: ${text.slice(0, 45)}`, denied);
  }
} finally {
  await mf?.dispose();
  psql('postgres', `drop database if exists ${DB} with (force);`);
  rmSync(folder, { recursive: true, force: true });
}
console.log(failed ? `실패 ${failed}건` : '모두 통과');
process.exit(failed ? 1 : 0);
