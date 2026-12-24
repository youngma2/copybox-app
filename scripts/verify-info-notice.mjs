/**
 * 보관 기간 안내 메일 시험 — 진짜 Worker 코드 + 로컬 PostgreSQL. 메일은 가짜 주소로 받아 실제로 보내지 않습니다.
 * 먼저 worker 폴더에서 npm install.
 *   COPYBOX_TEST_PG=postgresql://postgres:비밀번호@127.0.0.1:5432/postgres node scripts/verify-info-notice.mjs
 * 시험용 DB 하나를 만들고 지웁니다. 실제 DB 주소를 넣지 마세요.
 */
import { spawnSync } from 'node:child_process';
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
const DB = 'copybox_notice_test';
function psql(name, text) {
  const url = Object.assign(new URL(admin), { pathname: `/${name}` }).href;
  const run = spawnSync('psql', [url, '-XqAt', '-v', 'ON_ERROR_STOP=1'], { input: text, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (run.status !== 0) throw new Error(run.stderr.trim());
  return run.stdout.trim();
}
const sql = (text) => psql(DB, text);
let failed = 0;
function check(label, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${ok ? '' : ` ${JSON.stringify(detail)}`}`);
  if (!ok) failed += 1;
}

const mimic = readFileSync(join(root, 'tools/db-backup/test_backup.py'), 'utf8').match(/SUPABASE = """([\s\S]*?)"""/)[1];
psql('postgres', `drop database if exists ${DB} with (force);`);
psql('postgres', `create database ${DB};`);
const folder = mkdtempSync(join(tmpdir(), 'copybox-notice-'));
try {
  sql(mimic);
  const order = (name) => Number(name.replace(/\D/g, '') || 0);
  for (const file of readdirSync(join(root, 'supabase')).filter((name) => /^schema.*\.sql$/.test(name)).sort((a, b) => order(a) - order(b))) {
    sql(readFileSync(join(root, 'supabase', file), 'utf8'));
  }
  sql(readFileSync(join(root, 'supabase/schema_batch33.sql'), 'utf8'));

  await build({ entryPoints: [join(root, 'worker/src/index.ts')], bundle: true, format: 'esm', outfile: join(folder, 'worker.mjs'), logLevel: 'error' });
  const worker = (await import(pathToFileURL(join(folder, 'worker.mjs')))).default;
  let mails = [];
  let mailStatus = () => 200;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(String(input));
    if (url.hostname === 'api.resend.com') {
      const mail = { ...JSON.parse(init.body), key: init.headers['Idempotency-Key'] };
      const status = mailStatus(mail);
      if (status === 200) mails.push(mail);
      return new Response('{}', { status });
    }
    const name = url.pathname.replace('/rest/v1/rpc/', '');
    if (name === 'copybox_info_notices_due') return new Response(sql(`set role service_role; select coalesce(json_agg(r), '[]') from public.${name}(${JSON.parse(init.body).p_limit}) r;`));
    if (name === 'copybox_mark_info_notice') { sql(`set role service_role; select public.${name}('${JSON.parse(init.body).p_customer_id}');`); return new Response('null'); }
    return new Response('[]');
  };
  const env = { SUPABASE_URL: 'http://db.test', SUPABASE_ANON_KEY: 'a', SUPABASE_SERVICE_ROLE_KEY: 's', ALLOWED_ORIGINS: '', SITE_URL: 'https://copybox.newdnp.com/',
    RESEND_API_KEY: 'test', MAIL_FROM: 'test@example.com', AUTO_MAIL: 'on', BUCKET: { delete: async () => {} } };
  const at = Date.parse('2026-12-24T19:00:00Z');
  async function run(extra = {}) {
    mails = [];
    const jobs = [];
    await worker.scheduled({ cron: '0 19 * * *', scheduledTime: at }, { ...env, ...extra }, { waitUntil: (job) => jobs.push(job) });
    await Promise.all(jobs);
    return mails.map((mail) => mail.to[0].split('@')[0]).sort().join();
  }

  function newOrder(customer, days, consent) {
    sql(`alter table public.orders disable trigger user;
      insert into public.orders (customer_id, status, color_mode, sides, pages, copies, page_unit_price, print_cost, total_price, payment_status, payment_method, pickup, created_at, info_retention_consent)
        values ('${customer}', 'delivered', 'mono', 'single', 10, 1, 50, 500, 500, 'confirmed', 'card', 'store', now() - interval '3 years' + interval '${days} days', ${consent});
      alter table public.orders enable trigger user;`);
  }
  /** left: 지워질 때까지 남은 날 */
  function newCustomer(name, left, { consent = true, email = `${name}@example.com` } = {}) {
    const id = randomUUID();
    sql(`insert into public.customers (id, auth_user_id, name, phone, email) values ('${id}', null, '<b>${name}</b>', '01012345678', ${email ? `'${email}'` : 'null'});`);
    newOrder(id, left, consent);
    return id;
  }
  const soon = newCustomer('soon', 29);
  newCustomer('later', 32);
  newCustomer('over', -1);
  newCustomer('no', 20, { consent: false });
  newCustomer('nomail', 20, { email: null });
  const again = newCustomer('again', 20);
  newOrder(again, 300, true);

  check('스위치가 꺼져 있으면 안 보냄', (await run({ AUTO_MAIL: undefined })) === '');
  mailStatus = () => 500;
  check('메일이 실패하면 표시하지 않음', (await run()) === '' && sql('select count(*) from public.info_notices') === '0');
  mailStatus = () => 200;
  const sent = await run();
  check('30일 안에 지워질, 동의한 손님에게만', sent === 'soon', sent);
  const mail = mails[0] ?? {};
  const until = sql(`select to_char((max(created_at) + interval '3 years') at time zone 'Asia/Seoul', 'YYYY"년 "FMMM"월 "FMDD"일"') from public.orders where customer_id = '${soon}'`);
  check('제목과 본문에 지워지는 날짜', mail.subject?.includes(until) && mail.html?.includes(until), { until, subject: mail.subject });
  check('이름의 특수문자를 그대로 넣지 않음', mail.html?.includes('&lt;b&gt;soon'));
  check('연락처·주소·주문 내용은 안 넣음', !/01012345678|CB-/.test(mail.html ?? ''));
  check('사업자 정보와 내 주문 링크', mail.html?.includes('659-28-00335') && mail.html.includes('https://copybox.newdnp.com/#/history'));
  check('아침 10시에 도착', mail.scheduled_at === '2026-12-25T01:00:00.000Z', mail.scheduled_at);
  check('한 번만 보냄', (await run()) === '');
  sql(`update public.info_notices set sent_at = now() - interval '1200 days' where customer_id = '${soon}';`);
  check('다시 주문한 뒤 새 3년이 끝날 때는 다시 보냄', (await run()) === 'soon');
  for (const role of ['anon', 'authenticated']) {
    let denied = 0;
    for (const text of ['select * from public.copybox_info_notices_due()', `select public.copybox_mark_info_notice('${soon}')`, 'select * from public.info_notices']) {
      try { sql(`set role ${role}; ${text};`); } catch (error) { denied += /permission denied/.test(error.message) ? 1 : 0; }
    }
    check(`${role} 은 안내 목록을 보거나 바꿀 수 없음`, denied === 3, denied);
  }
} finally {
  rmSync(folder, { recursive: true, force: true });
  psql('postgres', `drop database if exists ${DB} with (force);`);
}
console.log(failed ? `실패 ${failed}건` : '모두 통과');
process.exit(failed ? 1 : 0);
