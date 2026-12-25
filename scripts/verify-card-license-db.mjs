/**
 * 등록번호가 필요한 명함 DB 시험 — 로컬 PostgreSQL.
 *   COPYBOX_TEST_PG=postgresql://postgres:비밀번호@127.0.0.1:5432/postgres node scripts/verify-card-license-db.mjs
 * 시험용 DB 하나를 만들고 지웁니다. 실제 DB 주소를 넣지 마세요.
 */
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const admin = new URL(process.env.COPYBOX_TEST_PG ?? 'http://none');
if (!['127.0.0.1', 'localhost'].includes(admin.hostname)) throw new Error('COPYBOX_TEST_PG 에 로컬 PostgreSQL 주소를 넣어 주세요.');
const DB = 'copybox_license_test';
function run(name, text) {
  const url = Object.assign(new URL(admin), { pathname: `/${name}` }).href;
  return spawnSync('psql', [url, '-XqAt', '-v', 'ON_ERROR_STOP=1'], { input: text, encoding: 'utf8', maxBuffer: 1 << 28 });
}
function psql(name, text) {
  const result = run(name, text);
  if (result.status !== 0) throw new Error(result.stderr.trim());
  return result.stdout.trim();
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
try {
  sql(mimic);
  const order = (name) => Number(name.replace(/\D/g, '') || 0);
  for (const file of readdirSync(join(root, 'supabase')).filter((name) => /^schema.*\.sql$/.test(name)).sort((a, b) => order(a) - order(b))) {
    sql(readFileSync(join(root, 'supabase', file), 'utf8'));
  }
  sql(readFileSync(join(root, 'supabase/schema_batch40.sql'), 'utf8'));

  const customer = randomUUID();
  const auth = randomUUID();
  sql(`insert into auth.users (id) values ('${auth}');
    insert into public.customers (id, auth_user_id, name, phone) values ('${customer}', '${auth}', '시험손님', '01012345678');
    -- 금액 검사는 다른 시험에서 보므로 이 트리거만 켭니다.
    alter table public.orders disable trigger user;
    alter table public.orders enable trigger copybox_stamp_card_license;`);
  const insert = (id, info) => run(DB, `insert into public.orders
      (id, customer_id, product, color_mode, sides, pages, copies, page_unit_price, print_cost, total_price, payment_method, card_info)
    values ('${id}', '${customer}', 'card', 'mono', 'single', 10, 1, 50, 500, 500, 'card', '${JSON.stringify(info)}');`);
  const good = { trade: 'usedcar', number: '제2026-12호', agreedAt: '2001-01-01T00:00:00.000Z', version: '2026-12-26' };

  const yes = randomUUID();
  const done = insert(yes, { name: '박바름', license: good });
  check('번호와 확인이 있으면 저장', done.status === 0, done.stderr);
  const saved = JSON.parse(sql(`select card_info from public.orders where id = '${yes}';`));
  check('시각은 DB가 찍고 나머지는 그대로', Math.abs(Date.now() - Date.parse(saved.license.agreedAt)) < 60000 && saved.license.number === good.number && saved.name === '박바름', saved);
  check('필요 없는 업종은 그대로 저장', insert(randomUUID(), { name: '김하늘' }).status === 0);
  for (const [label, license, words] of [
    ['번호 없음', { ...good, number: '' }, /등록번호/],
    ['숫자 없는 번호', { ...good, number: '없음' }, /등록번호/],
    ['모르는 업종', { ...good, trade: 'loan' }, /등록번호/],
    ['확인 시각 없음', { ...good, agreedAt: undefined }, /확인/],
    ['문구 버전 없음', { ...good, version: undefined }, /확인/],
    ['글자만', '제1호', /등록번호/],
  ]) check(`${label} 거절`, words.test(insert(randomUUID(), { license }).stderr));
} finally {
  psql('postgres', `drop database if exists ${DB} with (force);`);
}
if (failed) process.exit(1);
