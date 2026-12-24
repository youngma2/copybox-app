/**
 * 파일 저작권 확인 DB 시험 — 로컬 PostgreSQL.
 *   COPYBOX_TEST_PG=postgresql://postgres:비밀번호@127.0.0.1:5432/postgres node scripts/verify-copyright-db.mjs
 * 시험용 DB 하나를 만들고 지웁니다. 실제 DB 주소를 넣지 마세요.
 */
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const admin = new URL(process.env.COPYBOX_TEST_PG ?? 'http://none');
if (!['127.0.0.1', 'localhost'].includes(admin.hostname)) throw new Error('COPYBOX_TEST_PG 에 로컬 PostgreSQL 주소를 넣어 주세요.');
const DB = 'copybox_copyright_test';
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
  sql(readFileSync(join(root, 'supabase/schema_batch23.sql'), 'utf8'));

  const customer = randomUUID();
  const auth = randomUUID();
  sql(`insert into auth.users (id) values ('${auth}');
    insert into public.customers (id, auth_user_id, name, phone) values ('${customer}', '${auth}', '시험손님', '01012345678');
    -- 금액 검사는 다른 시험에서 보므로 저작권 트리거만 켭니다.
    alter table public.orders disable trigger user;
    alter table public.orders enable trigger copybox_stamp_copyright;`);
  const insertOrder = (id, at, version) => run(DB, `insert into public.orders
      (id, customer_id, color_mode, sides, pages, copies, page_unit_price, print_cost, total_price, payment_method, copyright_confirmed_at, copyright_version)
    values ('${id}', '${customer}', 'mono', 'single', 10, 1, 50, 500, 500, 'card', ${at}, ${version});`);
  const insertFile = (id, role) => run(DB, `insert into public.order_files (order_id, customer_id, file_name, role) values ('${id}', '${customer}', 'a.pdf', '${role}');`);

  const yes = randomUUID();
  const done = insertOrder(yes, "'2001-01-01'", "'2026-12-25'");
  check('확인한 주문 저장', done.status === 0, done.stderr);
  check('시각은 DB가 찍음', sql(`select copyright_confirmed_at > now() - interval '1 minute' and copyright_version = '2026-12-25' from public.orders where id = '${yes}';`) === 't');
  for (const role of ['body', 'cover', 'logo', 'sample']) check(`확인한 주문에 ${role} 파일 붙음`, insertFile(yes, role).status === 0);

  const no = randomUUID();
  check('파일 없는 주문은 확인 없이 저장', insertOrder(no, 'null', "'2026-12-25'").status === 0);
  check('확인 없으면 버전도 비움', sql(`select copyright_version is null from public.orders where id = '${no}';`) === 't');
  for (const role of ['body', 'cover', 'logo', 'sample']) check(`확인 없는 주문에 ${role} 파일 막힘`, /저작권 확인/.test(insertFile(no, role).stderr));
  check('매장이 만든 시안 파일은 그대로', insertFile(no, 'print').status === 0);
  check('버전 없이 시각만 보내면 거절', /버전/.test(insertOrder(randomUUID(), 'now()', 'null').stderr));
} finally {
  psql('postgres', `drop database if exists ${DB} with (force);`);
}
if (failed) process.exit(1);
