/**
 * 봉투·전단지 주문 DB 시험 — 진짜 앱 저장 코드(supabase.ts)·견적 계산기 + 로컬 PostgreSQL.
 *   COPYBOX_TEST_PG=postgresql://postgres:비밀번호@127.0.0.1:5432/postgres node scripts/verify-goods-db.mjs
 * 시험용 DB 하나를 만들고 지웁니다. 실제 DB 주소를 넣지 마세요.
 */
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { allSpecs, loadGoods } from './goods-price-sql.mjs';

const root = resolve(import.meta.dirname, '..');
const admin = new URL(process.env.COPYBOX_TEST_PG ?? 'http://none');
if (!['127.0.0.1', 'localhost'].includes(admin.hostname)) throw new Error('COPYBOX_TEST_PG 에 로컬 PostgreSQL 주소를 넣어 주세요.');
const DB = 'copybox_goods_test';
const dbUrl = (name) => Object.assign(new URL(admin), { pathname: `/${name}` }).href;
const PSQL = ['-XqAt', '-v', 'ON_ERROR_STOP=1'];

function psql(name, text) {
  const run = spawnSync('psql', [dbUrl(name), ...PSQL], { input: text, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (run.status !== 0) throw new Error(run.stderr.trim());
  return run.stdout.trim();
}
const sql = (text) => psql(DB, text);
const quote = (value, key = '') =>
  // 쪽 번호 목록은 숫자 배열 칸 (PostgREST 가 JSON 배열을 바꿔 넣는 것과 같게)
  key.endsWith('_page_list') && Array.isArray(value) ? `'{${value.map((page) => page ?? 'null')}}'` : value === null || value === undefined ? 'null' : `'${String(typeof value === 'object' ? JSON.stringify(value) : value).replaceAll("'", "''")}'`;

let failed = 0;
function check(label, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${ok ? '' : ` ${JSON.stringify(detail)}`}`);
  if (!ok) failed += 1;
}
const attempt = async (job) => {
  try {
    return { value: await job() };
  } catch (error) {
    return { error: error.message };
  }
};

/* ---- DB 준비: 백업 시험과 같은 Supabase 흉내 ---- */
const mimic = readFileSync(join(root, 'tools/db-backup/test_backup.py'), 'utf8').match(/SUPABASE = """([\s\S]*?)"""/)[1];
psql('postgres', `drop database if exists ${DB} with (force);`);
psql('postgres', `create database ${DB};`);
sql(mimic);
const order = (name) => Number(name.replace(/\D/g, '') || 0);
for (const file of readdirSync(join(root, 'supabase')).filter((name) => /^schema.*\.sql$/.test(name)).sort((a, b) => order(a) - order(b))) {
  sql(readFileSync(join(root, 'supabase', file), 'utf8'));
}
const last = readFileSync(join(root, 'supabase/schema_batch41.sql'), 'utf8');

/* ---- 앱 저장 코드가 부르는 Supabase 흉내: 손님 권한(authenticated)·비로그인(anon)으로 실제로 바꿔 부릅니다 ---- */
let tamper = (row) => row;
const asRole = (token) =>
  token === 'anon-key' ? 'set role anon;' : `set role authenticated; set request.jwt.claim.sub = '${token}';`;
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(String(input));
  const token = init.headers.Authorization.replace('Bearer ', '');
  if (url.pathname === '/auth/v1/signup') {
    const id = randomUUID();
    sql(`insert into auth.users (id) values ('${id}');`);
    return Response.json({ access_token: id, refresh_token: 'r', expires_in: 3600, user: { id } });
  }
  if (url.pathname === '/auth/v1/logout') return new Response(null, { status: 204 });
  const path = url.pathname.replace('/rest/v1/', '');
  try {
    if (path.startsWith('rpc/')) return new Response(sql(`${asRole(token)} select to_json(public.${path.slice(4)}());`));
    if (init.method === 'POST') {
      const row = path === 'orders' ? tamper(JSON.parse(init.body)) : JSON.parse(init.body);
      return new Response(
        sql(`${asRole(token)} with r as (insert into public.${path} (${Object.keys(row)}) values (${Object.entries(row).map(([key, value]) => quote(value, key))}) returning *) select json_agg(r) from r;`),
      );
    }
    const [key, value] = [...url.searchParams].find(([name]) => name.endsWith('_id') || name === 'id') ?? [];
    return new Response(
      sql(`${asRole(token)} select coalesce(json_agg(r), '[]') from public.${path} r ${key ? `where ${key} = ${quote(value.replace('eq.', ''))}` : ''};`),
    );
  } catch (error) {
    return Response.json({ message: error.message }, { status: 400 });
  }
};

const folder = mkdtempSync(join(tmpdir(), 'copybox-goods-'));
await build({
  stdin: {
    contents: `export { supabaseStore as store } from './src/lib/storage/supabase';
      export { calculateGoodsQuote } from './src/products/goods/quote';
      export { calculatePrintQuote, DEFAULT_PRINT_OPTIONS } from './src/products/print/quote';
      export { calculateInkQuote, DEFAULT_INK_OPTIONS } from './src/products/ink/quote';
      export { calculateCardQuote, DEFAULT_CARD_OPTIONS } from './src/products/card/quote';`,
    resolveDir: root,
    loader: 'ts',
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: join(folder, 'app.mjs'),
  define: { 'import.meta.env': JSON.stringify({ VITE_SUPABASE_URL: 'http://db.test', VITE_SUPABASE_ANON_KEY: 'anon-key' }) },
  logLevel: 'error',
});
const app = await import(pathToFileURL(join(folder, 'app.mjs')));
const { store } = app;
const goods = await loadGoods();

let serial = 0;
let owner = '';
async function newOrder(record) {
  await store.signOut();
  const customer = await store.ensureCustomer({ name: '시험손님', phone: `010${10000000 + ++serial}`, provider: 'guest' });
  owner = sql(`select auth_user_id from public.customers where id = '${customer.id}'`);
  return store.createOrder({
    customerId: customer.id, quote: record, customerRequest: '', pickup: record.pickup, address: '시험시 시험로 1', files: [],
    paymentMethod: 'card', refundConsentAt: new Date().toISOString(), infoRetentionConsent: false,
  });
}
const text = (kind, patch = {}) => ({ ...goods.EMPTY_GOODS_TEXT[kind], company: '한결디자인', phone: '031-000-0000', ...patch });
const quoteOf = (spec, patch) => app.calculateGoodsQuote(spec.type === 'flyer' ? { reportAck: true, ...spec } : spec, text(spec.type, patch)).record;
const small = { type: 'envelope', size: 'small', paper: 'white120', ink: 'full', qty: 500 };
const flyer = { type: 'flyer', size: 'a5', paper: 'art90', sides: 'double', qty: 4000 };
const refused = async (label, message, job) => {
  const { error } = await attempt(job);
  check(label, Boolean(error?.includes(message)), error ?? '저장됨');
};
const as = (user, statement) => attempt(async () => sql(`set role authenticated; set request.jwt.claim.sub = '${user}'; ${statement}`));

try {
  sql(last);
  check('41차를 두 번 실행해도 됨', true);

  const wrong = [];
  const specs = allSpecs(goods);
  for (const { spec, price, shipping } of specs) {
    const { value, error } = await attempt(() => newOrder(quoteOf(spec)));
    if (value?.totalPrice !== price + shipping) wrong.push([spec, error]);
  }
  check(`고를 수 있는 ${specs.length}가지 모두 앱 금액 그대로 접수`, wrong.length === 0, wrong.slice(0, 3));

  const saved = await newOrder(quoteOf(flyer, { industry: '빵집', headline: '문 엽니다' }));
  check('고른 것과 적은 글자가 그대로 저장', saved.goods?.sides === 'double' && saved.goods.reportAck === true && saved.goodsText?.headline === '문 엽니다' && saved.goodsText.industry === '빵집', saved);

  /* 바꿔 보낸 주문 */
  const send = (spec, change) => async () => {
    tamper = change;
    try { return await newOrder(quoteOf(spec)); } finally { tamper = (row) => row; }
  };
  await refused('금액을 낮춰 보내면 거절', '단가와 다릅니다', send(small, (row) => ({ ...row, print_cost: 100, page_unit_price: 100, total_price: 3100 })));
  await refused('배송비를 빼면 거절', '단가와 다릅니다', send(small, (row) => ({ ...row, shipping_fee: 0, total_price: 39000 })));
  await refused('표에 없는 수량은 거절', '다시 골라 주세요', send(small, (row) => ({ ...row, goods_spec: { ...row.goods_spec, qty: 700 } })));
  await refused('비싼 종이로 바꾸고 금액은 그대로면 거절', '단가와 다릅니다', send(small, (row) => ({ ...row, goods_spec: { ...row.goods_spec, paper: 'kraft100' } })));
  await refused('갈색 봉투에 바탕 채우기는 거절', '다시 골라 주세요', send(small, (row) => ({ ...row, goods_spec: { ...row.goods_spec, paper: 'kraft100', ink: 'fill' } })));
  await refused('봉투를 전단지로 보내면 거절', '다시 확인해 주세요', send(small, (row) => ({ ...row, product: 'flyer' })));
  await refused('신고 확인 없는 전단지는 거절', '신고 확인', send(flyer, (row) => ({ ...row, goods_spec: { ...row.goods_spec, reportAck: false } })));
  await refused('방문 수령은 거절', '택배로만', send(small, (row) => ({ ...row, pickup: 'store' })));
  const extra = await send(small, (row) => ({ ...row, goods_spec: { ...row.goods_spec, memo: '몰래' }, status: 'printing', payment_status: 'paid', proof_status: 'confirmed' }))();
  check('다른 칸·상태는 손님이 못 정함', sql(`select goods_spec ? 'memo', status, payment_status, proof_status from public.orders where id = '${extra.id}'`) === 'f|received|unpaid|not_requested');
  check('금액표는 손님이 못 봄', Boolean((await as(owner, 'select * from public.goods_prices;')).error));

  /* 시안 → 수정 요청 → 확정 → 인쇄 */
  const order = await newOrder(quoteOf(small));
  const customer = owner;
  const staff = randomUUID();
  sql(`insert into auth.users (id) values ('${staff}'); insert into public.staff_members (user_id) values ('${staff}');`);
  sql(`update public.orders set payment_status = 'confirmed' where id = '${order.id}';`); // 결제한 주문만 인쇄로 넘어갑니다
  const print = () => attempt(async () => sql(`update public.orders set status = 'printing' where id = '${order.id}';`));
  check('시안 확정 전에는 인쇄로 못 넘김', Boolean((await print()).error?.includes('시안 확정')));
  const proof = (version) => sql(`insert into public.card_proof_logs (order_id, customer_id, kind, version, body, proof_url, actor) values ('${order.id}', '${order.customerId}', 'proof', ${version}, '시안', 'x', 'admin');`);
  proof(1);
  let step = await as(staff, `select public.copybox_approve_card_proof('${order.id}');`);
  check('사장님이 시안을 보냄', !step.error, step.error);
  step = await as(customer, `select public.copybox_request_card_revision('${order.id}', '로고를 크게');`);
  check('손님이 고칠 곳을 보냄', !step.error, step.error);
  proof(2);
  await as(staff, `select public.copybox_approve_card_proof('${order.id}');`);
  step = await as(customer, `select public.copybox_confirm_card_proof('${order.id}');`);
  check('손님이 확정하면 나흘 뒤까지 출고', !step.error && sql(`select proof_status, due_ship_date = (now() + interval '4 days')::date from public.orders where id = '${order.id}'`) === 'confirmed|t', step.error);
  check('확정 뒤에는 인쇄로 넘어감', !(await print()).error);

  /* 다른 상품은 그대로 */
  for (const [label, record] of [
    ['A4 흑백', app.calculatePrintQuote({ ...app.DEFAULT_PRINT_OPTIONS, pages: 100 }).record],
    ['안료 잉크', app.calculateInkQuote({ ...app.DEFAULT_INK_OPTIONS, pages: 10 }).record],
    ['명함', app.calculateCardQuote(app.DEFAULT_CARD_OPTIONS).record],
  ]) {
    const { value, error } = await attempt(() => newOrder(record));
    check(`${label} 주문은 전과 같이 접수`, value?.totalPrice === record.total && value.goods === null, error);
  }
} finally {
  psql('postgres', `drop database if exists ${DB} with (force);`);
  rmSync(folder, { recursive: true, force: true });
}
console.log(failed ? `${failed}개 실패` : '모두 통과');
process.exitCode = failed ? 1 : 0;
