/**
 * 주문 사본 전체 시험 — 진짜 Worker 코드 + 로컬 D1(miniflare) + 로컬 PostgreSQL.
 *   COPYBOX_TEST_PG=postgresql://postgres:비밀번호@127.0.0.1:5432/postgres node scripts/verify-order-mirror.mjs
 * 시험용 DB 하나를 만들고 지웁니다. 실제 DB 주소를 넣지 마세요. (먼저 worker 에서 npm install)
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, rmSync, mkdtempSync } from 'node:fs';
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
const DB = 'copybox_mirror_test';
const dbUrl = (name) => Object.assign(new URL(admin), { pathname: `/${name}` }).href;

function psql(name, sql) {
  const run = spawnSync('psql', [dbUrl(name), '-XqAt', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (run.status !== 0) throw new Error(run.stderr.trim());
  return run.stdout.trim();
}
const sql = (text) => psql(DB, text);
const quote = (value) => `'${String(value).replaceAll("'", "''")}'`;

let passed = 0;
function check(label, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${ok ? '' : ` ${JSON.stringify(detail)}`}`);
  if (!ok) process.exit(1);
  passed += 1;
}

/* ---- DB 준비: 백업 시험과 같은 Supabase 흉내 ---- */
const mimic = readFileSync(join(root, 'tools/db-backup/test_backup.py'), 'utf8').match(/SUPABASE = """([\s\S]*?)"""/)[1];
psql('postgres', `drop database if exists ${DB} with (force);`);
psql('postgres', `create database ${DB};`);
sql(mimic);
const order = (name) => Number(name.replace(/\D/g, '') || 0);
for (const file of readdirSync(join(root, 'supabase')).filter((name) => /^schema.*\.sql$/.test(name)).sort((a, b) => order(a) - order(b))) {
  sql(readFileSync(join(root, 'supabase', file), 'utf8'));
}
const STAFF = '00000000-0000-0000-0000-000000000001';
const GUEST = '00000000-0000-0000-0000-000000000002';
sql(`insert into auth.users (id, email) values ('${STAFF}', 'staff@example.com'), ('${GUEST}', null);
     insert into public.staff_members (user_id) values ('${STAFF}');`);
const customer = (n) => `00000000-0000-0000-0000-0000000000c${n}`;
const orderId = (n) => `00000000-0000-0000-0000-0000000000d${n}`;
/** 새 주문 검사는 이 시험의 대상이 아니라, 검사 트리거만 끄고 넣습니다(사본 트리거는 켜 둠). */
const VALIDATORS = sql(`select tgname from pg_trigger where tgrelid = 'public.orders'::regclass and not tgisinternal and tgname not in ('orders_mirror_enqueue', 'orders_log_status', 'orders_touch_updated_at')`).split('\n');
const toggle = (word) => VALIDATORS.map((name) => `alter table public.orders ${word} trigger ${name};`).join('');
const addOrder = (n, who) =>
  sql(`${toggle('disable')}
    insert into public.orders (id, order_number, customer_id, color_mode, sides, pages, copies, page_unit_price, print_cost, total_price, address, copyright_confirmed_at, copyright_version)
    values ('${orderId(n)}', 'CB-TEST-${n}', '${customer(who)}', 'mono', 'single', 10, 1, 50, 500, 500, '비밀 주소 ${n}', now(), '2026-12-24');
    ${toggle('enable')}
    insert into public.order_files (order_id, customer_id, file_name) values ('${orderId(n)}', '${customer(who)}', '파일 ${n}.pdf');`);

/* ---- Supabase REST 흉내: 권한(role)을 실제로 바꿔 부릅니다 ---- */
let dbDown = false;
let mailDown = false;
const mails = [];
const receivers = [];
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(String(input));
  if (url.hostname === 'api.resend.com') {
    const mail = JSON.parse(init.body);
    mails.push(mail.text);
    receivers.push(...mail.to);
    return new Response('{}', { status: mailDown ? 500 : 200 });
  }
  if (dbDown) return new Response('down', { status: 503 });
  const token = init.headers.Authorization.replace('Bearer ', '');
  const role = token === 'service' ? 'set role service_role;' : `set role authenticated; set request.jwt.claim.sub = '${token}';`;
  const path = url.pathname.replace('/rest/v1/', '');
  try {
    if (path.startsWith('rpc/')) {
      const name = path.slice(4);
      const args = Object.entries(JSON.parse(init.body)).map(([key, value]) => `${key} => ${quote(typeof value === 'object' ? JSON.stringify(value) : value)}`);
      const [setOf, isVoid] = sql(`select proretset, prorettype = 'void'::regtype from pg_proc where proname = ${quote(name)}`).split('|');
      const out = sql(setOf === 't'
        ? `${role} select coalesce(json_agg(r), '[]') from public.${name}(${args}) r;`
        : `${role} select to_json(public.${name}(${args})::text);`);
      if (isVoid === 't') return new Response(null, { status: 204 });
      if (setOf === 't') return new Response(out);
      const text = JSON.parse(out);
      return new Response(JSON.stringify(text === 'true' || text === 't' ? true : text === 'false' || text === 'f' ? false : text));
    }
    if (init.method === 'POST') {
      const row = JSON.parse(init.body);
      sql(`${role} insert into public.${path} (${Object.keys(row)}) values (${Object.values(row).map(quote)});`);
      return new Response('[]', { status: 201 });
    }
    const compare = { eq: '=', neq: '<>', gte: '>=', lt: '<' };
    const where = [...url.searchParams].filter(([key]) => !['select', 'order', 'limit'].includes(key)).map(([key, value]) =>
      value === 'is.null' ? `${key} is null` : value === 'is.true' ? key : value.startsWith('in.(') ? `${key} in (${value.slice(4, -1).split(',').map(quote)})`
        : compare[value.split('.')[0]] ? `${key} ${compare[value.split('.')[0]]} ${quote(value.slice(value.indexOf('.') + 1))}` : 'false');
    const by = url.searchParams.get('order')?.replace('.', ' ');
    return new Response(sql(`${role} select coalesce(json_agg(r), '[]') from (select ${url.searchParams.get('select')} from public.${path}
      ${where.length ? `where ${where.join(' and ')}` : ''} ${by ? `order by ${by}` : ''} ${url.searchParams.get('limit') ? `limit ${url.searchParams.get('limit')}` : ''}) r;`));
  } catch (error) {
    return new Response(JSON.stringify({ message: error.message }), { status: 400 });
  }
};

/* ---- Worker 준비 ---- */
const folder = mkdtempSync(join(tmpdir(), 'copybox-mirror-'));
await build({ entryPoints: [join(root, 'worker/src/index.ts')], bundle: true, format: 'esm', outfile: join(folder, 'worker.mjs'), logLevel: 'error' });
const worker = (await import(pathToFileURL(join(folder, 'worker.mjs')))).default;
const mf = new Miniflare({ modules: true, script: 'export default {}', d1Databases: ['MIRROR_DB'] });
const d1 = await mf.getD1Database('MIRROR_DB');
const schema = readFileSync(join(root, 'worker/mirror-schema.sql'), 'utf8').replace(/^--.*$/gm, '');
for (const statement of schema.split(';').map((text) => text.trim()).filter(Boolean)) await d1.prepare(statement).run();

const env = {
  SUPABASE_URL: 'http://db.test', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service', ALLOWED_ORIGINS: 'http://app.test',
  MIRROR_DB: d1, OWNER_EMAIL: 'owner@example.com', RESEND_API_KEY: 'test', MAIL_FROM: 'test@example.com', BUCKET: { delete: async () => {} },
};
async function cron(expression, extra = {}, at = Date.now()) {
  const jobs = [];
  await worker.scheduled({ cron: expression, scheduledTime: at }, { ...env, ...extra }, { waitUntil: (job) => jobs.push(job) });
  const results = await Promise.allSettled(jobs);
  return results.every((result) => result.status === 'fulfilled');
}
const everyMinute = (extra) => cron('* * * * *', extra);
async function call(path, token) {
  const response = await worker.fetch(new Request(`http://worker.test${path}`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: '{}' }), env);
  return { status: response.status, body: await response.json() };
}
const copies = async (where = '1=1') => (await d1.prepare(`select * from order_copies where ${where} order by changed_at`).all()).results;
const waiting = () => Number(sql('select count(*) from public.order_mirror_queue'));

try {
  /* 1) 사본 남기기 */
  sql(`insert into public.customers (id, auth_user_id, name, phone) values ('${customer(1)}', '${GUEST}', '시험손님하나', '01000000001');`);
  addOrder(1, 1);
  check('주문이 들어오면 보낼 목록에 적힘', waiting() === 1);
  check('1분 예약이 사본을 남기고 목록을 비움', (await everyMinute()) && (await copies()).length === 1 && waiting() === 0);
  sql(`update public.orders set payment_status = 'confirmed' where id = '${orderId(1)}';`);
  await everyMinute();
  let rows = await copies();
  check('결제 상태가 바뀌면 앞 사본을 두고 새로 남김', rows.length === 2 && rows[0].payment_status === 'unpaid' && rows[1].payment_status === 'confirmed', rows);

  /* 2) 실패 */
  addOrder(2, 1);
  const broken = { MIRROR_DB: { prepare: (text) => d1.prepare(text), batch: async () => { throw new Error('D1 down'); } } };
  check('Cloudflare 저장이 실패하면 목록에 남음', !(await everyMinute(broken)) && waiting() === 1);
  check('다음 1분에 다시 보냄', (await everyMinute()) && waiting() === 0 && (await copies(`order_id = '${orderId(2)}'`)).length === 1);
  dbDown = true;
  check('DB가 멈춰도 사본은 그대로', !(await everyMinute()) && (await copies()).length === 3);
  dbDown = false;
  sql('alter table public.order_mirror_queue rename to order_mirror_queue_off;');
  addOrder(3, 1);
  check('보낼 목록이 고장 나도 주문은 접수됨', sql(`select count(*) from public.orders where id = '${orderId(3)}'`) === '1');
  sql('alter table public.order_mirror_queue_off rename to order_mirror_queue;');
  check('하루 한 번 최근 주문을 다시 적어 빠진 것을 메움', (await cron('0 19 * * *')) && waiting() === 3 && (await everyMinute()) && (await copies(`order_id = '${orderId(3)}'`)).length === 1);

  /* 3) 백업으로 되살린 뒤 */
  const snapshot = spawnSync('pg_dump', ['--format=custom', dbUrl(DB)], { maxBuffer: 1 << 28 }).stdout;
  // 백업 뒤: 새 계정·새 손님·새 주문, 옛 주문 취소, 손님 하나 탈퇴
  const LATER = '00000000-0000-0000-0000-000000000009';
  sql(`insert into auth.users (id) values ('${LATER}');
       insert into public.customers (id, auth_user_id, name, phone) values ('${customer(2)}', '${LATER}', '백업뒤손님', '01000000002');`);
  addOrder(4, 2);
  sql(`update public.orders set status = 'canceled' where id = '${orderId(1)}';`);
  await everyMinute();
  const before = sql(`select to_jsonb(o) from public.orders o where id in ('${orderId(1)}', '${orderId(4)}') order by id`);
  psql('postgres', `drop database ${DB} with (force);`);
  psql('postgres', `create database ${DB};`);
  const restored = spawnSync('pg_restore', ['--exit-on-error', '-d', dbUrl(DB)], { input: snapshot, encoding: 'utf8' });
  check('하루 전 백업으로 되살림(새 주문 없음)', restored.status === 0 && sql(`select count(*) from public.orders where id = '${orderId(4)}'`) === '0', restored.stderr);

  check('손님 계정은 사본을 볼 수 없음', (await call('/mirror/check', GUEST)).status === 403 && (await call('/mirror/restore', GUEST)).status === 403);
  const found = await call('/mirror/check', STAFF);
  check('빠진 주문과 옛 내용인 주문만 찾음', JSON.stringify(found.body.gaps?.map((gap) => [gap.orderNumber, gap.reason])) === '[["CB-TEST-1","older"],["CB-TEST-4","missing"]]', found);
  const done = await call('/mirror/restore', STAFF);
  check('둘 다 되살림', done.body.restored?.length === 2 && done.body.failed.length === 0, done);
  check('주문 내용이 원래와 글자까지 같음', sql(`select to_jsonb(o) from public.orders o where id in ('${orderId(1)}', '${orderId(4)}') order by id`) === before);
  check('손님·파일·상태 이력도 살아남, 없는 계정 연결은 비움',
    sql(`select c.name, c.auth_user_id is null, (select count(*) from public.order_files where order_id = '${orderId(4)}'), (select count(*) from public.order_status_history where order_id = '${orderId(1)}') from public.customers c where id = '${customer(2)}'`) === '백업뒤손님|t|1|2');
  check('꺼 두었던 검사가 다시 켜짐', sql(`select count(*) from pg_trigger where tgenabled = 'D' and not tgisinternal`) === '0');
  check('다시 찾으면 빠진 주문 없음', (await call('/mirror/check', STAFF)).body.gaps.length === 0);

  /* 4) 탈퇴 */
  sql(`set request.jwt.claim.sub = '${STAFF}'; select public.copybox_delete_my_data('${customer(2)}');`);
  await everyMinute();
  rows = await copies(`customer_id = '${customer(2)}'`);
  check('탈퇴하면 그 손님 사본의 개인정보를 모두 비움', rows.length >= 2 && rows.every((row) => row.payload === null && row.withdrawn === 1), rows);
  sql(`alter table public.customers disable trigger user; update public.customers set deleted_at = null, name = '백업뒤손님' where id = '${customer(2)}'; alter table public.customers enable trigger user;`);
  check('옛 백업으로 되돌아온 탈퇴 손님을 찾음', (await call('/mirror/check', STAFF)).body.withdrawnCount === 1);
  check('다시 탈퇴 처리함', (await call('/mirror/restore', STAFF)).body.withdrawnCount === 1 && sql(`select name from public.customers where id = '${customer(2)}'`) === '탈퇴한 고객');
  await everyMinute();

  /* 5) 보관 기간 */
  const shift = (days) => d1.prepare(`update order_copies set changed_at = strftime('%Y-%m-%dT%H:%M:%fZ', changed_at, '-${days} days') where order_id = ?1`);
  await shift(8).bind(orderId(1)).run();
  await shift(4).bind(orderId(2)).run();
  await d1.prepare("update order_copies set ordered_at = '2020-01-01T00:00:00.000Z' where order_id = ?1").bind(orderId(3)).run();
  await cron('0 19 * * *');
  rows = await copies(`order_id = '${orderId(1)}'`);
  check('5일 지난 사본은 마지막 거래 기록만 남기고 손님 정보를 비움', rows.length === 1 && rows[0].payload === null && rows[0].status === 'canceled' && rows[0].total_price === 500, rows);
  check('5일 안 된 사본은 그대로', (await copies(`order_id = '${orderId(2)}'`)).every((row) => row.payload));
  check('5년 지난 거래 기록은 지움', (await copies(`order_id = '${orderId(3)}'`)).length === 0);

  /* 6) 알림과 권한 */
  sql(`insert into public.backup_runs (ok, kind) values (true, 'auto'); update public.order_mirror_queue set queued_at = now() - interval '2 hours';`);
  mails.length = 0;
  await cron('0 19 * * *');
  check('사본이 밀리면 하루 한 번 메일 하나', mails.length === 1 && mails[0].includes('밀려'), mails);
  await everyMinute();
  mails.length = 0;
  sql('delete from public.order_mirror_queue;');
  await cron('0 19 * * *');
  check('문제가 없으면 메일 없음', mails.length === 0, mails);
  check('손님·비회원 권한으로는 사본 함수를 못 부름', Number(sql(`select count(*) from pg_proc p, (values ('anon'), ('authenticated')) r(name) where p.proname like 'copybox_mirror%' and has_function_privilege(r.name, p.oid, 'execute')`)) === 0);
  check('비회원은 보낼 목록을 못 봄', sql(`select has_table_privilege('anon', 'public.order_mirror_queue', 'select')`) === 'f');
  check('사본 저장소를 연결 안 하면 조용히 쉼', await cron('* * * * *', { MIRROR_DB: undefined }));

  /* 7) 월 주문 30건 알림 — 2027년 1월(한국 시간)에 주문을 넣고 새벽 4시 예약을 돌립니다 */
  const fourAm = (date) => Date.parse(`${date}T04:00:00+09:00`);
  const daily = async (date) => {
    mails.length = 0;
    await cron('0 19 * * *', {}, fourAm(date));
    return mails.filter((text) => text.includes('택배사'));
  };
  const addMany = (count, at, status = 'received', payment = 'confirmed') => sql(`set session_replication_role = replica;
    insert into public.orders (order_number, customer_id, color_mode, sides, pages, copies, page_unit_price, print_cost, total_price, status, payment_status, created_at)
    select 'CB-MONTH-' || gen_random_uuid(), '${customer(1)}', 'mono', 'single', 10, 1, 50, 500, 500, '${status}', '${payment}', '${at}' from generate_series(1, ${count});`);
  addMany(29, '2027-01-10T12:00:00+09:00');
  addMany(1, '2027-01-01T00:00:00+09:00');
  addMany(5, '2026-12-31T23:59:59+09:00');
  addMany(5, '2027-02-01T00:00:00+09:00');
  addMany(5, '2027-01-10T12:00:00+09:00', 'canceled');
  addMany(5, '2027-01-10T12:00:00+09:00', 'received', 'unpaid');
  check('30건까지는 알림 없음(앞뒤 달·취소·미결제는 안 셈)', (await daily('2027-01-20')).length === 0, mails);
  addMany(1, '2027-01-31T23:59:59+09:00');
  mailDown = true;
  await daily('2027-02-01');
  check('메일이 실패하면 보낸 것으로 적지 않음', sql('select count(*) from public.monthly_order_alerts') === '0');
  mailDown = false;
  const busy = await daily('2027-02-01');
  check('말일에 31건째가 와도 다음 날 새벽에 알림', busy.length === 1 && busy[0].includes('1월 주문이 31건'), mails);
  check('그달에 한 번만', (await daily('2027-02-01')).length === 0, mails);
  addMany(26, '2027-02-10T12:00:00+09:00');
  check('다음 달에 또 넘으면 다시 한 번', (await daily('2027-02-11')).length === 1 && (await daily('2027-02-12')).length === 0, mails);
  check('메일은 모두 사장님께만', receivers.every((to) => to === env.OWNER_EMAIL), receivers);
  check('손님·비회원은 알림 기록을 못 봄', sql(`select has_table_privilege('anon', 'public.monthly_order_alerts', 'select') or has_table_privilege('authenticated', 'public.monthly_order_alerts', 'select')`) === 'f');
  console.log(`모두 통과: ${passed}개`);
} finally {
  await mf.dispose();
  psql('postgres', `drop database if exists ${DB} with (force);`);
  rmSync(folder, { recursive: true, force: true });
}
