/**
 * 주문 정보 자동 파기 DB 시험 — 로컬 PostgreSQL.
 *   COPYBOX_TEST_PG=postgresql://postgres:비밀번호@127.0.0.1:5432/postgres node scripts/verify-retention-db.mjs
 * 시험용 DB 하나를 만들고 지웁니다. 실제 DB 주소를 넣지 마세요.
 */
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const admin = new URL(process.env.COPYBOX_TEST_PG ?? 'http://none');
if (!['127.0.0.1', 'localhost'].includes(admin.hostname)) throw new Error('COPYBOX_TEST_PG 에 로컬 PostgreSQL 주소를 넣어 주세요.');
const DB = 'copybox_retention_test';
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
try {
  sql(mimic);
  const order = (name) => Number(name.replace(/\D/g, '') || 0);
  for (const file of readdirSync(join(root, 'supabase')).filter((name) => /^schema.*\.sql$/.test(name)).sort((a, b) => order(a) - order(b))) {
    sql(readFileSync(join(root, 'supabase', file), 'utf8'));
  }
  sql(readFileSync(join(root, 'supabase/schema_batch33.sql'), 'utf8'));

  /** 규칙만 보려고 접수 검사 트리거를 잠시 끄고 지난 날짜의 주문을 넣습니다. */
  function newCustomer() {
    const id = randomUUID();
    const auth = randomUUID();
    sql(`insert into auth.users (id) values ('${auth}');
      insert into public.customers (id, auth_user_id, name, phone, email) values ('${id}', '${auth}', '시험손님', '01012345678', 'a@example.com');`);
    return id;
  }
  function newOrder(customer, { days, purge = null, status = 'delivered', pay = 'confirmed', consent = false, retain = false }) {
    const id = randomUUID();
    const at = (n) => `now() - interval '${n} days'`;
    sql(`alter table public.orders disable trigger user; alter table public.order_files disable trigger user; alter table public.card_proof_logs disable trigger user;
      insert into public.orders (id, customer_id, status, color_mode, sides, pages, copies, page_unit_price, print_cost, total_price, payment_status, payment_method,
          pickup, address, customer_request, created_at, updated_at, pdf_purge_at, info_retention_consent, file_retention_consent)
        values ('${id}', '${customer}', '${status}', 'mono', 'single', 10, 1, 50, 500, 500, '${pay}', 'card',
          'delivery', '(12345) 시험시 시험로 1', '요청', ${at(days)}, ${at(days)}, ${purge === null ? 'null' : at(purge)}, ${consent}, ${retain});
      insert into public.order_files (order_id, customer_id, file_name, storage_path, retain) select '${id}', '${customer}', '홍길동.pdf', 'orders/${customer}/' || order_number || '/1.pdf', ${retain} from public.orders where id = '${id}';
      insert into public.card_proof_logs (order_id, customer_id, kind, version, body, proof_url, image_key, retain) values ('${id}', '${customer}', 'confirm', 1, '확정', 'x', 'proof/${id}.png', ${retain});
      insert into public.order_messages (order_id, customer_id, author, body) values ('${id}', '${customer}', 'customer', '문의');
      alter table public.orders enable trigger user; alter table public.order_files enable trigger user; alter table public.card_proof_logs enable trigger user;`);
    return id;
  }
  const purge = () => Number(sql('set role service_role; select public.copybox_purge_due_personal_info();'));
  const cleared = (id) => sql(`select address is null and customer_request is null and info_purged_at is not null from public.orders where id = '${id}'`) === 't';
  const kept = (id) => sql(`select address is not null and info_purged_at is null from public.orders where id = '${id}'`) === 't';
  const person = (id) => sql(`select name || '|' || phone || '|' || coalesce(email, '-') || '|' || (deleted_at is not null) || '|' || (auth_user_id is null) from public.customers where id = '${id}'`);
  const intact = '시험손님|01012345678|a@example.com|false|false';

  const c = Object.fromEntries(['done', 'early', 'yes', 'old', 'again', 'mixed', 'canceled', 'canceledNew', 'unpaid', 'unpaidNew', 'working', 'retain', 'keep', 'waiting', 'waitingNew'].map((name) => [name, newCustomer()]));
  const o = {
    done: newOrder(c.done, { days: 20, purge: 1 }),
    early: newOrder(c.early, { days: 20, purge: -1 }),
    yes: newOrder(c.yes, { days: 1090, purge: 970, consent: true }),
    old: newOrder(c.old, { days: 1097, purge: 970, consent: true }),
    againOld: newOrder(c.again, { days: 1300, purge: 1180, consent: true }),
    againNew: newOrder(c.again, { days: 5, status: 'printing' }),
    mixedNo: newOrder(c.mixed, { days: 30, purge: 5 }),
    mixedYes: newOrder(c.mixed, { days: 40, purge: 10, consent: true }),
    canceled: newOrder(c.canceled, { days: 15, status: 'canceled' }),
    canceledNew: newOrder(c.canceledNew, { days: 13, status: 'canceled' }),
    unpaid: newOrder(c.unpaid, { days: 31, status: 'received', pay: 'awaiting_deposit' }),
    unpaidNew: newOrder(c.unpaidNew, { days: 29, status: 'received', pay: 'awaiting_deposit' }),
    waiting: newOrder(c.waiting, { days: 125, status: 'done' }),
    waitingNew: newOrder(c.waitingNew, { days: 110, status: 'done' }),
    working: newOrder(c.working, { days: 100, status: 'printing' }),
    retain: newOrder(c.retain, { days: 1097, purge: 970, consent: true, retain: true }),
    keep: newOrder(c.keep, { days: 900, purge: 780, consent: true, retain: true }),
  };
  sql(`update public.order_messages set created_at = now() - interval '4 years' where order_id = '${o.early}';`);
  const count = purge();
  check('지운 주문 수', count === 7, count);
  check('동의 안 함 · 예정일이 지나면 지움', cleared(o.done) && person(c.done) === '보관 기간이 끝난 고객|00000000000|-|true|true', person(c.done));
  check('거래 기록(번호·금액·일시·상태)은 남음', sql(`select order_number is not null and total_price = 500 and created_at is not null and status = 'delivered' from public.orders where id = '${o.done}'`) === 't');
  check('파일 이름 지움', sql(`select file_name from public.order_files where order_id = '${o.done}'`) === '(보관 기간이 끝나 삭제됨)');
  check('문의 글은 3년까지 남음', sql(`select body from public.order_messages where order_id = '${o.done}'`) === '문의');
  check('3년 지난 문의 글은 지움', sql(`select body from public.order_messages where order_id = '${o.early}'`) === '(보관 기간이 끝나 삭제됨)');
  check('예정일 전이면 그대로', kept(o.early) && person(c.early) === intact, person(c.early));
  check('동의함 · 3년 안이면 그대로', kept(o.yes) && person(c.yes) === intact);
  check('동의함 · 3년 지나면 지움', cleared(o.old) && person(c.old).startsWith('보관 기간이'));
  check('다시 주문하면 3년이 새로 시작', kept(o.againOld) && person(c.again) === intact);
  check('동의한 주문이 있으면 동의 안 한 주문만 지우고 손님은 남음', cleared(o.mixedNo) && kept(o.mixedYes) && person(c.mixed) === intact);
  check('취소 14일 뒤 지우고 파일도 파기 대상', cleared(o.canceled) && kept(o.canceledNew) && Number(sql(`select count(*) from public.copybox_purge_due_pdfs() where order_id = '${o.canceled}'`)) === 1);
  check('결제하지 않은 주문은 30일 뒤', cleared(o.unpaid) && kept(o.unpaidNew));
  check('완료에서 멈춘 주문은 4개월 뒤', cleared(o.waiting) && kept(o.waitingNew));
  check('작업 중인 주문은 오래돼도 그대로', kept(o.working));
  const due = sql('select image_key from public.copybox_purge_due_proof_images()');
  check('확정 시안 그림도 함께 (파일 보관에 동의한 주문만 남김)', due.includes(o.mixedNo) && due.includes(o.done) && !due.includes(o.keep), due);
  check('정보 보관에만 동의하면 확정 시안은 4개월 뒤 지움', due.includes(o.mixedYes) && due.includes(o.yes), due);
  const filesDue = sql('select order_id from public.copybox_purge_due_pdfs()');
  const files = (id) => sql(`select file_name || '|' || retain from public.order_files where order_id = '${id}'`);
  check('재주문용 [보관] 파일은 3년까지 남음', kept(o.keep) && files(o.keep) === '홍길동.pdf|true' && !filesDue.includes(o.keep));
  check('3년 뒤에는 [보관] 파일·시안도 함께 지움', cleared(o.retain) && files(o.retain) === '(보관 기간이 끝나 삭제됨)|false' && filesDue.includes(o.retain) && due.includes(o.retain) && person(c.retain).startsWith('보관 기간이'));
  const owner = sql(`select auth_user_id from public.customers where id = '${c.keep}'`);
  sql(`set role authenticated; set request.jwt.claim.sub = '${owner}'; select public.copybox_delete_my_data('${c.keep}');`);
  check('탈퇴하면 [보관] 파일·시안도 바로 파기 대상', files(o.keep) === '(탈퇴로 삭제됨)|false' && sql('select order_id from public.copybox_purge_due_pdfs()').includes(o.keep) && sql('select image_key from public.copybox_purge_due_proof_images()').includes(o.keep));
  const record = (id) => sql(`select name || '|' || phone || '|' || coalesce(address, '-') from public.trade_records where order_id = '${id}'`);
  const person5 = '시험손님|01012345678|(12345) 시험시 시험로 1';
  check('결제한 주문은 이름·연락처·주소를 따로 5년 (기간 끝·탈퇴)', record(o.done) === person5 && record(o.retain) === person5 && record(o.keep) === person5 && record(o.mixedNo) === person5, record(o.done));
  check('결제 안 한 주문·아직 안 지운 주문은 옮기지 않음', record(o.unpaid) === '' && record(o.yes) === '' && record(o.early) === '');
  check('마지막 상태가 된 날부터 5년', sql(`select keep_until > now() + interval '4 years 11 months' and keep_until <= now() + interval '5 years' from public.trade_records where order_id = '${o.done}'`) === 't');
  sql(`update public.trade_records set keep_until = now() - interval '1 day' where order_id = '${o.done}';`);
  purge();
  check('5년 지난 거래 기록은 지움', record(o.done) === '' && record(o.keep) === person5);

  // 손님이 동의하면 [보관]으로 시작 — 손님이 보낸 값이 아니라 그 주문의 동의만 봅니다.
  const [yes, no] = [true, false].map((agree) => {
    const owner = newCustomer();
    const id = newOrder(owner, { days: 1, status: 'shipped', consent: agree, retain: agree });
    sql(`alter table public.orders disable trigger user; alter table public.order_files disable trigger user; alter table public.order_files enable trigger order_files_reset_retain;
      insert into public.order_files (order_id, customer_id, file_name, storage_path, retain) select '${id}', '${owner}', '새파일.pdf', 'orders/${owner}/' || order_number || '/2.pdf', ${!agree} from public.orders where id = '${id}';
      alter table public.card_proof_logs disable trigger user; alter table public.card_proof_logs enable trigger card_proof_logs_retain_confirmed;
      insert into public.card_proof_logs (order_id, customer_id, kind, version, variant, retain) values ('${id}', '${owner}', 'proof', 2, 1, false), ('${id}', '${owner}', 'proof', 2, 2, false);
      insert into public.card_proof_logs (order_id, customer_id, kind, version, variant) values ('${id}', '${owner}', 'confirm', 2, 2);
      insert into public.pickup_photos (order_id, customer_id, photo_url) values ('${id}', '${owner}', 'x');
      alter table public.card_proof_logs enable trigger user; alter table public.order_files enable trigger user; alter table public.orders enable trigger user;`);
    return { id, owner };
  });
  const started = ({ id }) => sql(`select retain from public.order_files where order_id = '${id}' and file_name = '새파일.pdf'`) + sql(`select string_agg(retain::text, ',' order by variant) from public.card_proof_logs where order_id = '${id}' and kind = 'proof'`);
  check('동의한 주문은 파일과 고른 시안이 [보관]으로 시작', started(yes) === 'tfalse,true', started(yes));
  check('동의 안 한 주문은 손님이 켜서 보내도 꺼짐', started(no) === 'ffalse,false', started(no));
  sql(`set role authenticated; set request.jwt.claim.sub = '${sql(`select auth_user_id from public.customers where id = '${no.owner}'`)}'; select public.copybox_confirm_pickup('${no.id}');`);
  check('[받았어요]를 누르면 4개월 뒤로 잡힘', sql(`select pdf_purge_at between now() + interval '4 months' - interval '1 minute' and now() + interval '4 months' from public.orders where id = '${no.id}'`) === 't');

  // [내 정보만 바꾸기] 명함 주문만 올린 파일을 매장 PC(3060) 작업에 넘깁니다.
  const roles = [`'{"proofSource":"ai","fileUse":"edit"}'`, `'{"proofSource":"ai"}'`].map((info) => {
    const owner = newCustomer();
    const id = newOrder(owner, { days: 1, status: 'received' });
    sql(`alter table public.orders disable trigger user; update public.orders set card_info = ${info}::jsonb where id = '${id}'; alter table public.orders enable trigger user;
      delete from public.ai_proof_jobs; insert into public.ai_proof_jobs (order_id, kind, mode) values ('${id}', 'make_previews', 'manual');`);
    return sql(`set role service_role; select jsonb_path_query_array(public.copybox_pc_claim_job('시험'), '$.files[*].role');`);
  });
  check('올린 명함 파일은 [내 정보만 바꾸기]일 때만 3060에 넘김', roles[0].includes('body') && !roles[1].includes('body'), roles);
  check('두 번 돌려도 더 지울 것 없음', purge() === 0);
  for (const role of ['anon', 'authenticated']) {
    let denied = false;
    try { sql(`set role ${role}; select public.copybox_purge_due_personal_info();`); } catch (error) { denied = /permission denied/.test(error.message); }
    check(`${role} 은 파기 함수를 부를 수 없음`, denied);
    denied = false;
    try { sql(`set role ${role}; select * from public.trade_records;`); } catch (error) { denied = /permission denied/.test(error.message); }
    check(`${role} 은 거래 기록을 볼 수 없음`, denied);
  }
} finally {
  psql('postgres', `drop database if exists ${DB} with (force);`);
}
console.log(failed ? `실패 ${failed}건` : '모두 통과');
process.exit(failed ? 1 : 0);
