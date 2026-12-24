/**
 * [찾으러 오세요] 문자 시험 — 진짜 Worker 코드 + 로컬 PostgreSQL + 가짜 NHN Cloud (진짜 문자는 나가지 않음).
 *   COPYBOX_TEST_PG=postgresql://postgres:비밀번호@127.0.0.1:5432/postgres node scripts/verify-ready-sms.mjs
 * 시험용 DB 하나를 만들고 지웁니다. 실제 DB 주소를 넣지 마세요. (먼저 worker 에서 npm install)
 */
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(import.meta.dirname, '..');
const { build } = createRequire(join(root, 'worker/package.json'))('esbuild');
const admin = new URL(process.env.COPYBOX_TEST_PG ?? 'http://none');
if (!['127.0.0.1', 'localhost'].includes(admin.hostname)) throw new Error('COPYBOX_TEST_PG 에 로컬 PostgreSQL 주소를 넣어 주세요.');
const DB = 'copybox_ready_sms_test';
const dbUrl = (name) => Object.assign(new URL(admin), { pathname: `/${name}` }).href;
const PSQL = ['-XqAt', '-v', 'ON_ERROR_STOP=1'];
function psql(name, text) {
  const run = spawnSync('psql', [dbUrl(name), ...PSQL], { input: text, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (run.status !== 0) throw new Error(run.stderr.trim());
  return run.stdout.trim();
}
const sql = (text) => psql(DB, text);
/** 동시에 누르는 시험을 위해 기다리지 않고 부릅니다. */
const sqlAsync = (text) =>
  new Promise((done, fail) => {
    const run = spawn('psql', [dbUrl(DB), ...PSQL]);
    let out = '';
    let err = '';
    run.stdout.on('data', (chunk) => (out += chunk));
    run.stderr.on('data', (chunk) => (err += chunk));
    run.on('close', (code) => (code === 0 ? done(out.trim()) : fail(new Error(err.trim()))));
    run.stdin.end(text);
  });
const quote = (value) => `'${String(value).replaceAll("'", "''")}'`;
let failed = 0;
function check(label, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${ok ? '' : ` ${JSON.stringify(detail)}`}`);
  if (!ok) failed += 1;
}

/* ---- DB 준비: 백업 시험과 같은 Supabase 흉내 ---- */
const mimic = readFileSync(join(root, 'tools/db-backup/test_backup.py'), 'utf8').match(/SUPABASE = """([\s\S]*?)"""/)[1];
psql('postgres', `drop database if exists ${DB} with (force);`);
psql('postgres', `create database ${DB};`);
sql(mimic);
const number = (name) => Number(name.replace(/\D/g, '') || 0);
for (const file of readdirSync(join(root, 'supabase')).filter((name) => /^schema.*\.sql$/.test(name)).sort((a, b) => number(a) - number(b))) {
  sql(readFileSync(join(root, 'supabase', file), 'utf8'));
}
sql(readFileSync(join(root, 'supabase/schema_batch31.sql'), 'utf8')); // 두 번 실행해도 괜찮은지
const STAFF = randomUUID();
const GUEST = randomUUID();
const CUSTOMER = randomUUID();
const PHONE = '01000000001';
sql(`insert into auth.users (id) values ('${STAFF}'), ('${GUEST}');
     insert into public.staff_members (user_id) values ('${STAFF}');
     insert into public.customers (id, auth_user_id, name, phone) values ('${CUSTOMER}', '${GUEST}', '시험손님', '${PHONE}');`);
let count = 0;
/** 새 주문 검사는 이 시험의 대상이 아니라 트리거를 끄고 넣습니다. */
function addOrder(status, pickup = 'store') {
  const id = randomUUID();
  count += 1;
  sql(`alter table public.orders disable trigger user;
    insert into public.orders (id, order_number, customer_id, color_mode, sides, pages, copies, page_unit_price, print_cost, total_price, status, pickup)
    values ('${id}', 'CB-SMS-${count}', '${CUSTOMER}', 'mono', 'single', 10, 1, 50, 500, 500, '${status}', '${pickup}');
    alter table public.orders enable trigger user;`);
  return id;
}

/* ---- 가짜 NHN Cloud 와 Supabase REST ---- */
const sent = [];
const NHN_OK = { header: { isSuccessful: true, resultCode: 0, resultMessage: 'SUCCESS' }, body: { data: { requestId: 'nhn-1', sendResultList: [{ resultCode: 0, resultMessage: 'SUCCESS' }] } } };
let nhn = () => Response.json(NHN_OK);
let msgStatus = '2';
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(String(input));
  if (url.hostname === 'sms.api.nhncloudservice.com') {
    if (init.method === 'GET') return Response.json({ header: { isSuccessful: true }, body: { data: { msgStatus, resultCode: '3001' } } });
    sent.push({ url: url.pathname, headers: init.headers, body: JSON.parse(init.body) });
    return nhn();
  }
  const token = init.headers.Authorization.replace('Bearer ', '');
  const role = token === 'service' ? 'set role service_role;' : `set role authenticated; set request.jwt.claim.sub = '${token}';`;
  const name = url.pathname.replace('/rest/v1/rpc/', '');
  const args = Object.entries(JSON.parse(init.body)).map(([key, value]) => `${key} => ${quote(value)}`);
  try {
    if (name === 'copybox_ready_sms_finish') {
      await sqlAsync(`${role} select public.${name}(${args});`);
      return new Response(null, { status: 204 });
    }
    return new Response(await sqlAsync(name === 'copybox_ready_sms_waiting'
      ? `${role} select coalesce(json_agg(r), '[]') from public.${name}() r;`
      : `${role} select to_json(public.${name}(${args}));`));
  } catch (error) {
    // PostgREST 처럼 이유만 돌려줍니다.
    return Response.json({ message: error.message.match(/ERROR: +(.*)/)?.[1] ?? error.message }, { status: 400 });
  }
};

const folder = mkdtempSync(join(tmpdir(), 'copybox-sms-'));
const bundle = (entry, out) => build({ entryPoints: [join(root, entry)], bundle: true, format: 'esm', outfile: join(folder, out), logLevel: 'error' }).then(() => import(pathToFileURL(join(folder, out))));
const worker = (await bundle('worker/src/index.ts', 'worker.mjs')).default;
const { SMS, smsBytes } = await bundle('src/config/sms.ts', 'sms.mjs');
const env = {
  SUPABASE_URL: 'http://db.test', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service', ALLOWED_ORIGINS: 'http://app.test',
  READY_SMS: 'on', NHN_SMS_APP_KEY: 'app-key', NHN_SMS_SECRET_KEY: 'secret-key',
};
const TEXT = `[카피박스] 시험손님님, 다 됐어요.\n왼쪽 두 번째 칸 비밀번호 4821\n${SMS.notice}`;
async function call(body, { token = STAFF, path = '/notify/ready-sms', extra = {} } = {}) {
  const response = await worker.fetch(
    new Request(`http://worker.test${path}`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }),
    { ...env, ...extra },
  );
  return { status: response.status, body: await response.json() };
}
const input = (orderId, more = {}) => ({ orderId, requestId: randomUUID(), phone: '010-0000-0001', text: TEXT, again: false, ...more });
const statuses = (orderId) => sql(`select string_agg(status, ',' order by created_at) from public.ready_sms_logs where order_id = '${orderId}'`);
async function everyMinute() {
  const jobs = [];
  await worker.scheduled({ cron: '* * * * *', scheduledTime: Date.now() }, env, { waitUntil: (job) => jobs.push(job) });
  await Promise.all(jobs);
}

try {
  const done = addOrder('done');
  const status = (extra) => call({}, { path: '/notify/ready-sms-status', extra }).then((r) => r.body.enabled);
  check('켜짐: on 과 열쇠 두 개가 다 있을 때만', (await status()) && !(await status({ READY_SMS: 'off' })) && !(await status({ NHN_SMS_SECRET_KEY: '' })));
  check('꺼져 있으면 안 나감', (await call(input(done), { extra: { READY_SMS: 'off' } })).status === 501 && sent.length === 0);
  check('손님 계정은 못 보냄', (await call(input(done), { token: GUEST })).status === 403 && sent.length === 0);
  check('발신 전용 안내가 빠지면 거절', (await call(input(done, { text: '다 됐어요' }))).status === 400);
  check('이모지·너무 긴 문구 거절', (await call(input(done, { text: `🎉\n${SMS.notice}` }))).status === 400 && (await call(input(done, { text: `${'가'.repeat(1000)}\n${SMS.notice}` }))).status === 400);
  check('화면의 번호가 손님 번호와 다르면 거절', (await call(input(done, { phone: '01099999999' }))).status === 400);
  check('완료 전·택배 주문은 거절', (await call(input(addOrder('received')))).status === 400 && (await call(input(addOrder('done', 'delivery')))).status === 400);
  check('여기까지 한 통도 안 나감', sent.length === 0 && sql('select count(*) from public.ready_sms_logs') === '0');

  const twice = await Promise.all([call(input(done)), call(input(done))]);
  check('두 창에서 같이 눌러도 한 통만', sent.length === 1 && twice.filter((r) => r.status === 200).length === 1, twice);
  const [mail] = sent;
  check('NHN 긴 문자 주소와 열쇠', mail.url === '/sms/v3.0/appKeys/app-key/sender/mms' && mail.headers['X-Secret-Key'] === 'secret-key');
  check('보내는 번호·받는 번호·문구', mail.body.sendNo === '0319752782' && mail.body.recipientList[0].recipientNo === PHONE && mail.body.body === TEXT && smsBytes(mail.body.title) <= 40, mail.body);
  check('접수 기록과 알린 시각이 남음', statuses(done) === 'accepted' && sql(`select ready_notice_at is not null from public.orders where id = '${done}'`) === 't');
  const repeat = await call(input(done));
  check('모르고 또 누르면 거절하고 이유를 한글로 알림', repeat.status === 400 && repeat.body.error.startsWith('이미 문자를 보낸 주문이에요') && sent.length === 1, repeat);
  const again = input(done, { again: true });
  check('알고 다시 보내면 나감', (await call(again)).body.status === 'accepted' && sent.length === 2);
  check('같은 요청 번호는 다시 보내도 거절', (await call(again)).status === 400 && sent.length === 2);

  await everyMinute();
  check('아직 가는 중이면 그대로', statuses(done) === 'accepted,accepted');
  msgStatus = '3';
  await everyMinute();
  check('도착하면 성공으로 바뀜', statuses(done) === 'delivered,delivered' && sent.length === 2);

  const refused = addOrder('done');
  nhn = () => Response.json({ header: { isSuccessful: false, resultCode: -2019, resultMessage: `bad 010-0000-0001 ${PHONE}` } });
  const bad = await call(input(refused));
  check('NHN 이 거절하면 실패로 남고 번호는 가림', bad.body.status === 'failed' && statuses(refused) === 'failed' && !/0000/.test(bad.body.detail), bad);
  check('실패하면 알린 시각은 안 남음', sql(`select ready_notice_at is null from public.orders where id = '${refused}'`) === 't');
  nhn = () => Response.json({ ...NHN_OK, body: { data: { requestId: 'x', sendResultList: [{ resultCode: -2019, resultMessage: 'bad' }] } } });
  check('받는 사람만 거절돼도 실패', (await call(input(refused))).body.status === 'failed');
  nhn = () => Promise.reject(new Error('timeout'));
  check('답이 없으면 확인 안 됨', (await call(input(refused))).body.status === 'unknown' && statuses(refused) === 'failed,failed,unknown');
  nhn = () => Response.json(NHN_OK);
  const before = sent.length;
  check('확인 안 됨 뒤에는 알고 눌러야 나감', (await call(input(refused))).status === 400 && sent.length === before && (await call(input(refused, { again: true }))).body.status === 'accepted');
  msgStatus = '0';
  await everyMinute();
  check('통신사에서 실패하면 실패로 바뀜', statuses(refused).endsWith('failed'));

  const rows = sql('select json_agg(l) from public.ready_sms_logs l');
  check('문구·비밀번호·전화번호는 DB에 없음', !rows.includes('4821') && !rows.includes(PHONE) && !rows.includes('왼쪽'));
  check('손님 계정은 기록을 못 봄', sql(`set role authenticated; set request.jwt.claim.sub = '${GUEST}'; select count(*) from public.ready_sms_logs;`) === '0');
  let blocked = false;
  try {
    sql(`set role authenticated; set request.jwt.claim.sub = '${STAFF}'; select public.copybox_ready_sms_finish('${again.requestId}', 'failed', '', '');`);
  } catch {
    blocked = true;
  }
  check('결과 기록은 서버만', blocked);
} finally {
  psql('postgres', `drop database if exists ${DB} with (force);`);
  rmSync(folder, { recursive: true, force: true });
}
console.log(failed ? `실패 ${failed}개` : '모두 통과');
process.exit(failed ? 1 : 0);
