/**
 * 주문·문의 메일 시험 — 진짜 Worker 코드 + 로컬 PostgreSQL (메일은 가짜로 받아 모읍니다).
 *   COPYBOX_TEST_PG=postgresql://postgres:비밀번호@127.0.0.1:5432/postgres node scripts/verify-order-mail.mjs
 * 시험용 DB 하나를 만들고 지웁니다. 실제 DB 주소를 넣지 마세요. (먼저 worker 에서 npm install)
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(import.meta.dirname, '..');
const { build } = createRequire(join(root, 'worker/package.json'))('esbuild');
const admin = new URL(process.env.COPYBOX_TEST_PG ?? 'http://none');
if (!['127.0.0.1', 'localhost'].includes(admin.hostname)) throw new Error('COPYBOX_TEST_PG 에 로컬 PostgreSQL 주소를 넣어 주세요.');
const DB = 'copybox_mail_test';

function psql(name, sql) {
  const url = Object.assign(new URL(admin), { pathname: `/${name}` }).href;
  const run = spawnSync('psql', [url, '-XqAt', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' });
  if (run.status !== 0) throw new Error(run.stderr.trim());
  return run.stdout.trim();
}
const sql = (text) => psql(DB, text);
const quote = (value) => `'${String(value).replaceAll("'", "''")}'`;
const as = (user, text) => sql(`set role authenticated; set request.jwt.claim.sub = '${user}'; ${text}`);
const refused = (action) => {
  try {
    action();
    return false;
  } catch {
    return true;
  }
};

let failed = 0;
function check(label, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${ok ? '' : ` ${JSON.stringify(detail)}`}`);
  if (!ok) failed += 1;
}

const STAFF = '00000000-0000-0000-0000-000000000001';
const GUEST_A = '00000000-0000-0000-0000-00000000000a';
const GUEST_B = '00000000-0000-0000-0000-00000000000b';
const CUSTOMER = { a: '00000000-0000-0000-0000-0000000000ca', b: '00000000-0000-0000-0000-0000000000cb' };
const orderId = (n) => `00000000-0000-0000-0000-0000000000d${n}`;
const folder = mkdtempSync(join(tmpdir(), 'copybox-mail-'));

try {
  psql('postgres', `drop database if exists ${DB} with (force);`);
  psql('postgres', `create database ${DB};`);
  sql(readFileSync(join(root, 'tools/db-backup/test_backup.py'), 'utf8').match(/SUPABASE = """([\s\S]*?)"""/)[1]);
  const number = (name) => Number(name.replace(/\D/g, '') || 0);
  const files = readdirSync(join(root, 'supabase')).filter((name) => /^schema.*\.sql$/.test(name)).sort((x, y) => number(x) - number(y));
  for (const file of [...files, 'schema_batch18.sql', 'schema_batch30.sql']) sql(readFileSync(join(root, 'supabase', file), 'utf8')); // 18·30차는 두 번 실행해도 되는지까지
  sql(`insert into auth.users (id, email) values ('${STAFF}', 'staff@example.com'), ('${GUEST_A}', null), ('${GUEST_B}', null);
       insert into public.staff_members (user_id) values ('${STAFF}');
       insert into public.customers (id, auth_user_id, name, phone, email, provider) values
         ('${CUSTOMER.a}', '${GUEST_A}', '김<b>손님', '01011112222', 'a@example.com', 'guest'),
         ('${CUSTOMER.b}', '${GUEST_B}', '이손님', '01033334444', null, 'guest');`);
  // 새 주문 금액 검사는 이 시험의 대상이 아니라, 검사 트리거만 끄고 넣습니다.
  const validators = sql(`select tgname from pg_trigger where tgrelid = 'public.orders'::regclass and not tgisinternal
    and tgname not in ('orders_mail_enqueue', 'orders_log_status', 'orders_touch_updated_at')`).split('\n');
  const toggle = (word) => validators.map((name) => `alter table public.orders ${word} trigger ${name};`).join('');
  const addOrder = (n, who, payment = 'confirmed') =>
    sql(`${toggle('disable')}
      insert into public.orders (id, order_number, customer_id, color_mode, sides, pages, copies, page_unit_price, print_cost, shipping_fee, packaging_fee, total_price, address, customer_request, payment_status, due_ship_date)
      values ('${orderId(n)}', 'CB-TEST-${n}', '${CUSTOMER[who]}', 'mono', 'single', 10, 1, 50, 500, 4000, 800, 5300, '비밀 주소', '비밀 요청', '${payment}', '2027-01-05');
      ${toggle('enable')}`);
  const write = (user, n, who, author, body) =>
    as(user, `insert into public.order_messages (order_id, customer_id, author, body, created_at, checked_at)
              values ('${orderId(n)}', '${CUSTOMER[who]}', '${author}', ${quote(body)}, '2020-01-01', '2020-01-01');`);
  const needs = (n) => sql(`select public.copybox_needs_reply('${orderId(n)}')`) === 't';
  const waiting = (kind) => Number(sql(`select count(*) from public.mail_outbox where finished_at is null and kind = '${kind}'`));
  /** 기다리는 시간이 지난 것처럼 */
  const skipWait = () => sql('update public.mail_outbox set send_after = now() where finished_at is null');

  let mails = [];
  let mailDown = false;
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    if (url.hostname === 'api.resend.com') {
      mails.push({ ...JSON.parse(init.body), key: init.headers['Idempotency-Key'] });
      return new Response('{}', { status: mailDown ? 500 : 200 });
    }
    const name = url.pathname.replace('/rest/v1/rpc/', '');
    const args = Object.entries(JSON.parse(init.body)).map(([key, value]) => `${key} => ${quote(value)}`);
    if (name === 'copybox_mail_done') {
      sql(`set role service_role; select public.${name}(${args});`);
      return new Response(null, { status: 204 });
    }
    return new Response(sql(`set role service_role; select coalesce(json_agg(r), '[]') from public.${name}(${args}) r;`));
  };
  await build({ entryPoints: [join(root, 'worker/src/index.ts')], bundle: true, format: 'esm', outfile: join(folder, 'worker.mjs'), logLevel: 'error' });
  const worker = (await import(pathToFileURL(join(folder, 'worker.mjs')))).default;
  async function minute(extra = {}) {
    const env = {
      SUPABASE_URL: 'http://db.test', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service', RESEND_API_KEY: 'test',
      MAIL_FROM: 'shop@example.com', OWNER_EMAIL: 'owner@example.com', SITE_URL: 'https://site.test/', AUTO_MAIL: 'on', ...extra,
    };
    mails = [];
    const jobs = [];
    await worker.scheduled({ cron: '* * * * *', scheduledTime: Date.now() }, env, { waitUntil: (job) => jobs.push(job) });
    await Promise.all(jobs);
    return mails;
  }
  const to = (address) => mails.filter((mail) => mail.to[0] === address);

  /* ---- 주문 메일 ---- */
  addOrder(1, 'a');
  await minute({ AUTO_MAIL: 'off' });
  check('스위치가 꺼져 있으면 한 통도 안 감', mails.length === 0 && waiting('order_owner') === 1);
  await minute();
  const [ownerMail] = to('owner@example.com');
  const [guestMail] = to('a@example.com');
  check('주문 하나에 사장님·손님 한 통씩', mails.length === 2 && ownerMail && guestMail, mails);
  check('사장님 메일: 번호·품목·금액·링크', ['CB-TEST-1', 'A4 흑백', '5,300원', 'https://site.test/#/admin?order=CB-TEST-1'].every((text) => ownerMail.text.includes(text)), ownerMail);
  check('사장님 메일: 손님 정보 없음', !/손님|01011112222|a@example|비밀/.test(JSON.stringify(ownerMail)), ownerMail);
  check('손님 메일: 사업자 정보', ['뉴디앤피', '김영민', '탄중로 346', '031-975-2781', '659-28-00335'].every((text) => guestMail.html.includes(text)));
  const key = (n) => sql(`select key from public.order_links where order_id = '${orderId(n)}'`);
  check('손님 메일: 주문번호·금액·주문 링크·답장 주소', guestMail.html.includes('CB-TEST-1') && guestMail.html.includes('5,300원') && guestMail.html.includes('내 주문 보기') && guestMail.html.includes(`https://site.test/#/o?k=${key(1)}"`) && guestMail.reply_to.includes('copybox'));
  check('손님 메일: 이름 속 태그가 글자로만', guestMail.html.includes('김&lt;b&gt;손님'));
  check('다음 1분에 또 보내지 않음', (await minute()).length === 0);
  sql(`update public.orders set payment_status = 'awaiting_deposit' where id = '${orderId(1)}';
       update public.orders set payment_status = 'confirmed' where id = '${orderId(1)}'`);
  check('결제 확인을 다시 눌러도 접수 메일은 한 번', (await minute()).length === 0);
  addOrder(2, 'a', 'awaiting_deposit');
  check('결제를 안 마친 주문은 메일 없음', (await minute()).length === 0);
  sql(`update public.orders set payment_status = 'confirmed' where id = '${orderId(2)}'`);
  check('결제가 확인되면 그때 감', (await minute()).length === 2);
  addOrder(3, 'b');
  await minute();
  check('메일 주소가 없는 손님은 사장님 메일만', mails.length === 1 && sql(`select result from public.mail_outbox where order_id = '${orderId(3)}' and kind = 'order_customer'`) === 'no_email');

  /* ---- 문의 권한 ---- */
  write(GUEST_A, 1, 'a', 'customer', '비밀 문의 1');
  check('손님 글 → [답변 대기] (꾸민 확인 시각은 무시)', needs(1));
  check('글 시각은 DB가 정함', sql(`select created_at > now() - interval '1 minute' from public.order_messages limit 1`) === 't');
  check('다른 손님은 못 봄', as(GUEST_B, 'select count(*) from public.order_messages;') === '0');
  check('다른 손님 주문에 못 씀', refused(() => write(GUEST_B, 1, 'a', 'customer', 'x')));
  check('손님이 사장님인 척 못 씀', refused(() => write(GUEST_A, 1, 'a', 'admin', 'x')));
  check('손님은 [확인함] 못 누름', refused(() => as(GUEST_A, `select public.copybox_check_question('${orderId(1)}', now());`)));
  check('손님은 메일 목록·보내기 함수에 못 닿음', refused(() => as(GUEST_A, 'select * from public.mail_outbox;')) && refused(() => as(GUEST_A, 'select * from public.copybox_mail_take();')));

  /* ---- 문의 메일 ---- */
  for (let i = 2; i <= 5; i += 1) write(GUEST_A, 1, 'a', 'customer', `비밀 문의 ${i}`);
  check('글을 쓰는 동안은 기다림', (await minute()).length === 0);
  skipWait();
  await minute();
  check('연달아 5개 써도 사장님께 한 통', mails.length === 1 && mails[0].to[0] === 'owner@example.com', mails);
  check('문의 메일: 번호·링크만', mails[0].text.includes('admin?order=CB-TEST-1&ask=1') && !/비밀|손님|0101111/.test(JSON.stringify(mails[0])));
  write(GUEST_A, 1, 'a', 'customer', '또 문의');
  check('같은 주문은 10분 뒤에', sql(`select send_after > now() + interval '9 minutes' from public.mail_outbox where finished_at is null and kind = 'question_owner'`) === 't');
  write(STAFF, 1, 'a', 'admin', '비밀 답글');
  check('답글을 달면 [답변 대기] 꺼짐', !needs(1));
  skipWait();
  await minute();
  check('이미 답한 문의는 안 보내고 손님께 답글 메일만', mails.length === 1 && mails[0].to[0] === 'a@example.com' && mails[0].subject.includes('답글'), mails);
  check('답글 메일: 내용 없이 링크와 사업자 정보', !mails[0].html.includes('비밀 답글') && mails[0].html.includes(`#/o?k=${key(1)}&amp;ask=1`) && mails[0].html.includes('031-975-2781'));

  /* ---- [확인함] ---- */
  write(GUEST_A, 1, 'a', 'customer', '감사합니다');
  const seen = sql(`select max(created_at) from public.order_messages`);
  write(GUEST_A, 1, 'a', 'customer', '아 하나 더요');
  as(STAFF, `select public.copybox_check_question('${orderId(1)}', '${seen}');`);
  check('본 글까지만 확인됨 — 새 글은 [답변 대기]로 남음', needs(1));
  as(STAFF, `select public.copybox_check_question('${orderId(1)}', now());`);
  check('[확인함]으로 꺼짐', !needs(1));
  skipWait();
  check('확인한 문의는 메일 안 감', (await minute()).length === 0);

  /* ---- 메일이 막혔을 때 ---- */
  write(GUEST_A, 2, 'a', 'customer', '막힘 시험');
  mailDown = true;
  skipWait();
  const [firstTry] = await minute();
  check('메일이 막혀도 글과 [답변 대기]는 남음', needs(2) && waiting('question_owner') === 1);
  check('바로 또 보내지 않고 5분 기다림', (await minute()).length === 0);
  mailDown = false;
  skipWait();
  const [secondTry] = await minute();
  check('다시 보낼 때 같은 표시라 두 통이 안 됨', firstTry.key && firstTry.key === secondTry.key);
  write(GUEST_A, 2, 'a', 'customer', '계속 막힘');
  mailDown = true;
  for (let i = 0; i < 6; i += 1) {
    skipWait();
    await minute();
  }
  mailDown = false;
  check('다섯 번 실패하면 멈춤', mails.length === 0 && sql(`select result from public.mail_outbox order by finished_at desc limit 1`) === 'failed');
  addOrder(4, 'a');
  sql(`update public.mail_outbox set created_at = now() - interval '2 days' where finished_at is null`);
  check('하루 넘은 메일은 버림 (켤 때 쏟아지지 않음)', (await minute()).length === 0 && waiting('order_owner') === 0);
  sql(`alter table public.mail_outbox rename to mail_outbox_broken`);
  write(GUEST_A, 2, 'a', 'customer', '목록이 고장');
  addOrder(5, 'a');
  check('메일 목록이 고장 나도 글과 주문은 저장됨', sql(`select count(*) from public.orders where id = '${orderId(5)}'`) === '1' && needs(2));

  /* ---- 카톡 문의 시간 ---- */
  await build({ entryPoints: [join(root, 'src/lib/kakao.ts')], bundle: true, format: 'esm', outfile: join(folder, 'kakao.mjs'), logLevel: 'error' });
  const { isKakaoOpen } = await import(pathToFileURL(join(folder, 'kakao.mjs')));
  const hours = [{ days: [1, 2, 3, 4, 5], open: '10:00', close: '18:00' }];
  const at = (time, closed = []) => isKakaoOpen(new Date(`${time}+09:00`), hours, closed);
  check('카톡: 시작 1분 전 닫힘 · 시작 열림', !at('2027-01-04T09:59:59') && at('2027-01-04T10:00:00'));
  check('카톡: 끝 1분 전 열림 · 끝 닫힘', at('2027-01-04T17:59:59') && !at('2027-01-04T18:00:00'));
  check('카톡: 주말·쉬는 날 닫힘', !at('2027-01-03T12:00:00') && !at('2027-01-04T12:00:00', ['2027-01-04']));
  check('카톡: 시간을 정하기 전에는 늘 닫힘', !isKakaoOpen());
} finally {
  psql('postgres', `drop database if exists ${DB} with (force);`);
  rmSync(folder, { recursive: true, force: true });
}
console.log(failed ? `실패 ${failed}개` : '모두 통과');
process.exitCode = failed ? 1 : 0;
