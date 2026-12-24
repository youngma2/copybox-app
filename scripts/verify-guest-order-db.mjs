/**
 * 비회원 주문 조회 DB 시험 — 로컬 PostgreSQL + 진짜 메일 Worker 코드(메일은 가짜로 받아 모읍니다).
 *   COPYBOX_TEST_PG=postgresql://postgres:비밀번호@127.0.0.1:5432/postgres node scripts/verify-guest-order-db.mjs
 * 시험용 DB 하나를 만들고 지웁니다. 실제 DB 주소를 넣지 마세요. (먼저 worker 에서 npm install)
 */
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(import.meta.dirname, '..');
const { build } = createRequire(join(root, 'worker/package.json'))('esbuild');
const admin = new URL(process.env.COPYBOX_TEST_PG ?? 'http://none');
if (!['127.0.0.1', 'localhost'].includes(admin.hostname)) throw new Error('COPYBOX_TEST_PG 에 로컬 PostgreSQL 주소를 넣어 주세요.');
const DB = 'copybox_guest_test';
const address = (name) => Object.assign(new URL(admin), { pathname: `/${name}` }).href;

function psql(name, text) {
  const run = spawnSync('psql', [address(name), '-XqAt', '-v', 'ON_ERROR_STOP=1'], { input: text, encoding: 'utf8' });
  if (run.status !== 0) throw new Error(run.stderr.trim());
  return run.stdout.trim();
}
const sql = (text) => psql(DB, text);
const quote = (value) => `'${String(value).replaceAll("'", "''")}'`;
const asText = (user, text) => `set role authenticated; set request.jwt.claim.sub = '${user}'; ${text}`;
const as = (user, text) => sql(asText(user, text));
const anon = (text) => sql(`set role anon; ${text}`);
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

const user = (n) => `00000000-0000-0000-0000-0000000001${String(n).padStart(2, '0')}`;
const customer = (n) => `00000000-0000-0000-0000-0000000002${String(n).padStart(2, '0')}`;
const orderId = (n) => `00000000-0000-0000-0000-0000000003${String(n).padStart(2, '0')}`;
const [STAFF, OWNER, OTHER] = [user(1), user(2), user(3)];
const folder = mkdtempSync(join(tmpdir(), 'copybox-guest-'));

try {
  psql('postgres', `drop database if exists ${DB} with (force);`);
  psql('postgres', `create database ${DB};`);
  sql(readFileSync(join(root, 'tools/db-backup/test_backup.py'), 'utf8').match(/SUPABASE = """([\s\S]*?)"""/)[1]);
  const number = (name) => Number(name.replace(/\D/g, '') || 0);
  const files = readdirSync(join(root, 'supabase')).filter((name) => /^schema.*\.sql$/.test(name)).sort((x, y) => number(x) - number(y));
  for (const file of [...files, 'schema_batch30.sql']) sql(readFileSync(join(root, 'supabase', file), 'utf8')); // 두 번 실행해도 되는지까지

  sql(`insert into auth.users (id) select ('00000000-0000-0000-0000-0000000001' || lpad(n::text, 2, '0'))::uuid from generate_series(1, 60) n;
       insert into public.staff_members (user_id) values ('${STAFF}');
       insert into public.customers (id, auth_user_id, name, phone, email, provider) values
         ('${customer(1)}', '${OWNER}', '김손님', '01011112222', 'Kim@Example.com', 'guest'),
         ('${customer(2)}', '${OTHER}', '이손님', '01033334444', 'lee@example.com', 'guest');`);
  const quietly = (text) => sql(`set session_replication_role = replica; ${text}`); // 접수 금액 검사 등은 이 시험의 대상이 아닙니다.
  const addOrder = (n, who, extra = {}) => {
    const row = { status: 'received', product: 'print', payment_status: 'confirmed', pickup: 'store', proof_status: 'confirmed', ...extra };
    quietly(`insert into public.orders (id, order_number, customer_id, color_mode, sides, pages, copies, page_unit_price, print_cost, total_price, address, ${Object.keys(row).join(', ')})
      values ('${orderId(n)}', 'CB-261225-00000${n}', '${customer(who)}', 'mono', 'single', 10, 1, 50, 500, 500, '비밀 주소', ${Object.values(row).map(quote).join(', ')});
      insert into public.order_files (order_id, customer_id, file_name) values ('${orderId(n)}', '${customer(who)}', '원본.pdf');
      insert into public.order_messages (order_id, customer_id, author, body) values ('${orderId(n)}', '${customer(who)}', 'customer', '문의 ${n}');`);
  };
  addOrder(1, 1, { status: 'done' });
  addOrder(2, 1);
  addOrder(3, 2);
  quietly(`insert into public.pickup_photos (order_id, customer_id, photo_url) values ('${orderId(1)}', '${customer(1)}', 'x');`);

  const lookupSql = (n, phone) => `select public.copybox_lookup_order('CB-261225-00000${n}', '${phone}');`;
  const lookup = (who, n, phone) => JSON.parse(as(who, lookupSql(n, phone)));
  const count = (who, table) => Number(as(who, `select count(*) from public.${table};`));
  const clearFails = () => sql('delete from public.order_lookup_fails;');

  /* ---- 주문번호 + 연락처 ---- */
  const G = user(10);
  check('조회 전에는 아무 주문도 안 보임', count(G, 'orders') === 0);
  check('연락처가 틀리면 안 열림', lookup(G, 1, '01033334444').error === 'mismatch' && count(G, 'orders') === 0);
  check('없는 주문번호도 같은 대답', lookup(G, 9, '01011112222').error === 'mismatch');
  check('빈 연락처로 안 열림', lookup(G, 1, '').error === 'mismatch');
  check('둘 다 맞으면 열림', lookup(G, 1, '010-1111-2222').order_id === orderId(1));
  check('그 주문 하나만 보임 (같은 손님의 다른 주문은 안 보임)', as(G, 'select string_agg(order_number, \',\') from public.orders;') === 'CB-261225-000001');
  check('사진·문의도 그 주문 것만', count(G, 'pickup_photos') === 1 && as(G, "select string_agg(body, ',') from public.order_messages;") === '문의 1');
  check('올린 파일·손님 정보·상태 기록은 안 보임', count(G, 'order_files') === 0 && count(G, 'customers') === 0 && count(G, 'order_status_history') === 0);
  check('주문한 손님 본인은 그대로 둘 다 보임', count(OWNER, 'orders') === 2 && count(OWNER, 'order_files') === 2);
  check('다른 손님은 자기 것만', count(OTHER, 'orders') === 1);
  check('조회한 사람은 주문을 못 고침', as(G, `update public.orders set total_price = 1 where id = '${orderId(1)}' returning 1;`) === '');

  /* ---- 할 수 있는 일 ---- */
  const write = (who, n, c, author) => as(who, `insert into public.order_messages (order_id, customer_id, author, body) values ('${orderId(n)}', '${customer(c)}', '${author}', '글');`);
  check('그 주문에 문의 글을 씀', !refused(() => write(G, 1, 1, 'customer')));
  check('사장님인 척·다른 주문·다른 손님 이름으로는 못 씀', refused(() => write(G, 1, 1, 'admin')) && refused(() => write(G, 2, 1, 'customer')) && refused(() => write(G, 1, 2, 'customer')));
  const pickup = (who) => as(who, `select public.copybox_confirm_pickup('${orderId(1)}');`);
  check('조회 안 한 사람은 [받았어요] 못 누름', refused(() => pickup(OTHER)));
  check('조회한 사람은 [받았어요] 누름', !refused(() => pickup(G)) && sql(`select status from public.orders where id = '${orderId(1)}'`) === 'delivered');
  addOrder(4, 1, { product: 'card', proof_status: 'pending_review' });
  quietly(`insert into public.card_proof_logs (order_id, customer_id, kind, version, body, proof_url, actor) values ('${orderId(4)}', '${customer(1)}', 'proof', 1, '1차', 'x', 'admin');`);
  lookup(G, 4, '01011112222');
  check('사장님이 보내기 전 시안은 안 보임', count(G, 'card_proof_logs') === 0);
  const confirm = (who) => as(who, `select public.copybox_confirm_card_proof('${orderId(4)}');`);
  quietly(`insert into public.card_proof_logs (order_id, customer_id, kind, version, body, actor) values ('${orderId(4)}', '${customer(1)}', 'approve', 1, '보냄', 'admin'); update public.orders set proof_status = 'requested' where id = '${orderId(4)}';`);
  check('보낸 시안은 보임', count(G, 'card_proof_logs') === 2);
  check('조회 안 한 사람은 시안 확정·수정 요청 못 함', refused(() => confirm(OTHER)) && refused(() => as(OTHER, `select public.copybox_request_card_revision('${orderId(4)}', 'x');`)));
  check('조회한 사람은 수정 요청·확정', !refused(() => as(G, `select public.copybox_request_card_revision('${orderId(4)}', '크게');`)) && !refused(() => confirm(G)) && sql(`select proof_status from public.orders where id = '${orderId(4)}'`) === 'confirmed');

  /* ---- 닫기·기한 ---- */
  sql(`update public.order_guest_access set expires_at = now() where order_id = '${orderId(4)}'`);
  check('하루가 지나면 안 보이고 아무것도 못 함', count(G, 'orders') === 1 && refused(() => write(G, 4, 1, 'customer')) && refused(() => as(G, `select public.copybox_request_ai_round('${orderId(4)}', 'auto', '');`)));
  as(G, 'select public.copybox_close_guest_orders();');
  check('[조회 닫기] 뒤에는 안 보임', count(G, 'orders') === 0 && count(G, 'order_messages') === 0);
  check('스스로 권한을 넣거나 남의 권한·열쇠·틀린 기록을 못 봄',
    refused(() => as(G, `insert into public.order_guest_access values ('${orderId(2)}', '${G}', now() + interval '1 day');`)) &&
    refused(() => as(G, `select public.copybox_grant_order('${orderId(2)}');`)) &&
    refused(() => as(G, 'select * from public.order_links;')) && refused(() => as(G, 'select * from public.order_lookup_fails;')) &&
    refused(() => as(G, `select public.copybox_order_key('${orderId(2)}');`)) && refused(() => as(G, `select public.copybox_staff_order_key('${orderId(2)}');`)));
  check('로그인 세션이 없으면 조회 함수를 못 부름', refused(() => anon(lookupSql(1, '01011112222'))) && refused(() => anon("select public.copybox_open_order_link('x');")));

  /* ---- 잠금 ---- */
  clearFails();
  for (let i = 0; i < 5; i += 1) lookup(user(20 + i), 1, `0109999000${i}`);
  check('주문번호 하나에 5번 틀리면 기기를 바꿔도, 맞게 적어도 잠김', lookup(user(30), 1, '01011112222').error === 'locked');
  check('다른 주문은 안 잠김', lookup(user(30), 3, '01033334444').order_id === orderId(3));
  check('없는 주문번호도 똑같이 잠김', (() => { clearFails(); for (let i = 0; i < 5; i += 1) lookup(user(20 + i), 9, `0109999000${i}`); return lookup(user(30), 9, '01011112222').error === 'locked'; })());
  clearFails();
  for (let i = 0; i < 5; i += 1) lookup(user(20 + i), 5 + (i % 5), '01033334444'); // 연락처를 알고 번호를 넣어 보는 경우
  check('연락처 하나로 5번 틀려도 잠김', lookup(user(31), 3, '010-3333-4444').error === 'locked');
  check('연락처는 그대로 남기지 않음', !sql("select string_agg(f::text, ' ') from public.order_lookup_fails f").includes('01033334444'));
  sql("update public.order_lookup_fails set created_at = now() - interval '16 minutes'");
  check('15분이 지나면 풀림', lookup(user(31), 3, '01033334444').order_id === orderId(3));
  clearFails();
  await Promise.all(Array.from({ length: 20 }, (_, i) => new Promise((done) => {
    const run = spawn('psql', [address(DB), '-XqAt']);
    run.on('close', done);
    run.stdin.end(asText(user(35 + i), lookupSql(1, `0108888${1000 + i}`)));
  })));
  check('동시에 20번 보내도 5번까지만 세어 봄', sql('select count(*) from public.order_lookup_fails') === '5');
  clearFails();

  /* ---- 링크 ---- */
  const key = as(STAFF, `select public.copybox_staff_order_key('${orderId(2)}');`);
  const open = (who, value) => JSON.parse(as(who, `select public.copybox_open_order_link(${quote(value)});`));
  check('열쇠는 글자·숫자 22자, 다시 받아도 같음', /^[A-Za-z0-9]{22}$/.test(key) && as(STAFF, `select public.copybox_staff_order_key('${orderId(2)}');`) === key, key);
  check('틀린 열쇠·빈 열쇠로 안 열림', open(user(11), `${key}x`).error === 'mismatch' && open(user(11), '').error === 'mismatch' && open(user(11), key.toLowerCase()).error === 'mismatch');
  check('링크로 그 주문만 열림', open(user(11), key).order_id === orderId(2) && as(user(11), 'select string_agg(order_number, \',\') from public.orders;') === 'CB-261225-000002');

  /* ---- 메일로 번호 다시 받기 ---- */
  const mails = [];
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    if (url.hostname === 'api.resend.com') {
      mails.push(JSON.parse(init.body));
      return new Response('{}');
    }
    const name = url.pathname.replace('/rest/v1/rpc/', '');
    const args = Object.entries(JSON.parse(init.body)).map(([k, value]) => `${k} => ${quote(value)}`);
    if (name === 'copybox_mail_done') {
      sql(`set role service_role; select public.${name}(${args});`);
      return new Response(null, { status: 204 });
    }
    return new Response(sql(`set role service_role; select coalesce(json_agg(r), '[]') from public.${name}(${args}) r;`));
  };
  await build({ entryPoints: [join(root, 'worker/src/index.ts')], bundle: true, format: 'esm', outfile: join(folder, 'worker.mjs'), logLevel: 'error' });
  const worker = (await import(pathToFileURL(join(folder, 'worker.mjs')))).default;
  async function minute(extra = {}) {
    mails.length = 0;
    const jobs = [];
    const env = { SUPABASE_URL: 'http://db.test', SUPABASE_ANON_KEY: 'a', SUPABASE_SERVICE_ROLE_KEY: 's', RESEND_API_KEY: 't', MAIL_FROM: 'shop@example.com', SITE_URL: 'https://site.test/', AUTO_MAIL: 'on', ...extra };
    await worker.scheduled({ cron: '* * * * *', scheduledTime: Date.now() }, env, { waitUntil: (job) => jobs.push(job) });
    await Promise.all(jobs);
    return mails;
  }
  sql("update public.mail_outbox set finished_at = now(), result = 'sent' where finished_at is null");
  const resend = (email) => anon(`select public.copybox_request_order_numbers(${quote(email)});`);
  const queued = () => Number(sql("select count(*) from public.mail_outbox where kind = 'find_orders'"));
  check('주문이 있든 없든 화면 대답이 같음', resend('nobody@example.com') === resend(' KIM@example.com ') && queued() === 1);
  await minute({ AUTO_MAIL: 'off' });
  check('메일을 꺼 두면 안 나감', mails.length === 0);
  await minute();
  const mail = mails[0];
  check('그 메일로만 한 통, 그 손님 주문만', mails.length === 1 && mail.to[0] === 'Kim@Example.com' && ['1', '2', '4'].every((n) => mail.html.includes(`CB-261225-00000${n}`)) && !mail.html.includes('CB-261225-000003'), mails);
  check('번호마다 바로 열리는 링크', mail.html.includes(`https://site.test/#/o?k=${key}"`));
  check('주소·연락처는 안 들어감', !/비밀|01011112222/.test(mail.html));
  resend('kim@example.com');
  check('10분 안에 또 눌러도 한 통', queued() === 1);
  for (let i = 0; i < 4; i += 1) {
    sql("update public.mail_outbox set created_at = created_at - interval '11 minutes' where kind = 'find_orders'");
    resend('kim@example.com');
    await minute();
  }
  check('하루 세 통까지', queued() === 3, queued());

  /* ---- 정보를 지운 뒤 ---- */
  open(user(12), key);
  lookup(user(13), 3, '01033334444');
  as(OTHER, `select public.copybox_delete_my_data('${customer(2)}');`);
  check('탈퇴하면 열어 둔 조회가 바로 닫힘', count(user(13), 'orders') === 0);
  sql(`update public.orders set info_purged_at = now() where id = '${orderId(2)}'`);
  check('보관 기간이 끝나면 링크도 조회도 안 열림', count(user(12), 'orders') === 0 && open(user(12), key).error === 'mismatch' && lookup(user(12), 2, '01011112222').error === 'mismatch');
} finally {
  psql('postgres', `drop database if exists ${DB} with (force);`);
  rmSync(folder, { recursive: true, force: true });
}
console.log(failed ? `실패 ${failed}개` : '모두 통과');
process.exitCode = failed ? 1 : 0;
