/**
 * AI로 만든 명함의 사진 명함용 그림(39차) 시험 — 진짜 Worker 코드 + 로컬 R2(miniflare) + 로컬 PostgreSQL. 3060은 이 스크립트가 흉내 냅니다.
 *   COPYBOX_TEST_PG=postgresql://postgres:비밀번호@127.0.0.1:5432/postgres node scripts/verify-card-picture.mjs
 * 시험용 DB 하나를 만들고 지웁니다. 실제 DB 주소를 넣지 마세요. (먼저 worker 에서 npm install)
 */
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(import.meta.dirname, '..');
const workerRequire = createRequire(join(root, 'worker/package.json'));
const { build } = workerRequire('esbuild');
const { Miniflare } = workerRequire('miniflare');
const admin = new URL(process.env.COPYBOX_TEST_PG ?? 'http://none');
if (!['127.0.0.1', 'localhost'].includes(admin.hostname)) throw new Error('COPYBOX_TEST_PG 에 로컬 PostgreSQL 주소를 넣어 주세요.');
const DB = 'copybox_card_picture_test';
function psql(name, text) {
  const url = Object.assign(new URL(admin), { pathname: `/${name}` }).href;
  const run = spawnSync('psql', [url, '-XqAt', '-v', 'ON_ERROR_STOP=1'], { input: text, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (run.status !== 0) throw new Error(run.stderr.trim());
  return run.stdout.trim();
}
const sql = (text) => psql(DB, text);
const quote = (value) => (value === null ? 'null' : `'${String(value).replaceAll("'", "''")}'`);
let failed = 0;
function check(label, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${ok ? '' : ` ${JSON.stringify(detail)}`}`);
  if (!ok) failed += 1;
}

const [GUEST, OTHER, CUSTOMER, STRANGER] = Array.from({ length: 4 }, () => randomUUID());
const PC_KEY = 'test-key-test-key-test-key-1234';
const folder = mkdtempSync(join(tmpdir(), 'copybox-picture-'));
let mf;

/* ---- Supabase REST 흉내: 권한(role)을 실제로 바꿔 부릅니다 ---- */
const asUser = (token) => (token === 'service' ? 'set role service_role;' : `set role authenticated; set request.jwt.claim.sub = '${token}';`);
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(String(input));
  if (url.hostname !== 'db.test') throw new Error(`시험 중 밖으로 나가는 요청: ${url.hostname}`);
  const role = asUser(init.headers.Authorization.replace('Bearer ', ''));
  const path = url.pathname.replace('/rest/v1/', '');
  try {
    if (path.startsWith('rpc/')) {
      const name = path.slice(4);
      const args = Object.entries(JSON.parse(init.body)).map(([key, value]) => `${key} => ${quote(value !== null && typeof value === 'object' ? JSON.stringify(value) : value)}`);
      const [setOf, isVoid] = sql(`select proretset, prorettype = 'void'::regtype from pg_proc where proname = ${quote(name)}`).split('|');
      if (setOf === 't') return new Response(sql(`${role} select coalesce(json_agg(r), '[]') from public.${name}(${args}) r;`));
      if (isVoid === 't') return sql(`${role} select public.${name}(${args});`), new Response(null, { status: 204 });
      return new Response(sql(`${role} select to_json(public.${name}(${args}));`) || 'null');
    }
    const id = quote(url.searchParams.get('id')?.replace('eq.', '') ?? '');
    if (path === 'ai_proof_jobs') {
      return new Response(sql(`${role} select coalesce(json_agg(r), '[]') from (select j.id, j.kind, j.status, json_build_object('customer_id', o.customer_id, 'order_number', o.order_number) as orders
        from public.ai_proof_jobs j join public.orders o on o.id = j.order_id where j.id = ${id}) r;`));
    }
    throw new Error(`흉내 내지 않은 주소: ${path}`);
  } catch (error) {
    return new Response(JSON.stringify({ message: error.message }), { status: 400 });
  }
};

/** 크기만 맞는 PNG 앞부분 */
function png(width, height, mark = 0) {
  const bytes = Buffer.alloc(64, mark);
  Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').copy(bytes);
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return bytes;
}

try {
  psql('postgres', `drop database if exists ${DB} with (force);`);
  psql('postgres', `create database ${DB};`);
  sql(readFileSync(join(root, 'tools/db-backup/test_backup.py'), 'utf8').match(/SUPABASE = """([\s\S]*?)"""/)[1]);
  const order = (name) => Number(name.replace(/\D/g, '') || 0);
  const files = readdirSync(join(root, 'supabase')).filter((name) => /^schema.*\.sql$/.test(name)).sort((a, b) => order(a) - order(b));
  sql([...files, 'schema_batch39.sql'].map((file) => readFileSync(join(root, 'supabase', file), 'utf8')).join('\n')); // 39차는 두 번

  await build({ entryPoints: [join(root, 'worker/src/index.ts')], bundle: true, format: 'esm', outfile: join(folder, 'worker.mjs'), logLevel: 'error' });
  const worker = (await import(pathToFileURL(join(folder, 'worker.mjs')))).default;
  mf = new Miniflare({ modules: true, script: 'export default {}', r2Buckets: ['BUCKET'] });
  const bucket = await mf.getR2Bucket('BUCKET');
  const env = {
    SUPABASE_URL: 'http://db.test', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service', ALLOWED_ORIGINS: 'http://app.test',
    BUCKET: bucket, R2_BUCKET: 'b', R2_ACCOUNT_ID: 'a', R2_ACCESS_KEY_ID: 'k', R2_SECRET_ACCESS_KEY: 's', PC_API_KEY: PC_KEY,
  };
  async function call(path, body, headers) {
    const response = await worker.fetch(new Request(`http://worker.test${path}`, { method: 'POST', headers, body }), env);
    return { status: response.status, body: await response.json() };
  }
  const upload = (job, image = png(800, 445), side = 'front', key = PC_KEY) => call(`/pc/jobs/card-image?job_id=${job}&side=${side}`, image, { 'X-PC-Key': key, 'Content-Type': 'image/png' });
  const ready = (job, more = {}) => call('/pc/jobs/previews', JSON.stringify({ job_id: job, type: 'ready', drafts: [{ no: 1, front: `data:image/png;base64,${png(80, 40).toString('base64')}` }], card_images: { front: { w: 800, h: 445 }, back: null }, ...more }), { 'X-PC-Key': PC_KEY });
  const picture = (id, who = GUEST) => call('/card-picture', JSON.stringify({ orderId: id }), { Authorization: `Bearer ${who}` });
  const stored = async (id) => (await bucket.list({ prefix: 'proofs/' })).objects.map((row) => row.key).filter((key) => key.includes(`/${id}/card-`));
  const night = async () => {
    const jobs = [];
    // 다른 매일 작업은 흉내 내지 않아 실패할 수 있습니다. 결과는 R2와 DB로 봅니다.
    await worker.scheduled({ cron: '0 19 * * *', scheduledTime: Date.now() }, env, { waitUntil: (job) => jobs.push(job) });
    await Promise.allSettled(jobs);
    await new Promise((done) => setTimeout(done, 1500));
  };

  sql(`insert into auth.users (id) values ('${GUEST}'), ('${OTHER}');
    insert into public.customers (id, auth_user_id, name, phone) values ('${CUSTOMER}', '${GUEST}', '시험손님', '01011112222'), ('${STRANGER}', '${OTHER}', '다른손님', '01033334444');
    alter table public.orders disable trigger user; alter table public.card_proof_logs disable trigger user;`);
  let count = 0;
  const jobOf = (id, status = 'claimed', kind = 'make_print_pdf') => {
    const job = randomUUID();
    count += 1;
    sql(`insert into public.ai_proof_jobs (id, order_id, kind, status, claimed_at, created_at, chosen_version, chosen_variant) values ('${job}', '${id}', '${kind}', '${status}', now(), now() + interval '${count} seconds', 1, 1);`);
    return job;
  };
  const add = (fields = {}) => {
    const id = randomUUID();
    count += 1;
    const no = `CB-261226-${String(count).padStart(6, '0')}`;
    const row = { status: 'delivered', pay: 'confirmed', info: '{"proofSource":"ai"}', ...fields };
    sql(`insert into public.orders (id, order_number, customer_id, product, color_mode, sides, pages, copies, page_unit_price, print_cost, total_price, payment_method, card_print, card_info, status, payment_status, proof_status)
      values ('${id}', '${no}', '${CUSTOMER}', 'card', 'color', 'single', 200, 1, 18000, 18000, 18000, 'card', 'single4', '${row.info}', '${row.status}', '${row.pay}', 'confirmed');`);
    return { id, no, job: jobOf(id) };
  };
  const review = (id) => {
    sql(`set role authenticated; set request.jwt.claim.sub = '${GUEST}'; insert into public.reviews (order_id, customer_id, rating, body, photo_card) values ('${id}', '${CUSTOMER}', 1, '별로예요', true);`);
    return sql(`select photo_card from public.reviews where order_id = '${id}'`) === 't';
  };
  const listed = (id, who = GUEST) => sql(`${asUser(who)} select o.card_picture from public.orders o where o.id = '${id}';`);

  /* 1) 받기 */
  const a = add();
  check('열쇠가 틀리면 막음', (await upload(a.job, undefined, undefined, 'wrong')).status === 401);
  check('뒷면·다른 크기·PNG 아님·큰 그림은 거절', (await Promise.all([upload(a.job, undefined, 'back'), upload(a.job, png(1080, 600)), upload(a.job, Buffer.from('{}')), upload(a.job, Buffer.alloc(4 * 1024 * 1024 + 1))])).every((r) => r.status === 400 || r.status === 413));
  check('시안 만들기 작업이나 없는 작업은 409', (await upload(jobOf(add().id, 'claimed', 'make_previews'))).status === 409 && (await upload(randomUUID())).status === 409);
  check('거절한 그림은 R2에 안 남음', (await bucket.list()).objects.length === 0);
  check('앞면을 받음', (await upload(a.job)).status === 200 && (await stored(a.no)).length === 1);
  await upload(a.job, png(800, 445, 7));
  check('같은 작업이 또 올리면 새 그림만 남음', (await stored(a.no)).length === 1 && new Uint8Array(await (await bucket.get((await stored(a.no))[0])).arrayBuffer())[40] === 7);
  check('확정이 끝나기 전에는 아직 없음', listed(a.id) === 'f');
  const done = await ready(a.job);
  check('ready(card_images 포함)는 그대로 받음', done.status === 200 && done.body.count === 1, done);
  check('내 주문 목록에 있다고 나옴', listed(a.id) === 't');
  check('끝난 작업에는 못 올림', (await upload(a.job)).status === 409 && (await stored(a.no)).length === 1);

  /* 2) 주기 — 결제하고 후기를 쓴 본인만 */
  check('후기 전에는 그림을 안 줌', (await picture(a.id)).status === 404);
  check('손님이 표를 직접 읽지 못함', (() => { try { sql(`${asUser(GUEST)} select * from public.card_pictures;`); return false; } catch { return true; } })());
  check('별 하나여도 받고 쓴 후기로 표시', review(a.id));
  const got = await picture(a.id);
  check('후기 뒤에는 10분짜리 받기 주소', got.status === 200 && got.body.url.includes('X-Amz-Signature') && got.body.url.includes('/card-'), got);
  check('남은 못 받고 남의 주문은 목록에도 안 보임', (await picture(a.id, OTHER)).status === 404 && listed(a.id, OTHER) === '');
  check('로그인 없이는 401', (await call('/card-picture', JSON.stringify({ orderId: a.id }), {})).status === 401);

  const unpaid = add({ pay: 'awaiting_deposit' });
  await upload(unpaid.job); await ready(unpaid.job);
  check('확정만 하고 결제 전이면 후기 표시도 그림도 없음', !review(unpaid.id) && (await picture(unpaid.id)).status === 404);
  const edit = add({ info: '{"fileUse":"edit"}' });
  await upload(edit.job); await ready(edit.job);
  sql(`insert into public.card_proof_logs (order_id, customer_id, kind, version, body) values ('${edit.id}', '${CUSTOMER}', 'revision', 1, '고쳐 주세요');`);
  check('정보만 바꾼 명함, 수정 요청이 있었어도 확정한 그림이라 줌', review(edit.id) && (await picture(edit.id)).status === 200);
  const none = add();
  await ready(none.job, { card_images: null });
  check('그림을 못 올린 확정은 그대로 끝나고 사진 명함은 없음', listed(none.id) === 'f' && !review(none.id) && (await picture(none.id)).status === 404);

  /* 3) 다시 확정 */
  const next = jobOf(a.id);
  check('다시 확정하면 새 그림이 올 때까지 옛 그림을 안 줌', listed(a.id) === 'f' && (await picture(a.id)).status === 404);
  await upload(next, png(800, 445, 9)); await ready(next);
  check('새 그림으로 바뀌고 옛 그림은 지움', (await picture(a.id)).status === 200 && (await stored(a.no)).length === 1);
  sql(`update public.orders set status = 'canceled' where id = '${unpaid.id}';`);
  check('취소한 주문의 작업에는 못 올리고 남기지 않음', (await upload(jobOf(unpaid.id))).status === 400 && (await stored(unpaid.no)).length === 1);

  /* 4) 지우기 */
  await night();
  check('기간이 안 끝난 그림은 그대로', (await stored(a.no)).length === 1 && (await stored(edit.no)).length === 1);
  sql(`update public.orders set pdf_purge_at = now() - interval '1 day' where id = '${edit.id}';`);
  await night();
  check('파일 보관 기간이 끝나면 R2와 표에서 지움', (await stored(edit.no)).length === 0 && listed(edit.id) === 'f' && (await stored(a.no)).length === 1);
  sql(`update public.customers set deleted_at = now() where id = '${CUSTOMER}';`);
  check('탈퇴하면 바로 안 주고', (await picture(a.id)).status === 404);
  await night();
  check('모두 지움', (await stored(a.no)).length === 0 && sql('select count(*) from public.card_pictures') === '0');
} finally {
  await mf?.dispose();
  rmSync(folder, { recursive: true, force: true });
  psql('postgres', `drop database if exists ${DB} with (force);`);
}
console.log(failed ? `${failed}개 실패` : '모두 통과');
process.exitCode = failed ? 1 : 0;
