/**
 * 첫 주문 할인 DB 시험 — 진짜 앱 저장 코드(supabase.ts)·견적 계산기 + 로컬 PostgreSQL.
 *   COPYBOX_TEST_PG=postgresql://postgres:비밀번호@127.0.0.1:5432/postgres node scripts/verify-first-order-db.mjs
 * 시험용 DB 하나를 만들고 지웁니다. 실제 DB 주소를 넣지 마세요.
 */
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const root = resolve(import.meta.dirname, '..');
const admin = new URL(process.env.COPYBOX_TEST_PG ?? 'http://none');
if (!['127.0.0.1', 'localhost'].includes(admin.hostname)) throw new Error('COPYBOX_TEST_PG 에 로컬 PostgreSQL 주소를 넣어 주세요.');
const DB = 'copybox_first_order_test';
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
const last = ['schema_batch19.sql', 'schema_batch20.sql', 'schema_batch24.sql', 'schema_batch32.sql', 'schema_batch33.sql', 'schema_batch35.sql'].map((name) => readFileSync(join(root, 'supabase', name), 'utf8')).join('\n');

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

const folder = mkdtempSync(join(tmpdir(), 'copybox-first-'));
await build({
  stdin: {
    contents: `export { supabaseStore as store } from './src/lib/storage/supabase';
      export { calculatePrintQuote, DEFAULT_PRINT_OPTIONS } from './src/products/print/quote';
      export { calculateInkQuote, DEFAULT_INK_OPTIONS } from './src/products/ink/quote';
      export { calculateCardQuote, DEFAULT_CARD_OPTIONS } from './src/products/card/quote';
      export { estimateParcel, isGsFarStore } from './src/config/delivery';
      export { FIRST_ORDER, FIRST_ORDER_REJECTED, addressKey } from './src/config/first-order';`,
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
const { store, FIRST_ORDER_REJECTED: REJECTED } = app;

const books = (patch = {}, open = true) =>
  app.calculatePrintQuote({ ...app.DEFAULT_PRINT_OPTIONS, pages: 100, copies: 2, sides: 'double', binding: 'coil', ...patch }, undefined, open).record;
let serial = 0;
/** 새 손님(새 기기)으로 주문 */
async function newOrder(record, { phone = `010${String(10000000 + ++serial)}`, address = `시험시 시험로 ${++serial}길 ${serial}동 101호`, same = false } = {}) {
  if (!same) await store.signOut();
  const customer = await store.ensureCustomer({ name: '시험손님', phone, provider: 'guest' });
  const saved = await store.createOrder({
    customerId: customer.id, quote: record, customerRequest: '', pickup: record.pickup, address, files: [],
    paymentMethod: 'card', refundConsentAt: new Date().toISOString(), infoRetentionConsent: true,
  });
  return { ...saved, phone };
}
const rejected = (result) => Boolean(result.error?.includes(REJECTED));
const cancel = (id) => sql(`update public.orders set status = 'canceled' where id = '${id}';`);
const reset = () => sql('truncate public.orders cascade;');

try {
  /* 1) 꺼진 상태 */
  sql(last);
  check('기본은 꺼짐, 두 번 실행해도 그대로', sql('select count(*), bool_or(enabled) from public.first_order_promo') === '1|f');
  check('꺼져 있으면 화면에 안 보임', (await store.isFirstOrderOpen()) === false);
  check('꺼져 있으면 할인 주문을 보내도 저장 안 됨', rejected(await attempt(() => newOrder(books()))));
  check('할인 없는 주문은 그대로 접수', !(await attempt(() => newOrder(books({}, false)))).error);
  check('알뜰 출고도 그대로 접수', (await attempt(() => newOrder(books({ speed: 'eco' }, false)))).value?.discount === 1300);
  reset();

  /* 2) 켜기 */
  sql('update public.first_order_promo set enabled = true;');
  sql(last);
  check('다시 실행해도 켜 둔 상태 유지', sql('select enabled from public.first_order_promo') === 't');
  check('앱·DB 숫자 같음', sql('select amount, min_amount, max_families from public.copybox_first_order_basis()') === Object.values(app.FIRST_ORDER).join('|'));
  await store.signOut();
  check('처음 온 손님(로그인 전)에게 보임', (await store.isFirstOrderOpen()) === true);
  const first = await newOrder(books(), { address: '시험시 시험로 1, 101동 202호' });
  check('주문 정보 보관 동의 저장', first.infoRetentionConsent === true);
  check('첫 주문 2,000원 할인 저장', first.firstOrderDiscount && first.discount === 2000, first);
  check('주문한 손님에게는 다시 안 보임', (await store.isFirstOrderOpen()) === false);

  /* 3) 앱 견적과 DB 금액이 같은지 */
  for (const [label, record] of [
    ['표지·분권 와이어링', books({ pages: 600, copies: 3, sides: 'single', binding: 'wire', cover: 'color', coverPages: 2 })],
    ['반값택배', books({ pickup: 'gs_half' })],
    ['방문 수령', books({ pickup: 'store' })],
    ['방문 수령 봉투 포장', books({ pages: 100, copies: 2, pickup: 'store', packaging: 'box' })],
    ['방문 수령 상자 여러 개 포장', books({ pages: 600, copies: 20, sides: 'single', pickup: 'store', packaging: 'box' })],
    ['낱장', books({ pages: 200, copies: 1, sides: 'single', binding: 'none' })],
    ['잉크 혼합', app.calculateInkQuote({ ...app.DEFAULT_INK_OPTIONS, color: 'mixed', colorPages: 80, monoPages: 60, binding: 'coil' }, undefined, true).record],
  ]) {
    const result = await attempt(() => newOrder(record));
    check(`금액 일치 · ${label}`, result.value?.totalPrice === record.total && result.value?.discount === 2000, result);
  }

  /* 3-1) 용지·표지·면·색·출고 모든 조합 */
  const combos = [];
  for (const sides of ['single', 'double'])
    for (const paper of ['white80', 'ivory80'])
      for (const cover of ['none', 'color', 'mono'])
        for (const [coverPaper, coverSides] of [['plain80', 'single'], ['plain80', 'double'], ['art200', 'double'], ['art200', 'single']]) {
        for (const speed of ['normal', 'eco']) combos.push(books({ pages: 7, copies: 3, sides, paper, cover, coverPages: 3, coverPaper, coverSides, speed }, false));
        if (paper === 'white80' && coverPaper === 'plain80')
          for (const color of ['color', 'mixed'])
            combos.push(app.calculateInkQuote({ ...app.DEFAULT_INK_OPTIONS, pages: 7, colorPages: 3, monoPages: 4, copies: 3, color, sides, cover, coverPages: 3, coverSides, binding: 'wire' }).record);
        }
  const wrong = [];
  for (const record of combos) {
    const result = await attempt(() => newOrder(record));
    if (result.value?.totalPrice !== record.total || ['bodyPaper', 'coverPaper', 'coverSides'].some((key) => result.value[key] !== record[key])) wrong.push([result.error, record.total, result.value?.totalPrice, record]);
  }
  check(`금액 일치 · 용지·표지 조합 ${combos.length}가지`, wrong.length === 0, wrong[0]);

  /* 3-2) 제본 권수: 한 권 최대 162장, [한 권으로 만들기]는 링 한계까지 */
  const bound = [];
  for (const binding of ['none', 'coil', 'wire'])
    for (const pages of [60, 61, 110, 111, 162, 163, 220, 221, 225, 226, 252, 253, 324, 325, 700])
      for (const [singleVolume, coverPaper] of [[false, 'plain80'], [true, 'plain80'], [true, 'art200']])
        bound.push(books({ pages, sides: 'single', binding, singleVolume, cover: pages % 2 ? 'mono' : 'none', coverPaper }, false));
  for (const pages of [321, 322, 323, 324, 325, 499, 500, 505, 1290])
    for (const coverPages of [1, 2, 3])
      bound.push(books({ pages, sides: 'double', singleVolume: pages > 400, cover: 'color', coverPages, coverPaper: 'art200', coverSides: coverPages > 1 ? 'double' : 'single' }, false));
  const off = [];
  for (const record of bound) {
    const result = await attempt(() => newOrder(record));
    const saved = result.value;
    if (saved?.totalPrice !== record.total || saved.singleVolume !== record.singleVolume || JSON.stringify(saved.volumeEnds) !== JSON.stringify(record.volumeEnds)) off.push([result.error, record.total, record.volumeEnds, saved?.volumeEnds, record]);
  }
  check(`금액·권수 일치 · 장수별 제본 ${bound.length}가지`, off.length === 0, off[0]);
  const at = (pages, patch) => books({ pages, sides: 'single', ...patch }, false);
  const plan = (record) => `${record.bindingVolumes}권 ${record.bindingUnitPrice} ${JSON.stringify(record.volumeEnds)}`;
  for (const [label, record, want] of [
    ['162장', at(162), '1권 4000 null'],
    ['163장은 나눔', at(163), '2권 6000 [82]'],
    ['163장 한 권으로', at(163, { singleVolume: true }), '1권 4000 null'],
    ['와이어링 225장 한 권으로', at(225, { binding: 'wire', singleVolume: true }), '1권 4500 null'],
    ['와이어링 226장은 체크해도 나눔', at(226, { binding: 'wire', singleVolume: true }), '2권 9000 [113]'],
    ['크리스탈링 253장은 체크해도 나눔', at(253, { singleVolume: true }), '2권 8000 [127]'],
    ['325장은 3권', at(325), '3권 9000 [109,218]'],
    ['나눌 쪽을 바꿔도 금액 같음', at(300, { volumeEnds: [100] }), '2권 8000 [100]'],
  ]) check(`제본 · ${label}`, plan(record) === want, plan(record));
  const parcels = app.estimateParcel(20, 5, 1, 2);
  check('무게 · 아트지 표지 1장 12.5g', parcels.perBoxGrams === Math.ceil((18 * 5 + 2 * 12.5 + 80) * 5 * 1.08) + 30 && sql('select per_box_grams from public.copybox_parcel(20, 5, 1, 2)') === String(parcels.perBoxGrams), parcels);

  for (const [label, record, want] of [
    ['처음은 포장 없이', books({ pickup: 'store' }), 0],
    ['봉투 800원', books({ pages: 20, copies: 1, pickup: 'store', packaging: 'box' }), 800],
    ['상자마다 1,000원', books({ pages: 600, copies: 20, sides: 'single', pickup: 'store', packaging: 'box' }), books({ pages: 600, copies: 20, sides: 'single' }).packagingFee],
  ]) check(`방문 수령 포장 · ${label}`, record.packagingFee === want && record.shippingFee === 0, record);

  /* 3-4) 반값택배 제주·섬 점포 +1,700원 (32차) */
  const half = (pages, gsFar) => books({ pages, copies: 1, binding: 'none', sides: 'single', pickup: 'gs_half', gsFar }, false);
  for (const [pages, land, far] of [[50, 1900, 3600], [150, 2300, 4000], [500, 2700, 4400]]) {
    check(`반값택배 ${pages}장 · 육지 ${land} · 제주·섬 ${far}`, half(pages, false).shippingFee === land && half(pages, true).shippingFee === far);
    for (const [name, gsFar, passes] of [
      ['GS25 일산중산점', false, true],
      ['GS25 서귀포점', true, true],
      ['GS25 서귀포점', false, false],
      ['GS25 한라대점', true, true],
    ]) {
      const result = await attempt(() => newOrder(half(pages, gsFar), { address: name }));
      check(`${name} ${gsFar ? '제주·섬' : '육지'} 요금 ${passes ? '받음' : '거절'}`, passes ? result.value?.shippingFee === (gsFar ? far : land) : /금액이 매장 단가와/.test(result.error ?? ''), result);
    }
  }
  const jeju = await attempt(() => newOrder(books({ gsFar: true }, false), { address: '(63122) 제주특별자치도 제주시 문연로 6' }));
  check('우체국 택배는 제주도 같은 요금', jeju.value?.shippingFee === 4000, jeju);
  const names = ['GS25 제주공항점', 'GS25 서귀포점', 'GS25 울릉도동점', 'GS25 연평도점', 'GS25 백령도점', 'GS25 일산중산점', ''];
  check('점포 이름 판단이 앱과 DB에서 같음', names.every((name) => sql(`select public.copybox_gs_far_store('${name}')`) === (app.isGsFarStore(name) ? 't' : 'f')));

  /* 3-3) 완성 사진·알리기·받았어요 */
  const boss = randomUUID();
  sql(`insert into auth.users (id) values ('${boss}'); insert into public.staff_members (user_id) values ('${boss}');`);
  const owner = (id) => sql(`select c.auth_user_id from public.orders o join public.customers c on c.id = o.customer_id where o.id = '${id}'`);
  const as = (user, text) => attempt(async () => sql(`${asRole(user)} ${text}`));
  const photo = (id) => `insert into public.pickup_photos (order_id, customer_id, photo_url) select id, customer_id, 'data:image/png;base64,AA' from public.orders where id = '${id}';`;
  const notice = (id) => `select public.copybox_mark_ready_notice('${id}');`;
  const confirm = (id) => `select public.copybox_confirm_pickup('${id}');`;
  const field = (id, name) => sql(`select ${name} from public.orders where id = '${id}'`);
  const status = (id, to) => sql(`update public.orders set status = '${to}' where id = '${id}';`);
  const [visit, post, other] = [await newOrder(books({ pickup: 'store' }, false)), await newOrder(books({}, false)), await newOrder(books({}, false))];
  sql(`update public.orders set payment_status = 'confirmed' where id in ('${visit.id}', '${post.id}', '${other.id}');`); // 결제한 주문만 접수됩니다
  check('알리기 · 완료 전에는 거절', (await as(boss, notice(visit.id))).error?.includes('완료로 바꾼'));
  status(visit.id, 'done');
  check('알리기 · 손님은 못 함', (await as(owner(visit.id), notice(visit.id))).error?.includes('사장님만'));
  check('알리기 · 비로그인은 못 함', Boolean((await as('anon-key', notice(visit.id))).error));
  check('알리기 · 시각 남음', !(await as(boss, notice(visit.id))).error && field(visit.id, 'ready_notice_at') !== '');
  check('사진 · 손님은 못 올림', Boolean((await as(owner(visit.id), photo(visit.id))).error));
  for (let n = 0; n < 5; n += 1) await as(boss, photo(visit.id));
  check('사진 · 5장까지, 올린 시각 남음', (await as(boss, photo(visit.id))).error?.includes('5장까지') && field(visit.id, 'pickup_photo_at') !== '');
  const seen = async (user) => (await as(user, `select count(*) from public.pickup_photos where order_id = '${visit.id}';`)).value;
  check('사진 · 본인만 봄', (await seen(owner(visit.id))) === '5' && (await seen(owner(other.id))) === '0', [await seen(owner(visit.id)), await seen(owner(other.id))]);
  check('받았어요 · 남의 주문 거절', (await as(owner(other.id), confirm(visit.id))).error?.includes('본인 주문'));
  check('받았어요 · 방문 수령', !(await as(owner(visit.id), confirm(visit.id))).error && field(visit.id, 'status') === 'delivered');
  sql(`delete from public.pickup_photos where order_id = '${visit.id}';`);
  check('사진을 지워도 시각은 남음', field(visit.id, 'pickup_photo_at') !== '' && field(visit.id, 'pickup_confirmed_at') !== '');
  check('사진 · 택배 주문도 올림', !(await as(boss, photo(post.id))).error);
  check('받았어요 · 택배는 부친 뒤에', (await as(owner(post.id), confirm(post.id))).error?.includes('부친 뒤'));
  status(post.id, 'shipped');
  check('받았어요 · 부친 택배', !(await as(owner(post.id), confirm(post.id))).error && field(post.id, 'status') === 'delivered');

  /* 4) 1만 원 기준은 출력비+제본비만 */
  const exact = books({ pages: 200, copies: 1, sides: 'single', binding: 'none' });
  check('정확히 10,000원이면 할인', exact.printCost === 10000 && exact.firstOrderDiscount);
  const under = books({ pages: 199, copies: 1, sides: 'single', binding: 'none' });
  check('9,950원은 택배비를 더해 넘어도 할인 없음', under.printCost === 9950 && under.total > 10000 && !under.firstOrderDiscount);
  check('알뜰 출고와 겹치지 않음', !books({ speed: 'eco' }).firstOrderDiscount && books({ speed: 'eco' }).discount === 1300);

  /* 5) 금액·조건 위조 */
  const forge = async (label, record, reason, change) => {
    tamper = change;
    const result = await attempt(() => newOrder(record));
    tamper = (row) => row;
    check(`위조 거절 · ${label}`, Boolean(result.error?.includes(reason)), result);
  };
  await forge('미색을 백색 값으로', books({ paper: 'ivory80' }, false), '매장 단가와 다릅니다', (row) => ({ ...row, body_paper: 'ivory80', print_cost: 8000, page_unit_price: 40, total_price: row.total_price - 1000 }));
  await forge('아트지를 일반 값으로', books({ cover: 'color' }, false), '매장 단가와 다릅니다', (row) => ({ ...row, cover_paper: 'art200' }));
  const ink = app.calculateInkQuote({ ...app.DEFAULT_INK_OPTIONS, pages: 7, cover: 'color' }).record;
  await forge('안료 잉크에 미색', ink, '일반 A4 용지만', (row) => ({ ...row, body_paper: 'ivory80' }));
  await forge('안료 잉크 표지에 아트지', ink, '일반 A4 용지만', (row) => ({ ...row, cover_paper: 'art200' }));
  await forge('안료 잉크 흑백만', ink, 'A4 흑백으로 주문', (row) => ({ ...row, color_mode: 'mono' }));
  const mixed = (gray) => app.calculateInkQuote({ ...app.DEFAULT_INK_OPTIONS, color: 'mixed', colorPages: 4, monoPages: 6, pageColors: { color: [2, 3, 5, 9], gray } }).record;
  const pages = await attempt(() => newOrder(mixed([3, 9])));
  check('컬러 쪽·흑백으로 뽑을 쪽 번호 저장', JSON.stringify([pages.value?.colorPageList, pages.value?.grayPageList, pages.value?.colorPages, pages.value?.monoPages]) === '[[2,5],[3,9],2,8]', pages);
  check('흑백으로 바꾼 쪽만큼 금액이 줄어듦', mixed([]).total - mixed([3, 9]).total === 120);
  const allColor = await attempt(() => newOrder(mixed([])));
  check('바꾼 쪽이 없으면 흑백 목록은 비움', allColor.value?.grayPageList === null && allColor.value?.colorPageList?.length === 4, allColor);
  const typed = await attempt(() => newOrder(app.calculateInkQuote({ ...app.DEFAULT_INK_OPTIONS, color: 'mixed', colorPages: 4, monoPages: 6, pagesManual: true, pageColors: { color: [1], gray: [] } }).record));
  check('쪽수를 직접 적으면 쪽 번호 없이 저장', typed.value?.colorPageList === null && typed.value?.colorPages === 4, typed);
  for (const [name, patch, message] of [
    ['컬러 쪽 번호가 모자람', { color_page_list: [2] }, '컬러 쪽 번호'],
    ['컬러 쪽 번호 없이 흑백 목록만', { color_page_list: null }, '컬러 쪽 번호'],
    ['없는 쪽 번호', { color_page_list: [2, 11] }, '컬러 쪽 번호'],
    ['0쪽', { color_page_list: [0, 2] }, '컬러 쪽 번호'],
    ['순서가 뒤바뀐 번호', { color_page_list: [5, 2] }, '컬러 쪽 번호'],
    ['겹친 번호', { color_page_list: [2, 2] }, '컬러 쪽 번호'],
    ['빈 값이 낀 번호', { color_page_list: [2, null] }, '컬러 쪽 번호'],
    ['컬러와 흑백에 같은 쪽', { gray_page_list: [2] }, '흑백으로 뽑을 쪽'],
    ['흑백 쪽수보다 많은 흑백 목록', { gray_page_list: [1, 3, 4, 6, 7, 8, 9, 10, 11] }, '흑백으로 뽑을 쪽'],
  ]) await forge(name, mixed([3, 9]), message, (row) => ({ ...row, ...patch }));
  const plain = await attempt(async () => { tamper = (row) => ({ ...row, color_page_list: [1], gray_page_list: [2] }); try { return await newOrder(books({}, false)); } finally { tamper = (row) => row; } });
  check('A4 흑백 주문에 온 쪽 번호는 버림', plain.value?.colorPageList === null && plain.value?.grayPageList === null, plain);
  await forge('안료 잉크 혼합에 컬러 0쪽', ink, 'A4 흑백으로 주문', (row) => ({ ...row, color_mode: 'mixed', color_pages: 0, mono_pages: 7 }));
  await forge('없는 표지 면', books({ cover: 'color' }, false), '표지 단면', (row) => ({ ...row, cover_sides: 'x' }));
  await forge('없는 표지 용지', books({ cover: 'color' }, false), '표지 용지', (row) => ({ ...row, cover_paper: 'gold' }));
  const thick = books({ pages: 400, sides: 'single' }, false);
  for (const ends of [[], [0, 200], [200, 200], [300, 200], [100, 400], [100], [100, 200, 300], ['a', 200], [1.5, 200], { a: 1 }, 'x'])
    await forge(`나눌 쪽 ${JSON.stringify(ends)}`, thick, '나눌 쪽수', (row) => ({ ...row, volume_ends: ends === 'x' ? '"x"' : ends }));
  await forge('두 권인데 한 권 값으로', books({ pages: 300, sides: 'single' }, false), '제본 금액이', (row) => ({ ...row, single_volume: true, binding_unit_price: 4000 }));
  await forge('방문 수령 포장비 깎기', books({ pages: 600, copies: 20, sides: 'single', pickup: 'store', packaging: 'box' }, false), '매장 단가와 다릅니다', (row) => ({ ...row, packaging_fee: 800, total_price: row.total_price - row.packaging_fee + 800 }));
  await forge('택배인데 포장비 0원', books({}, false), '매장 단가와 다릅니다', (row) => ({ ...row, packaging_fee: 0, total_price: row.total_price - row.packaging_fee }));
  await forge('없는 용지', books({}, false), '용지 종류', (row) => ({ ...row, body_paper: 'gold' }));
  await forge('할인 5,000원', books(), '매장 단가와 다릅니다', (row) => ({ ...row, discount_amount: 5000, total_price: row.total_price - 3000 }));
  await forge('기준 미만인데 할인', under, '이상일 때', (row) => ({ ...row, first_order_discount: true, discount_amount: 2000, total_price: row.total_price - 2000 }));
  await forge('표시 없이 금액만 할인', books({}, false), '매장 단가와 다릅니다', (row) => ({ ...row, discount_amount: 2000, total_price: row.total_price - 2000 }));
  await forge('여유 특가와 함께', books({ speed: 'eco' }), '알뜰 출고와 함께', (row) => ({ ...row, first_order_discount: true }));
  await forge('명함에 할인', app.calculateCardQuote(app.DEFAULT_CARD_OPTIONS).record, '출력·제본 주문만', (row) => ({ ...row, first_order_discount: true, discount_amount: 2000, total_price: row.total_price - 2000 }));

  /* 6) 가족마다 한 번 */
  check('같은 손님 두 번째 거절', rejected(await attempt(async () => { await newOrder(books({}, false), { phone: '01055550000' }); return newOrder(books(), { phone: '01055550000', same: true }); })));
  check('다른 기기·같은 연락처 거절', rejected(await attempt(() => newOrder(books(), { phone: first.phone }))));
  check('다른 연락처·같은 집 주소 거절(띄어쓰기·쉼표 달라도)', rejected(await attempt(() => newOrder(books(), { address: '시험시  시험로1 101동202호' }))));
  check('우편번호가 붙어도 같은 집 주소 거절', rejected(await attempt(() => newOrder(books(), { address: '(12345) 시험시 시험로 1 101동 202호' }))));
  check('같은 동 다른 호는 받음', !(await attempt(() => newOrder(books(), { address: '시험시 시험로 1, 101동 203호' }))).error);
  await newOrder(books({ pickup: 'gs_half' }), { address: 'GS25 시험중앙점' });
  check('같은 GS25 편의점은 다른 가족', !(await attempt(() => newOrder(books({ pickup: 'gs_half' }), { address: 'GS25 시험중앙점' }))).error);
  check('거절된 손님도 할인 없이는 주문됨', !(await attempt(() => newOrder(books({}, false), { phone: first.phone }))).error);
  reset();
  const small = await newOrder(books({ pages: 10, copies: 1, binding: 'none' }));
  check('할인 없는 작은 주문도 첫 주문으로 셈', small.discount === 0 && rejected(await attempt(() => newOrder(books(), { phone: small.phone }))));
  cancel(small.id);
  check('취소한 주문은 세지 않음', !(await attempt(() => newOrder(books(), { phone: small.phone }))).error);
  for (const text of ['시험시 시험로 1, 101동 (202호)', '(12345) 시험시 시험로 1, 101동 (202호)', ' (12345)시험시 시험로 (12345)', 'ABC 빌딩 3층.', '짧은 집', null]) {
    check(`주소 비교 규칙 같음 · ${text}`, (sql(`select public.copybox_address_key(${quote(text)})`) || null) === app.addressKey(text));
  }

  /* 7) 50가족 + 동시 주문 */
  reset();
  for (let n = 0; n < 48; n += 1) await newOrder(books({ pickup: 'store' }));
  let sample;
  tamper = (row) => (sample = row);
  const fortyNinth = await newOrder(books({ pickup: 'store' }));
  tamper = (row) => row;
  const parallel = (rows) =>
    Promise.all(rows.map(({ auth, row }) => new Promise((done) => {
      const child = spawn('psql', [dbUrl(DB), ...PSQL]);
      child.on('close', (code) => done(code === 0));
      child.stdin.end(`begin; ${asRole(auth)} insert into public.orders (${Object.keys(row)}) values (${Object.entries(row).map(([key, value]) => quote(value, key))}); select pg_sleep(0.2); commit;`);
    })));
  const makeRows = (count, phone) => Array.from({ length: count }, (_, n) => {
    const auth = randomUUID();
    const id = randomUUID();
    sql(`insert into auth.users (id) values ('${auth}'); insert into public.customers (id, auth_user_id, name, phone) values ('${id}', '${auth}', '시험손님', '${phone ?? `0107777${1000 + n}`}');`);
    return { auth, row: { ...sample, customer_id: id, order_number: `CB-P-${id.slice(0, 8)}` } };
  });
  const used = () => Number(sql(`select count(*) from public.orders where first_order_discount and status <> 'canceled'`));
  const race = await parallel(makeRows(8));
  check('마지막 한 자리에 8가족이 동시에 와도 한 가족만', race.filter(Boolean).length === 1 && used() === 50, { race, used: used() });
  await store.signOut();
  check('50가족이 차면 화면에서 사라짐', (await store.isFirstOrderOpen()) === false);
  check('51번째 가족 거절', rejected(await attempt(() => newOrder(books()))));
  cancel(fortyNinth.id);
  await store.signOut();
  check('취소되면 한 자리 돌아옴', (await store.isFirstOrderOpen()) === true);
  reset();
  const twins = await parallel(makeRows(6, '01088889999'));
  check('같은 연락처 6건 동시 주문도 한 건만', twins.filter(Boolean).length === 1 && used() === 1, twins);

  /* 8) 권한 */
  const denied = (role, text) => { try { sql(`set role ${role}; ${text}`); return false; } catch (error) { return /permission denied/.test(error.message); } };
  for (const role of ['anon', 'authenticated']) {
    check(`${role} 은 켜기/끄기 표를 읽거나 바꿀 수 없음`, denied(role, 'select * from public.first_order_promo') && denied(role, 'update public.first_order_promo set enabled = true'));
    check(`${role} 은 안쪽 함수를 부를 수 없음`, denied(role, 'select public.copybox_first_order_left()'));
  }
  const mine = sql(`select o.id || '|' || c.auth_user_id from public.orders o join public.customers c on c.id = o.customer_id limit 1`).split('|');
  sql(`set role authenticated; set request.jwt.claim.sub = '${mine[1]}'; update public.orders set first_order_discount = false where id = '${mine[0]}';`);
  check('손님이 할인 표시를 나중에 지울 수 없음', used() === 1);
} finally {
  rmSync(folder, { recursive: true, force: true });
  psql('postgres', `drop database if exists ${DB} with (force);`);
}
console.log(failed ? `실패 ${failed}건` : '모두 통과');
process.exit(failed ? 1 : 0);
