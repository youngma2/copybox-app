/**
 * 토스 결제 승인·취소 시험 — 진짜 Worker 코드 + 로컬 PostgreSQL + 가짜 토스 (토스에는 아무것도 보내지 않습니다).
 *   COPYBOX_TEST_PG=postgresql://postgres:비밀번호@127.0.0.1:5432/postgres node scripts/verify-toss-approve.mjs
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
const DB = 'copybox_pay_test';

function psql(name, sql) {
  const url = Object.assign(new URL(admin), { pathname: `/${name}` }).href;
  const run = spawnSync('psql', [url, '-XqAt', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' });
  if (run.status !== 0) throw new Error(run.stderr.trim());
  return run.stdout.trim();
}
const sql = (text) => psql(DB, text);
const quote = (value) => (value === null ? 'null' : `'${String(value).replaceAll("'", "''")}'`);
const as = (user, text) => sql(`set role authenticated; set request.jwt.claim.sub = '${user}'; ${text}`);
const refusal = (action) => {
  try {
    action();
    return '';
  } catch (error) {
    return error.message;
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
const orderId = (n) => `00000000-0000-0000-0000-0000000001${String(n).padStart(2, '0')}`;
const tossId = (n, attempt = 'try1') => `CB-TEST-${n}-${attempt}`;
const folder = mkdtempSync(join(tmpdir(), 'copybox-pay-'));
const SECRET = 'fake_secret_for_test';

/* ---- 가짜 토스 ---- */
const payments = new Map(); // paymentKey → { status, orderId, totalAmount }
let calls = [];
let mode = {}; // confirm·cancel·get: 'down'(답 없음, 처리 안 됨) | 'lost'(처리됐는데 답만 없음) | 'reject'
const window_ = (key, n, amount = 5300, attempt = 'try1') => payments.set(key, { status: 'IN_PROGRESS', orderId: tossId(n, attempt), totalAmount: amount });
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status });
function fakeToss(url, init) {
  const parts = url.pathname.replace('/v1/payments/', '').split('/');
  const action = parts[0] === 'confirm' ? 'confirm' : parts[1] === 'cancel' ? 'cancel' : 'get';
  const body = init.body ? JSON.parse(init.body) : {};
  calls.push({ action, body, idem: init.headers['Idempotency-Key'], auth: init.headers.Authorization });
  if (mode[action] === 'down') throw new TypeError('network');
  const payment = payments.get(action === 'confirm' ? body.paymentKey : decodeURIComponent(parts[0]));
  if (!payment) return reply({ code: 'NOT_FOUND_PAYMENT', message: '존재하지 않는 결제 입니다.' }, 404);
  const full = () => ({ ...payment, method: '카드', approvedAt: '2026-12-26T10:00:00+09:00', receipt: { url: 'https://receipt.test/1' }, card: { number: '1234****' } });
  if (action === 'get') return reply(full());
  if (action === 'confirm') {
    if (mode.confirm === 'reject') {
      payment.status = 'ABORTED';
      return reply({ code: 'REJECT_CARD_PAYMENT', message: '한도초과 혹은 잔액부족으로 결제에 실패했습니다.' }, 403);
    }
    if (payment.status !== 'IN_PROGRESS') return reply({ code: 'ALREADY_PROCESSED_PAYMENT', message: '이미 처리된 결제 입니다.' }, 400);
    payment.status = 'DONE';
  } else {
    if (payment.status !== 'DONE') return reply({ code: 'ALREADY_CANCELED_PAYMENT', message: '이미 취소된 결제 입니다.' }, 400);
    payment.status = 'CANCELED';
  }
  if (mode[action] === 'lost') throw new TypeError('timeout');
  return reply(full());
}

try {
  psql('postgres', `drop database if exists ${DB} with (force);`);
  psql('postgres', `create database ${DB};`);
  sql(readFileSync(join(root, 'tools/db-backup/test_backup.py'), 'utf8').match(/SUPABASE = """([\s\S]*?)"""/)[1]);
  const number = (name) => Number(name.replace(/\D/g, '') || 0);
  const files = readdirSync(join(root, 'supabase')).filter((name) => /^schema.*\.sql$/.test(name)).sort((x, y) => number(x) - number(y));
  for (const file of [...files, 'schema_batch45.sql']) sql(readFileSync(join(root, 'supabase', file), 'utf8')); // 45차는 두 번 실행해도 되는지까지
  sql(`insert into auth.users (id, email) values ('${STAFF}', 'staff@example.com'), ('${GUEST_A}', null), ('${GUEST_B}', null);
       insert into public.staff_members (user_id) values ('${STAFF}');
       insert into public.customers (id, auth_user_id, name, phone, email, provider) values
         ('${CUSTOMER.a}', '${GUEST_A}', '김손님', '01011112222', 'a@example.com', 'guest'),
         ('${CUSTOMER.b}', '${GUEST_B}', '이손님', '01033334444', null, 'guest');
       update public.first_order_promo set enabled = true;`);
  // 새 주문 금액 검사는 이 시험의 대상이 아니라, 검사 트리거만 끄고 넣습니다.
  const validators = sql(`select tgname from pg_trigger where tgrelid = 'public.orders'::regclass and not tgisinternal
    and tgname not in ('orders_mail_enqueue', 'orders_log_status', 'orders_touch_updated_at', 'orders_zz_start_unpaid')`).split('\n');
  const toggle = (word) => validators.map((name) => `alter table public.orders ${word} trigger ${name};`).join('');
  const addOrder = (n, who = 'a', extra = {}) => {
    const row = { payment_method: 'card', first_order_discount: false, address: `주소 ${n}`, product: 'print', ...extra };
    sql(`${toggle('disable')}
      insert into public.orders (id, order_number, customer_id, color_mode, sides, pages, copies, page_unit_price, print_cost, shipping_fee, packaging_fee, total_price, due_ship_date, payment_status, ${Object.keys(row)})
      values ('${orderId(n)}', 'CB-TEST-${n}', '${CUSTOMER[who]}', 'mono', 'single', 10, 1, 50, 500, 4000, 800, 5300, '2027-01-05', 'confirmed', ${Object.values(row).map(quote)});
      ${toggle('enable')}`);
  };
  const order = (n) => sql(`select status || ' ' || payment_status from public.orders where id = '${orderId(n)}'`);
  const pay = (key) => sql(`select status from public.order_payments where payment_key = '${key}'`);
  const rowsOf = (n) => Number(sql(`select count(*) from public.order_payments where order_id = '${orderId(n)}'`));
  const skipWait = () => sql('update public.order_payments set next_try_at = now()');

  let mails = [];
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    if (url.hostname === 'api.tosspayments.com') return fakeToss(url, init);
    if (url.hostname === 'api.resend.com') {
      mails.push(JSON.parse(init.body));
      return reply({});
    }
    const name = url.pathname.replace('/rest/v1/rpc/', '');
    const token = init.headers.Authorization?.replace('Bearer ', '');
    const role = token === 'service' ? 'set role service_role;' : token === 'none' ? 'set role anon;' : `set role authenticated; set request.jwt.claim.sub = '${token}';`;
    const args = Object.entries(JSON.parse(init.body)).map(([key, value]) => `${key} => ${quote(value)}`);
    try {
      const kind = sql(`select (case when proretset then 'set' when prorettype = 'void'::regtype then 'void' else 'one' end) from pg_proc where proname = '${name}'`);
      if (kind === 'void') {
        sql(`${role} select public.${name}(${args});`);
        return new Response(null, { status: 204 });
      }
      return new Response(sql(`${role} select ${kind === 'set' ? `coalesce(json_agg(r), '[]') from public.${name}(${args}) r` : `to_json(public.${name}(${args}))`};`));
    } catch (error) {
      return reply({ code: 'P0001', details: null, hint: null, message: /ERROR:\s+(.*)/.exec(error.message)?.[1] }, 400);
    }
  };
  await build({ entryPoints: [join(root, 'worker/src/index.ts')], bundle: true, format: 'esm', outfile: join(folder, 'worker.mjs'), logLevel: 'error' });
  const worker = (await import(pathToFileURL(join(folder, 'worker.mjs')))).default;
  const env = {
    SUPABASE_URL: 'http://db.test', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service', ALLOWED_ORIGINS: 'https://site.test',
    TOSS_SECRET_KEY: SECRET, RESEND_API_KEY: 'test', MAIL_FROM: 'shop@example.com', OWNER_EMAIL: 'owner@example.com', SITE_URL: 'https://site.test/',
  };
  async function post(path, body, token, extra = {}) {
    calls = [];
    const response = await worker.fetch(
      new Request(`https://worker.test${path}`, { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {}, body: JSON.stringify(body) }),
      { ...env, ...extra },
    );
    return { status: response.status, ...(await response.json()) };
  }
  const confirm = (key, n, amount = 5300, attempt = 'try1', extra) => post('/pay/confirm', { paymentKey: key, orderId: tossId(n, attempt), amount }, null, extra);
  const cancel = (n, token, reason) => post('/orders/cancel', { orderId: orderId(n), reason }, token);
  async function minute() {
    calls = [];
    mails = [];
    const jobs = [];
    await worker.scheduled({ cron: '* * * * *', scheduledTime: Date.now() }, env, { waitUntil: (job) => jobs.push(job) });
    await Promise.all(jobs);
  }

  /* ---- 승인 ---- */
  addOrder(1);
  check('새 주문은 미결제로 시작', order(1) === 'received unpaid', order(1));
  check('결제 전에는 접수 메일이 안 쌓임', sql('select count(*) from public.mail_outbox') === '0');
  window_('key1', 1);
  let answer = await confirm('key1', 1);
  check('승인되면 결제 완료', answer.result === 'done' && order(1) === 'received confirmed' && pay('key1') === 'done', answer);
  check('토스에 보낸 값', calls[0].auth === `Basic ${btoa(`${SECRET}:`)}` && calls[0].body.amount === 5300 && calls[0].body.orderId === tossId(1) && calls[0].idem, calls);
  check('결제된 뒤 접수 메일이 쌓임', Number(sql('select count(*) from public.mail_outbox')) > 0);
  check('카드 번호는 저장하지 않음', !sql('select row_to_json(p) from public.order_payments p').includes('1234'));
  answer = await confirm('key1', 1);
  check('새로고침해도 다시 승인하지 않음', answer.result === 'done' && calls.length === 0 && rowsOf(1) === 1, calls);
  window_('key1b', 1, 5300, 'try2');
  answer = await confirm('key1b', 1, 5300, 'try2');
  check('이미 결제한 주문은 두 번 결제하지 않음', answer.result === 'failed' && calls.length === 0 && payments.get('key1b').status === 'IN_PROGRESS', answer);

  addOrder(2);
  window_('key2', 2, 100);
  answer = await confirm('key2', 2, 100);
  check('금액을 바꾼 결제는 승인하지 않음', answer.result === 'failed' && calls.length === 0 && order(2) === 'received unpaid', answer);
  payments.get('key2').totalAmount = 100;
  answer = await confirm('key2', 2);
  check('승인된 금액이 다르면 바로 환불 대기', answer.result === 'refunding' && order(2) === 'received unpaid', answer);
  skipWait();
  await minute();
  check('1분 예약이 환불함', pay('key2') === 'canceled' && payments.get('key2').status === 'CANCELED', pay('key2'));

  addOrder(3);
  window_('key3', 3);
  mode = { confirm: 'reject' };
  answer = await confirm('key3', 3);
  mode = {};
  check('카드 거절은 이유를 알려 주고 미결제 그대로', answer.result === 'failed' && answer.message.includes('잔액부족') && order(3) === 'received unpaid' && pay('key3') === 'failed', answer);
  window_('key3b', 3, 5300, 'try2');
  check('거절 뒤 다시 결제할 수 있음', (await confirm('key3b', 3, 5300, 'try2')).result === 'done');

  addOrder(4);
  window_('key4', 4);
  mode = { confirm: 'lost', get: 'down' };
  answer = await confirm('key4', 4);
  check('답을 못 받으면 실패라고 하지 않음', answer.result === 'pending' && pay('key4') === 'confirming', answer);
  window_('key4b', 4, 5300, 'try2');
  mode = {};
  answer = await confirm('key4b', 4, 5300, 'try2');
  check('확인 중에는 또 결제하지 못함', answer.result === 'failed' && calls.length === 0, answer);
  skipWait();
  await minute();
  check('1분 예약이 결제된 것을 찾아 맞춤', order(4) === 'received confirmed' && pay('key4') === 'done', pay('key4'));

  addOrder(5);
  window_('key5', 5);
  mode = { confirm: 'down', get: 'down' };
  await confirm('key5', 5);
  mode = {};
  payments.get('key5').status = 'EXPIRED';
  skipWait();
  await minute();
  check('시간이 지난 결제는 실패로 정리', pay('key5') === 'failed' && order(5) === 'received unpaid', pay('key5'));

  check('시크릿 키가 없으면 받지 않음', (await confirm('key5', 5, 5300, 'try1', { TOSS_SECRET_KEY: undefined })).status === 503);
  check('이상한 값은 받지 않음', (await post('/pay/confirm', { paymentKey: '../x', orderId: 'a', amount: '1' })).status === 400);

  /* ---- 취소 ---- */
  answer = await cancel(1, GUEST_B);
  check('남의 주문은 취소하지 못함', answer.status === 400 && answer.error === '본인 주문만 취소할 수 있어요.' && order(1) === 'received confirmed', answer);
  check('로그인 없이 취소하지 못함', (await cancel(1, 'none')).status >= 400 && order(1) === 'received confirmed');
  answer = await cancel(1, GUEST_A, 'fault');
  check('접수 전 손님 취소 → 바로 전액 환불', answer.refund === 'done' && order(1) === 'canceled confirmed' && pay('key1') === 'canceled' && payments.get('key1').status === 'CANCELED', answer);
  check('손님이 이유를 바꿔 보내도 단순 변심', sql(`select cancel_reason from public.orders where id = '${orderId(1)}'`) === 'change_mind');
  answer = await cancel(1, GUEST_A);
  check('두 번 눌러도 환불은 한 번', calls.length === 0 && answer.status === 200, answer);
  check('취소한 주문은 되살리지 못함', refusal(() => as(STAFF, `update public.orders set status = 'received' where id = '${orderId(1)}'`)) !== '' && order(1).startsWith('canceled'));
  check('취소한 주문은 접수하지 못함', refusal(() => as(STAFF, `update public.orders set status = 'printing' where id = '${orderId(1)}'`)) !== '');

  mode = { cancel: 'lost', get: 'down' };
  answer = await cancel(3, GUEST_A);
  check('환불 답을 못 받아도 주문은 취소됨', answer.refund === 'pending' && order(3) === 'canceled confirmed' && pay('key3b') === 'canceling', answer);
  mode = {};
  skipWait();
  await minute();
  check('1분 예약이 이미 된 환불을 확인', pay('key3b') === 'canceled');

  mode = { cancel: 'down', get: 'down' };
  await cancel(4, GUEST_A);
  let alerts = 0;
  for (let i = 0; i < 8; i += 1) {
    skipWait();
    await minute();
    alerts += mails.filter((mail) => mail.subject.includes('환불')).length;
  }
  check('환불이 계속 안 되면 사장님께 메일 한 통', alerts === 1, alerts);
  check('실패할수록 뜸하게', sql(`select next_try_at > now() + interval '30 minutes' from public.order_payments where payment_key = 'key4'`) === 't');
  mode = {};
  skipWait();
  await minute();
  check('토스가 돌아오면 환불', pay('key4') === 'canceled');

  answer = await cancel(5, GUEST_A);
  check('결제 전 주문은 취소만', answer.refund === 'none' && calls.length === 0 && order(5) === 'canceled unpaid', answer);

  addOrder(6);
  window_('key6', 6);
  mode = { confirm: 'lost', get: 'down' };
  await confirm('key6', 6);
  mode = {};
  answer = await cancel(6, GUEST_A);
  check('승인 확인 중에 취소하면 환불 대기', answer.refund === 'pending', answer);
  for (let i = 0; i < 2; i += 1) {
    skipWait();
    await minute();
  }
  check('늦게 찾은 결제는 환불하고 주문은 취소 그대로', pay('key6') === 'canceled' && order(6) === 'canceled unpaid', [pay('key6'), order(6)]);

  addOrder(7);
  window_('key7', 7);
  await confirm('key7', 7);
  as(STAFF, `update public.orders set status = 'printing' where id = '${orderId(7)}'`);
  answer = await cancel(7, GUEST_A);
  check('접수 뒤에는 손님이 취소하지 못함', answer.status === 400 && /[가-힣]/.test(answer.error) && !answer.error.includes('DB 요청') && order(7).startsWith('printing') && payments.get('key7').status === 'DONE', answer);
  answer = await cancel(7, STAFF, 'fault');
  check('접수 뒤 우리 잘못이면 사장님이 환불', answer.refund === 'done' && order(7).startsWith('canceled') && pay('key7') === 'canceled', answer);

  addOrder(10);
  check('결제 안 한 주문은 접수하지 못함', refusal(() => as(STAFF, `update public.orders set status = 'printing' where id = '${orderId(10)}'`)).includes('결제하지 않은'));
  window_('key10', 10);
  await confirm('key10', 10);
  as(STAFF, `update public.orders set status = 'printing' where id = '${orderId(10)}'`);
  answer = await cancel(10, STAFF, 'requested');
  check('요청이 없는데 받아 주기는 안 됨', answer.status === 400 && order(10).startsWith('printing') && calls.length === 0, answer);
  as(GUEST_A, `select public.copybox_request_cancel('${orderId(10)}', '잘못 주문했어요');`);
  answer = await cancel(10, GUEST_A, 'requested');
  check('손님이 스스로 받아 주기를 할 수 없음', answer.status === 400 && order(10).startsWith('printing'), answer);
  answer = await cancel(10, STAFF, 'requested');
  check('사장님이 취소 요청을 받아 주면 전액 환불', answer.refund === 'done' && order(10).startsWith('canceled') && payments.get('key10').status === 'CANCELED', answer);

  addOrder(11);
  window_('key11', 11);
  await confirm('key11', 11);
  sql(`insert into public.order_guest_access (order_id, auth_user_id, expires_at) values ('${orderId(11)}', '${GUEST_B}', now() + interval '1 hour')`);
  answer = await cancel(11, GUEST_B);
  check('비회원 조회로 연 주문도 취소·환불됨', answer.refund === 'done' && order(11).startsWith('canceled'), answer);

  /* ---- 첫 주문 할인 ---- */
  const open = (user) => as(user, 'select public.copybox_first_order_open();') === 't';
  addOrder(8, 'b', { first_order_discount: true });
  check('결제 안 한 주문은 첫 주문 자리를 안 씀', open(GUEST_B));
  addOrder(9, 'b', { first_order_discount: true });
  window_('key8', 8);
  window_('key9', 9);
  check('할인 주문 하나는 결제됨', (await confirm('key8', 8)).result === 'done' && !open(GUEST_B));
  answer = await confirm('key9', 9);
  check('할인 주문을 여러 개 만들어 두어도 하나만 결제됨', answer.result === 'failed' && calls.length === 0, answer);

  /* ---- 권한·사본 ---- */
  check('손님은 결제 기록을 못 봄', as(GUEST_B, 'select count(*) from public.order_payments;') === '0');
  check('사장님은 봄', Number(as(STAFF, 'select count(*) from public.order_payments;')) > 5);
  check('손님은 결제 함수를 못 부름', refusal(() => as(GUEST_B, `select public.copybox_payment_begin('CB-TEST-9-x', 'k', 5300);`)).includes('permission denied'));
  check('사장님도 결제 기록을 직접 못 고침', refusal(() => as(STAFF, `update public.order_payments set status = 'done';`)).includes('permission denied'));
  check('주문 사본에 결제 기록이 들어감', sql(`select public.copybox_mirror_payload('${orderId(8)}') -> 'payments' -> 0 ->> 'payment_key'`) === 'key8');
} finally {
  psql('postgres', `drop database if exists ${DB} with (force);`);
  rmSync(folder, { recursive: true, force: true });
}
if (failed) throw new Error(`실패 ${failed}건`);
console.log('모두 통과');
