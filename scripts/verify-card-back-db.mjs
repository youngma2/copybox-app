/**
 * 명함 추천 뒷면 DB 시험 — 로컬 PostgreSQL.
 *   COPYBOX_TEST_PG=postgresql://postgres:비밀번호@127.0.0.1:5432/postgres node scripts/verify-card-back-db.mjs
 * 시험용 DB 하나를 만들고 지웁니다. 실제 DB 주소를 넣지 마세요.
 */
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const admin = new URL(process.env.COPYBOX_TEST_PG ?? 'http://none');
if (!['127.0.0.1', 'localhost'].includes(admin.hostname)) throw new Error('COPYBOX_TEST_PG 에 로컬 PostgreSQL 주소를 넣어 주세요.');
const DB = 'copybox_card_back_test';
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
  const again = run(DB, readFileSync(join(root, 'supabase/schema_batch34.sql'), 'utf8'));
  check('34차를 두 번 실행해도 됨', again.status === 0, again.stderr);

  const [customer, auth, other, id] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
  const number = 'CB-261225-000001';
  sql(`insert into auth.users (id) values ('${auth}'), ('${other}');
    insert into public.customers (id, auth_user_id, name, phone) values ('${customer}', '${auth}', '시험손님', '01012345678'), ('${randomUUID()}', '${other}', '다른손님', '01000000000');
    alter table public.orders disable trigger user;
    insert into public.orders (id, order_number, customer_id, product, color_mode, sides, pages, copies, page_unit_price, print_cost, total_price, payment_method, card_print, card_info)
      values ('${id}', '${number}', '${customer}', 'card', 'color', 'double', 200, 1, 21000, 21000, 21000, 'card', 'double4', '{"proofSource":"ai","backDesign":"pattern"}');
    insert into public.ai_proof_jobs (order_id, kind, mode) values ('${id}', 'make_previews', 'auto');`);
  const insertAs = (user, role) => run(DB, `begin; set local role authenticated; select set_config('request.jwt.claim.sub', '${user}', true), set_config('request.jwt.claims', '{"sub":"${user}","role":"authenticated"}', true);
    insert into public.order_files (order_id, customer_id, file_name, role, storage_path) values ('${id}', '${customer}', '추천뒷면.png', '${role}', 'orders/${customer}/${number}/${role}-01-a.png'); commit;`);
  const mine = insertAs(auth, 'back');
  check('손님이 자기 주문에 뒷면 그림을 올림 (저작권 체크 없이도)', mine.status === 0, mine.stderr);
  check('다른 손님은 못 올림', insertAs(other, 'back').status !== 0);
  check('인쇄용 파일은 여전히 못 올림', insertAs(auth, 'print').status !== 0);
  check('없는 종류는 거절', insertAs(auth, 'front').status !== 0);
  check('결제 전에는 3060이 가져가지 않음', sql(`select public.copybox_pc_claim_job('시험PC', false);`) === '');
  sql(`update public.orders set payment_status = 'confirmed' where id = '${id}';`);
  const job = JSON.parse(sql(`select public.copybox_pc_claim_job('시험PC', false);`).split('\n').pop());
  check('시안 PC 작업에 뒷면 그림과 양면이 실림', job.files?.some((file) => file.role === 'back') && job.order.card_print === 'double4', job);
} finally {
  psql('postgres', `drop database if exists ${DB} with (force);`);
}
console.log(failed ? `${failed}개 실패` : '모두 통과');
process.exitCode = failed ? 1 : 0;
