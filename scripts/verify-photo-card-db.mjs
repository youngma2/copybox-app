/**
 * 후기를 쓰면 주는 사진 명함(38차) DB 시험 — 로컬 PostgreSQL.
 *   COPYBOX_TEST_PG=postgresql://postgres:비밀번호@127.0.0.1:5432/postgres node scripts/verify-photo-card-db.mjs
 * 시험용 DB 하나를 만들고 지웁니다. 실제 DB 주소를 넣지 마세요.
 */
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const admin = new URL(process.env.COPYBOX_TEST_PG ?? 'http://none');
if (!['127.0.0.1', 'localhost'].includes(admin.hostname)) throw new Error('COPYBOX_TEST_PG 에 로컬 PostgreSQL 주소를 넣어 주세요.');
const DB = 'copybox_photo_card_test';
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
  const again = run(DB, ['38', '39'].map((no) => readFileSync(join(root, `supabase/schema_batch${no}.sql`), 'utf8')).join('\n'));
  check('38·39차를 두 번 실행해도 됨', again.status === 0, again.stderr);

  const [customer, auth, other] = [randomUUID(), randomUUID(), randomUUID()];
  sql(`insert into auth.users (id) values ('${auth}'), ('${other}');
    insert into public.customers (id, auth_user_id, name, phone) values ('${customer}', '${auth}', '시험손님', '01012345678'), ('${randomUUID()}', '${other}', '다른손님', '01000000000');
    alter table public.orders disable trigger user;
    alter table public.card_proof_logs disable trigger user;
    alter table public.order_files disable trigger user;`);
  const as = (user, text) => run(DB, `begin; set local role authenticated; select set_config('request.jwt.claim.sub', '${user}', true), set_config('request.jwt.claims', '{"sub":"${user}","role":"authenticated"}', true); ${text} commit;`);
  let count = 0;
  /** 주문 하나를 만들고 손님으로 후기를 남긴 뒤 photo_card */
  const review = (fields = {}, extra = () => '', claim = 'false') => {
    const id = randomUUID();
    count += 1;
    const row = { status: 'delivered', payment_status: 'confirmed', proof_status: 'confirmed', card_info: '{"fileUse":"print","design":{"v":1}}', product: 'card', ...fields };
    sql(`insert into public.orders (id, order_number, customer_id, product, color_mode, sides, pages, copies, page_unit_price, print_cost, total_price, payment_method, card_print, card_info, status, payment_status, proof_status)
      values ('${id}', 'CB-261225-${String(count).padStart(6, '0')}', '${customer}', '${row.product}', 'color', 'single', 200, 1, 18000, 18000, 18000, 'card', 'single4', '${row.card_info}', '${row.status}', '${row.payment_status}', '${row.proof_status}'); ${extra(id)}`);
    const made = as(auth, `insert into public.reviews (order_id, customer_id, rating, body, photo_card) values ('${id}', '${customer}', 1, '별로예요', ${claim});`);
    if (made.status !== 0) return made.stderr;
    return { id, gift: sql(`select photo_card from public.reviews where order_id = '${id}';`) };
  };
  const file = (name, role = 'body', kept = true) => (id) => `insert into public.order_files (order_id, customer_id, file_name, role, storage_path) values ('${id}', '${customer}', '${name}', '${role}', ${kept ? `'orders/x/${id}'` : 'null'});`;
  const logoOn = (side) => ({ card_info: JSON.stringify({ fileUse: 'print', design: { v: 1, front: { items: [] }, back: { items: [] }, [side]: { items: [{ kind: 'text' }, { kind: 'logo', w: 20 }] } } }) });

  const good = review();
  check('결제·확정·배송 완료 명함은 별 하나여도 받은 후기로 표시', good.gift === 't', good);
  check('올린 PDF를 그대로 인쇄한 명함도', review({ card_info: '{"fileUse":"print"}' }, file('명함.PDF')).gift === 't');
  check('보관 기간이 끝나 지운 PDF는 아님', review({ card_info: '{"fileUse":"print"}' }, file('명함.pdf', 'body', false), 'true').gift === 'f');
  check('앞면에 로고가 든 디자인은 로고 파일이 있을 때만', review(logoOn('front'), file('logo.png', 'logo')).gift === 't' && review(logoOn('front'), file('logo.png', 'logo', false), 'true').gift === 'f' && review(logoOn('front'), undefined, 'true').gift === 'f');
  check('로고가 뒷면에만 있으면 앞면 사진은 그대로 줌', review(logoOn('back'), file('logo.png', 'logo', false)).gift === 't');
  check('그릴 수 없는 파일은 아님', review({ card_info: '{"fileUse":"print"}' }, file('card.psd'), 'true').gift === 'f');
  check('결제 확인 전이면 손님이 true 를 보내도 아님', review({ payment_status: 'awaiting_deposit' }, undefined, 'true').gift === 'f');
  check('3060 그림이 없는 AI 시안 명함은 아님', review({ card_info: '{"proofSource":"ai"}' }, undefined, 'true').gift === 'f');
  check('수정 요청이 있던 명함은 아님', review({}, (id) => `insert into public.card_proof_logs (order_id, customer_id, kind, version, body) values ('${id}', '${customer}', 'revision', 1, '고쳐 주세요');`).gift === 'f');
  check('배송 완료 전에는 후기를 못 남김', String(review({ status: 'printing' })).includes('배송 완료'));

  sql(`update public.reviews set photo_card = false, visible = false where order_id = '${good.id}';`);
  check('나중에 고쳐도 표시는 안 바뀜', sql(`select photo_card from public.reviews where order_id = '${good.id}';`) === 't');
  const seen = (user) => as(user, `select 'n=' || count(*) from public.reviews where order_id = '${good.id}';`).stdout.match(/n=(\d)/)?.[1];
  check('숨긴 후기는 쓴 손님만 봄', seen(auth) === '1' && seen(other) === '0', [seen(auth), seen(other)]);
} finally {
  psql('postgres', `drop database if exists ${DB} with (force);`);
}
console.log(failed ? `${failed}개 실패` : '모두 통과');
process.exitCode = failed ? 1 : 0;
