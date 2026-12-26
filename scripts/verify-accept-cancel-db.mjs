/**
 * [접수]와 취소(44차) DB 시험 — 로컬 PostgreSQL.
 *   COPYBOX_TEST_PG=postgresql://postgres:비밀번호@127.0.0.1:5432/postgres node scripts/verify-accept-cancel-db.mjs
 * 시험용 DB 하나를 만들고 지웁니다. 실제 DB 주소를 넣지 마세요.
 */
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const admin = new URL(process.env.COPYBOX_TEST_PG ?? 'http://none');
if (!['127.0.0.1', 'localhost'].includes(admin.hostname)) throw new Error('COPYBOX_TEST_PG 에 로컬 PostgreSQL 주소를 넣어 주세요.');
const DB = 'copybox_accept_cancel_test';
const href = (name) => Object.assign(new URL(admin), { pathname: `/${name}` }).href;
const run = (name, text) => spawnSync('psql', [href(name), '-XqAt', '-v', 'ON_ERROR_STOP=1'], { input: text, encoding: 'utf8', maxBuffer: 1 << 28 });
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
  const again = run(DB, readFileSync(join(root, 'supabase/schema_batch44.sql'), 'utf8'));
  check('44차를 두 번 실행해도 됨', again.status === 0, again.stderr);

  const staff = randomUUID();
  sql(`insert into auth.users (id) values ('${staff}'); insert into public.staff_members (user_id) values ('${staff}');`);
  let count = 0;
  const make = (product = 'print', extra = {}) => {
    const row = { auth: randomUUID(), customer: randomUUID(), id: randomUUID() };
    count += 1;
    row.number = `CB-261226-${String(count).padStart(6, '0')}`;
    const ai = product === 'card';
    sql(`insert into auth.users (id) values ('${row.auth}');
      insert into public.customers (id, auth_user_id, name, phone) values ('${row.customer}', '${row.auth}', '시험손님', '0101234${String(count).padStart(4, '0')}');
      -- 금액 검증을 건너뛰려고 넣을 때만 트리거를 끕니다. 고칠 때의 규칙은 모두 켜져 있습니다.
      set session_replication_role = replica;
      insert into public.orders (id, order_number, customer_id, product, color_mode, sides, pages, copies, page_unit_price, print_cost, total_price, payment_method, card_print, card_info, status, payment_status, proof_status)
      values ('${row.id}', '${row.number}', '${row.customer}', '${product}', '${ai ? 'color' : 'mono'}', 'single', 200, 1, 50, 10000, 10000, 'card', ${ai ? `'single4', '{"proofSource":"ai"}'` : 'null, null'}, 'received', 'confirmed', '${ai ? 'requested' : 'not_requested'}');
      set session_replication_role = origin;`);
    if (ai) {
      sql(`insert into public.ai_proof_jobs (order_id, kind, mode, status, created_at, claimed_at, finished_at) values ('${row.id}', 'make_previews', 'auto', 'done', now() - interval '${extra.days ?? 0} days', now() - interval '${extra.days ?? 0} days', now() - interval '${extra.days ?? 0} days');
        insert into public.card_proof_logs (order_id, customer_id, kind, version, variant, proof_url, image_key, actor, created_at)
          select '${row.id}', '${row.customer}', 'proof', 1, n, 'https://example.com/' || n || '.jpg', '${row.number}/' || n || '.jpg', 'system', now() - interval '${extra.days ?? 0} days' from generate_series(1, 4) n;
        insert into public.card_proof_logs (order_id, customer_id, kind, version, body, actor, created_at) values ('${row.id}', '${row.customer}', 'approve', 1, '', 'admin', now() - interval '${extra.days ?? 0} days');`);
    }
    return row;
  };
  const as = (user, text) => run(DB, `begin; set local role authenticated; select set_config('request.jwt.claim.sub', '${user}', true), set_config('request.jwt.claims', '{"sub":"${user}","role":"authenticated"}', true); ${text} commit;`);
  const get = (row, column) => sql(`select coalesce(${column}::text, 'null') from public.orders where id = '${row.id}';`);
  const set = (row, text) => as(staff, `update public.orders set ${text} where id = '${row.id}';`);
  const cancel = (row, reason) => run(DB, `set role service_role; update public.orders set status = 'canceled', cancel_reason = '${reason}' where id = '${row.id}';`);
  const block = (row) => sql(`select coalesce(public.copybox_cancel_block('${row.id}'), 'ok');`);
  const jobs = (row, kind = 'make_print_pdf') => Number(sql(`select count(*) from public.ai_proof_jobs where order_id = '${row.id}' and kind = '${kind}' and status = 'queued';`));

  // ---- 접수 전후 취소
  const a = make();
  check('접수 전에는 바로 취소됨', block(a) === 'ok');
  check('손님이 접수 시각을 직접 못 바꿈', as(a.auth, `update public.orders set accepted_at = now() where id = '${a.id}';`) && get(a, 'accepted_at') === 'null');
  check('사장님도 접수 시각만 따로 못 바꿈', set(a, 'accepted_at = now()') && get(a, 'accepted_at') === 'null');
  check('접수 전에는 취소 요청을 안 받음', as(a.auth, `select public.copybox_request_cancel('${a.id}', '바꿈');`).stderr.includes('접수 전'));
  const accepted = set(a, `status = 'printing'`);
  check('[접수]하면 시각이 남음', accepted.status === 0 && get(a, 'accepted_at') !== 'null', accepted.stderr);
  check('접수 뒤에는 바로 취소 못 함', block(a).includes('취소 요청') && cancel(a, 'change_mind').stderr.includes('취소 요청'));
  check('접수 전으로 못 되돌림', set(a, `status = 'received'`).stderr.includes('되돌릴 수 없어요'));
  check('요청 없이 받아 주기는 안 됨', cancel(a, 'requested').stderr.includes('기다리는 취소 요청이 없어요'));
  check('이유가 비면 접수 뒤 취소 안 됨', run(DB, `update public.orders set status = 'canceled' where id = '${a.id}';`).status !== 0);
  const other = make();
  check('남의 주문은 취소 요청 못 함', as(other.auth, `select public.copybox_request_cancel('${a.id}', '바꿈');`).stderr.includes('본인 주문만'));
  check('이유 없이 취소 요청 못 함', as(a.auth, `select public.copybox_request_cancel('${a.id}', '  ');`).stderr.includes('이유를'));
  check('손님이 취소 요청을 보냄', as(a.auth, `select public.copybox_request_cancel('${a.id}', '수량을 잘못 적었어요');`).status === 0 && get(a, 'cancel_request') === '수량을 잘못 적었어요');
  check('요청만으로는 취소되지 않음', get(a, 'status') === 'printing');
  check('취소 요청은 한 번만', as(a.auth, `select public.copybox_request_cancel('${a.id}', '또');`).stderr.includes('한 번만'));
  check('손님은 거절을 못 함', as(a.auth, `select public.copybox_refuse_cancel('${a.id}', '');`).stderr.includes('사장님만'));
  check('받아 주면 취소됨', cancel(a, 'requested').status === 0 && get(a, 'status') === 'canceled');
  check('취소한 주문은 접수 못 함', set(a, `status = 'printing'`).stderr.includes('접수할 수 없어요'));

  const b = make();
  set(b, `status = 'printing'`);
  as(b.auth, `select public.copybox_request_cancel('${b.id}', '그냥');`);
  check('사장님이 거절함', as(staff, `select public.copybox_refuse_cancel('${b.id}', '이미 인쇄했어요');`).status === 0 && get(b, 'cancel_refusal') === '이미 인쇄했어요');
  check('거절한 요청은 받아 줄 수 없음', cancel(b, 'requested').status !== 0);
  set(b, `status = 'delivered'`);
  check('카피박스 잘못이면 보낸 뒤에도 취소·환불됨', cancel(b, 'fault').status === 0 && get(b, 'cancel_reason') === 'fault');
  sql(`update public.customers set deleted_at = now() where id = '${b.customer}';`);
  check('탈퇴하면 취소 요청 글을 지움', get(b, 'cancel_request') === 'null' && get(b, 'cancel_refusal') === 'null');

  const guest = make();
  const phone = make();
  sql(`insert into public.order_guest_access (order_id, auth_user_id, expires_at) values ('${guest.id}', '${phone.auth}', now() + interval '1 hour');`);
  set(guest, `status = 'printing'`);
  check('비회원 조회로 연 주문도 취소 요청을 보냄', as(phone.auth, `select public.copybox_request_cancel('${guest.id}', '바꿈');`).status === 0);

  // ---- 손님 취소와 사장님 접수가 겹칠 때 — 먼저 끝난 쪽만 됨
  const race = make();
  const first = spawn('psql', [href(DB), '-XqAt', '-v', 'ON_ERROR_STOP=1', '-c', `begin; update public.orders set status = 'printing' where id = '${race.id}'; select pg_sleep(1.5); commit;`]);
  await new Promise((done) => setTimeout(done, 500));
  const late = cancel(race, 'change_mind');
  await new Promise((done) => first.on('exit', done));
  check('접수와 취소가 겹치면 나중 것이 막힘', late.stderr.includes('취소 요청') && get(race, 'status') === 'printing', late.stderr);

  // ---- 명함: 확정해도 인쇄 파일은 접수 뒤에
  const card = make('card', { days: 30 });
  check('시안 확정 전에는 접수 못 함', set(card, `status = 'printing'`).status !== 0);
  const confirm = as(card.auth, `select public.copybox_confirm_card_proof('${card.id}', 2, 1);`);
  check('손님이 확정함', confirm.status === 0 && get(card, 'proof_status') === 'confirmed', confirm.stderr);
  check('확정만으로는 인쇄 파일 작업이 안 생김', jobs(card) === 0);
  check('확정한 뒤라도 접수 전이면 취소됨', block(card) === 'ok');

  // 확정하고 접수를 안 한 채 20일 — 시안이 남아 있어야 함
  const old = (row, days) => sql(`update public.card_proof_logs set created_at = now() - interval '${days} days' where order_id = '${row.id}';`);
  const drafts = () => sql(`set role service_role; select public.copybox_vault_purge_next(100) ->> 'purge_drafts';`);
  const r2 = (row) => Number(sql(`select count(*) from public.copybox_purge_due_proof_images() p join public.card_proof_logs l on l.id = p.log_id where l.order_id = '${row.id}';`));
  old(card, 20);
  check('확정하고 접수 전이면 3060 시안을 안 지움', !drafts().includes(card.number), drafts());
  check('확정하고 접수 전이면 R2 시안도 안 지움', r2(card) === 0, r2(card));
  const go = set(card, `status = 'printing'`);
  check('접수하면 고른 시안으로 인쇄 파일 작업이 생김', go.status === 0 && jobs(card) === 1
    && sql(`select chosen_version || ':' || chosen_variant from public.ai_proof_jobs where order_id = '${card.id}' and kind = 'make_print_pdf';`) === '1:2', go.stderr);
  set(card, `status = 'done'`);
  check('작업은 한 번만 생김', jobs(card) === 1);
  const job = sql(`select id from public.ai_proof_jobs where order_id = '${card.id}' and kind = 'make_print_pdf';`);
  sql(`update public.ai_proof_jobs set status = 'failed', claimed_at = now() - interval '20 days' where id = '${job}';`);
  check('인쇄 파일을 못 만들었으면 시안을 계속 둠', !drafts().includes(card.number) && r2(card) === 0);
  sql(`update public.ai_proof_jobs set status = 'done', claimed_at = now() - interval '3 days', finished_at = now() - interval '3 days' where id = '${job}';`);
  check('인쇄 파일을 만든 날부터 14일을 셈 (3일째)', !drafts().includes(card.number));
  sql(`update public.ai_proof_jobs set claimed_at = now() - interval '15 days', finished_at = now() - interval '15 days' where id = '${job}';`);
  check('만들고 14일이 지나면 시안을 지움', drafts().includes(card.number) && r2(card) === 3, [drafts(), r2(card)]);

  const dropped = make('card', { days: 30 });
  as(dropped.auth, `select public.copybox_confirm_card_proof('${dropped.id}', 1, 1);`);
  old(dropped, 20);
  check('확정하고 취소한 주문의 시안은 그대로 지움', cancel(dropped, 'change_mind').status === 0 && drafts().includes(dropped.number));

  // ---- 용지가 안 맞으면 접수가 풀리고, 다시 확정·접수할 수 있음
  const paper = make('card');
  as(paper.auth, `select public.copybox_confirm_card_proof('${paper.id}', 1, 1);`);
  set(paper, `status = 'printing'`);
  const claimed = JSON.parse(sql(`set role service_role; select public.copybox_pc_claim_job('시험', false);`) || 'null');
  const mismatch = sql(`set role service_role; select public.copybox_pc_paper_mismatch((select id from public.ai_proof_jobs where order_id = '${paper.id}' and kind = 'make_print_pdf'), '펄지');`);
  check('용지가 안 맞으면 접수 전으로 돌아감', claimed !== null && mismatch === 't' && get(paper, 'status') === 'received' && get(paper, 'accepted_at') === 'null' && block(paper) === 'ok', [mismatch, get(paper, 'status')]);
  const twice = as(paper.auth, `select public.copybox_confirm_card_proof('${paper.id}', 3, 1);`);
  check('다시 확정하고 접수하면 새 작업이 생김', twice.status === 0 && set(paper, `status = 'printing'`).status === 0 && jobs(paper) === 1, twice.stderr);
} finally {
  psql('postgres', `drop database if exists ${DB} with (force);`);
}
console.log(failed ? `\n${failed}개 실패` : '\n모두 통과');
process.exit(failed ? 1 : 0);
