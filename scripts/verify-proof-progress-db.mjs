/**
 * 시안 진행 상태(43차) DB 시험 — 로컬 PostgreSQL.
 *   COPYBOX_TEST_PG=postgresql://postgres:비밀번호@127.0.0.1:5432/postgres node scripts/verify-proof-progress-db.mjs
 * 시험용 DB 하나를 만들고 지웁니다. 실제 DB 주소를 넣지 마세요.
 */
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const admin = new URL(process.env.COPYBOX_TEST_PG ?? 'http://none');
if (!['127.0.0.1', 'localhost'].includes(admin.hostname)) throw new Error('COPYBOX_TEST_PG 에 로컬 PostgreSQL 주소를 넣어 주세요.');
const DB = 'copybox_proof_progress_test';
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
  const again = run(DB, ['schema_batch43.sql', 'schema_batch44.sql'].map((file) => readFileSync(join(root, 'supabase', file), 'utf8')).join('\n'));
  check('43차를 두 번 실행해도 됨 (그 뒤 44차도 다시)', again.status === 0, again.stderr);

  sql('alter table public.orders disable trigger user;');
  let count = 0;
  /** 손님 하나와 AI 시안 주문 하나, 대기 작업 하나 (minutesAgo 분 전에 주문) */
  const person = (minutesAgo) => {
    const p = { auth: randomUUID(), customer: randomUUID() };
    count += 1;
    sql(`insert into auth.users (id) values ('${p.auth}');
      insert into public.customers (id, auth_user_id, name, phone) values ('${p.customer}', '${p.auth}', '시험손님', '0101234${String(count).padStart(4, '0')}');`);
    return { ...p, ...addOrder(p.customer, minutesAgo) };
  };
  const addOrder = (customer, minutesAgo, kind = 'make_previews') => {
    const [id, job] = [randomUUID(), randomUUID()];
    count += 1;
    const number = `CB-261226-${String(count).padStart(6, '0')}`;
    sql(`insert into public.orders (id, order_number, customer_id, product, color_mode, sides, pages, copies, page_unit_price, print_cost, total_price, payment_method, card_print, card_info, status, payment_status, proof_status)
      values ('${id}', '${number}', '${customer}', 'card', 'color', 'single', 200, 1, 18000, 18000, 18000, 'card', 'single4', '{"proofSource":"ai"}', 'received', 'confirmed', 'design_requested');
      insert into public.ai_proof_jobs (id, order_id, kind, mode, created_at) values ('${job}', '${id}', '${kind}', 'auto', now() - interval '${minutesAgo} minutes');`);
    return { order: id, number, job };
  };
  const as = (user, text, role = 'authenticated') => run(DB, `begin; set local role ${role}; select set_config('request.jwt.claim.sub', '${user}', true), set_config('request.jwt.claims', '{"sub":"${user}","role":"${role}"}', true); ${text} commit;`);
  const see = (user, orderId) => {
    const result = as(user, `select coalesce(public.copybox_proof_progress('${orderId}')::text, 'null');`);
    if (result.status !== 0) throw new Error(result.stderr);
    return JSON.parse(result.stdout.trim().split('\n').at(-1));
  };
  const send = (row, seq, step, n = null, total = null, eta = null, number = row.number) =>
    sql(`set role service_role; select public.copybox_pc_set_progress('${row.job}', '${number}', ${seq}, '${step}', ${n}, ${total}, ${eta});`);
  const claim = () => JSON.parse(sql(`set role service_role; select public.copybox_pc_claim_job('시험', false);`) || 'null');

  const a = person(30);
  const b = person(20);
  const c = person(10);
  const more = addOrder(a.customer, 25);
  check('앞에 기다리는 사람 수 (주문 수가 아니라 사람)', see(a.auth, a.order).ahead === 0 && see(b.auth, b.order).ahead === 1 && see(c.auth, c.order).ahead === 2, see(c.auth, c.order));
  check('내 다른 주문은 앞사람이 아님', see(a.auth, more.order).ahead === 0);
  const own = see(c.auth, c.order);
  check('손님에게는 정해진 칸만', Object.keys(own).sort().join() === 'age_sec,ahead,eta_sec,job_id,n,status,step,total', own);
  check('남의 주문은 안 보임', see(b.auth, a.order) === null);
  check('로그인 안 한 사람은 못 부름', as(a.auth, `select public.copybox_proof_progress('${a.order}');`, 'anon').stderr.includes('permission denied'));
  check('손님은 진행 상태를 못 적음', as(a.auth, `select public.copybox_pc_set_progress('${a.job}', '${a.number}', 1, 'plan', null, null, null);`).stderr.includes('permission denied'));
  check('비회원 조회로 연 주문은 그 기간만', (() => {
    sql(`insert into public.order_guest_access (order_id, auth_user_id, expires_at) values ('${a.order}', '${b.auth}', now() + interval '1 hour');`);
    const open = see(b.auth, a.order) !== null;
    sql(`update public.order_guest_access set expires_at = now() - interval '1 second';`);
    return open && see(b.auth, a.order) === null;
  })());

  check('가져가기 전에 온 소식은 버림', send(a, 1, 'plan') === 'f');
  check('차례대로 가져감', claim().job_id === a.job);
  check('가져간 뒤 첫 소식', send(a, 3, 'draw', 1, 3, 40) === 't' && see(a.auth, a.order).step === 'draw' && see(a.auth, a.order).eta_sec === 40);
  check('같거나 작은 번호는 버림', send(a, 3, 'plan') === 'f' && send(a, 2, 'plan') === 'f' && see(a.auth, a.order).step === 'draw');
  check('주문번호가 다르면 버림', send(a, 9, 'plan', null, null, null, b.number) === 'f');
  check('만드는 중인 사람도 앞사람', see(b.auth, b.order).ahead === 1);
  check('모르는 단계는 DB도 막음', run(DB, `update public.ai_proof_jobs set progress_step = 'x' where id = '${a.job}';`).status !== 0);
  check('소식이 오면 PC가 켜진 것으로 봄', (() => {
    sql(`update public.pc_status set last_seen_at = now() - interval '1 hour';`);
    send(a, 4, 'draw', 2, 3, 20);
    return sql(`select last_seen_at > now() - interval '1 minute' from public.pc_status;`) === 't';
  })());

  sql(`set role service_role; select public.copybox_pc_fail_job('${a.job}', '시험');`);
  const back = see(a.auth, a.order);
  check('실패해 다시 기다리면 지난 상태를 비움', back.status === 'queued' && back.step === null && back.eta_sec === null, back);
  check('다시 가져가면 번호 1부터 받음', claim().job_id === a.job && send(a, 1, 'received') === 't');
  sql(`update public.ai_proof_jobs set status = 'done', finished_at = now() where id = '${a.job}';`);
  check('끝난 뒤 온 소식은 버림', send(a, 99, 'finish', 3, 3, 0) === 'f' && see(a.auth, a.order).status === 'done');

  const before = see(c.auth, c.order).ahead;
  sql(`update public.orders set status = 'canceled' where id = '${b.order}';`);
  check('취소한 주문은 앞사람에서 뺌', before === 2 && see(c.auth, c.order).ahead === 1, before);
  sql(`insert into public.ai_proof_jobs (order_id, kind, mode) values ('${a.order}', 'make_previews', 'auto');`);
  check('다시 받으면 새 작업을 봄', see(a.auth, a.order).status === 'queued');
  sql(`insert into public.ai_proof_jobs (order_id, kind, created_at, status) values ('${c.order}', 'make_print_pdf', now(), 'claimed');`);
  check('확정 작업은 시안 게이지로 안 봄', see(c.auth, c.order).job_id === c.job);

  // 용지와 시안이 안 맞을 때
  const d = person(5);
  const print = randomUUID();
  sql(`update public.ai_proof_jobs set status = 'done' where id = '${d.job}';
    update public.orders set proof_status = 'confirmed', proof_confirmed_at = now(), proof_confirmed_version = 1, due_ship_date = current_date, ai_credits_used = 3 where id = '${d.order}';
    insert into public.ai_proof_jobs (id, order_id, kind, status, attempts, chosen_version, chosen_variant) values ('${print}', '${d.order}', 'make_print_pdf', 'claimed', 1, 1, 2);`);
  const mismatch = (job) => sql(`set role service_role; select public.copybox_pc_paper_mismatch('${job}', '랑데뷰 내추럴과 안 맞음');`);
  const now = (row) => sql(`select proof_status, proof_confirmed_at is null, proof_confirmed_version is null, due_ship_date is null, ai_credits_used from public.orders where id = '${row.order}';`);
  check('손님은 확정 풀기를 못 부름', as(d.auth, `select public.copybox_pc_paper_mismatch('${print}', 'x');`).stderr.includes('permission denied'));
  sql(`update public.orders set status = 'done', accepted_at = now() where id = '${d.order}';`);
  check('다 만든 주문은 안 풀림', mismatch(print) === 'f' && now(d).startsWith('confirmed|'), now(d));
  sql(`update public.orders set status = 'printing' where id = '${d.order}';
    alter table public.orders enable trigger orders_accept_guard; alter table public.orders enable trigger orders_accept_queue_print;`);
  check('확정을 풀고 횟수 1회 돌려줌', mismatch(print) === 't' && now(d) === 'requested|t|t|t|2', now(d));
  check('다시 시키지 않고 사유는 작업에만', sql(`select status, error from public.ai_proof_jobs where id = '${print}';`) === 'failed|랑데뷰 내추럴과 안 맞음'
    && sql(`select version, variant, body like '%랑데뷰%' from public.card_proof_logs where order_id = '${d.order}' and kind = 'repick';`) === '1|2|f');
  check('접수도 풀려 다시 접수 전이 됨', sql(`select status, accepted_at is null from public.orders where id = '${d.order}';`) === 'received|t');
  check('두 번 와도 한 번만', mismatch(print) === 'f' && now(d).endsWith('|2'), now(d));
  check('시안 만들기 작업에는 안 씀', mismatch(c.job) === 'f');
  check('다른 시안으로 다시 확정하고 접수하면 새 확정 작업', (() => {
    sql(`insert into public.card_proof_logs (order_id, customer_id, kind, version, variant, body, actor) values
      ('${d.order}', '${d.customer}', 'proof', 1, 1, '시안', 'system'), ('${d.order}', '${d.customer}', 'proof', 1, 2, '시안', 'system'), ('${d.order}', '${d.customer}', 'approve', 1, null, '확인', 'admin');`);
    const same = as(d.auth, `select public.copybox_confirm_card_proof('${d.order}', 2, 1);`);
    check('용지와 안 맞던 시안은 손님이 다시 확정 못 함', same.status !== 0 && same.stderr.includes('맞지 않는 시안') && now(d) === 'requested|t|t|t|2', same.stderr);
    const done = as(d.auth, `select public.copybox_confirm_card_proof('${d.order}', 1, 1);`);
    sql(`update public.orders set status = 'printing' where id = '${d.order}';`);
    return done.status === 0 && sql(`select chosen_variant from public.ai_proof_jobs where order_id = '${d.order}' and kind = 'make_print_pdf' and status = 'queued';`) === '1';
  })());
  const paper = sql(`update public.ai_proof_jobs set status = 'claimed', attempts = 1 where order_id = '${d.order}' and kind = 'make_print_pdf' and status = 'queued' returning id;`);
  check('손님은 작업 멈추기를 못 부름', as(d.auth, `select public.copybox_pc_stop_job('${paper}', 'x');`).stderr.includes('permission denied'));
  sql(`set role service_role; select public.copybox_pc_stop_job('${paper}', '모르는 용지');`);
  check('모르는 용지는 한 번에 멈추고 확정·횟수는 그대로', sql(`select status, error from public.ai_proof_jobs where id = '${paper}';`) === 'failed|모르는 용지' && /^confirmed\|.*\|2$/.test(now(d)), now(d));
} finally {
  psql('postgres', `drop database if exists ${DB} with (force);`);
}
console.log(failed ? `실패 ${failed}` : '모두 통과');
process.exit(failed ? 1 : 0);
