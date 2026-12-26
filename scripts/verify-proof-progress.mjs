// 시안 진행 상태 — 화면 문구·게이지 계산과 Worker 주소. 사용: node scripts/verify-proof-progress.mjs (worker 에서 npm install 먼저)
import { buildSync } from 'esbuild';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'progress-'));
const load = async (entry, name) => {
  const outfile = join(dir, name);
  buildSync({ entryPoints: [join(root, entry)], outfile, format: 'esm', bundle: true, platform: 'neutral', mainFields: ['module', 'main'], logLevel: 'error' });
  return import(pathToFileURL(outfile).href);
};
let fail = 0;
const ok = (label, cond, detail) => { console.log(`${cond ? 'PASS' : 'FAIL'} ${label}${cond ? '' : ` ${JSON.stringify(detail)}`}`); if (!cond) fail += 1; };

const { proofProgressView } = await load('src/lib/proof-progress.ts', 'view.mjs');
const day = new Date('2026-12-26T03:00:00Z'); // 한국 낮 12시
const night = new Date('2026-12-26T13:00:00Z'); // 한국 밤 10시
const base = { jobId: 'j', status: 'claimed', step: null, n: null, total: null, etaSec: null, ageSec: 0, ahead: 0 };
const view = (patch, trade = '', now = day) => proofProgressView({ ...base, ...patch }, trade, now);

ok('앞에 손님이 있으면 그 말만', JSON.stringify(view({ status: 'queued', ahead: 2 }).phrases) === '["앞에 두 분 계세요."]' && view({ status: 'queued', ahead: 2 }).percent === null);
ok('사람 수 세는 말', [1, 3, 10, 12].map((ahead) => view({ status: 'queued', ahead }).phrases[0]).join() === '앞에 한 분 계세요.,앞에 세 분 계세요.,앞에 열 분 계세요.,앞에 12분 계세요.');
ok('만드는 시간이 아니면 여는 시간', /오전 9시에/.test(view({ status: 'queued', ahead: 2 }, '', night).phrases[0]));
ok('여닫는 때', [['2026-12-25T23:59:59Z', true], ['2026-12-26T00:00:00Z', false], ['2026-12-26T11:59:59Z', false], ['2026-12-26T12:00:00Z', true]].every(([at, closed]) => /오전 9시에/.test(view({ status: 'queued' }, '', new Date(at)).phrases[0]) === closed));
ok('업종을 넣은 말', view({ step: 'plan', etaSec: 50 }, '카페').phrases[0] === '카페에 어울리는 색을 고르고 있어요.');
const draw = view({ step: 'draw', n: 2, total: 3, etaSec: 22, ageSec: 1 });
ok('그리는 중 — 몇 번째와 남은 시간(5초 단위)', draw.phrases[0] === '두 번째 배경을 그리고 있어요.' && draw.eta === '약 25초 남았어요' && draw.stage === 1, draw);
ok('1분이 넘으면 분으로', view({ step: 'plan', etaSec: 118 }).eta === '약 2분 남았어요' && view({ step: 'plan', etaSec: 95 }).eta === '약 1분 35초 남았어요');
ok('남은 시간을 모르거나 기다리는 중이면 숫자 없음', view({ step: 'plan' }).eta === null && view({ step: 'wait', etaSec: 10 }).eta === null);
ok('어림보다 오래 걸리면 솔직하게', /조금 더 걸리고/.test(view({ step: 'finish', n: 1, total: 3, etaSec: 5, ageSec: 9 }).phrases[0]));
ok('90초 소식이 없으면 바뀜', /확인하고 있어요/.test(view({ step: 'draw', n: 1, total: 3, etaSec: 300, ageSec: 91 }).phrases[0]) && !/확인하고/.test(view({ step: 'draw', n: 1, total: 3, etaSec: 300, ageSec: 90 }).phrases[0]));
ok('소식이 아직 없어도 만드는 중', view({}).kind === 'making' && view({}).percent > 0);
ok('다 되면 매장 확인', /다 만들었어요/.test(view({ status: 'done' }).phrases[0]) && view({ status: 'done' }).percent === null);
ok('실패는 겁주지 않고 매장 확인', view({ status: 'failed' }).kind === 'check');
let last = 0;
let rising = true;
for (const total of [1, 3, 4, 12]) {
  last = 0;
  for (const [step, n] of [['received'], ['plan'], ...Array.from({ length: total }, (_, i) => ['draw', i + 1]), ...Array.from({ length: total }, (_, i) => ['finish', i + 1])]) {
    for (const ageSec of [0, 1, 5, 30, 500]) {
      const { percent } = view({ step, n: n ?? null, total: n ? total : null, ageSec });
      if (percent < last || percent > 95) rising = false;
      last = percent;
    }
  }
}
ok('게이지는 뒤로 안 가고 95%를 안 넘음', rising && last > 90, last);
ok('이상한 숫자가 와도 0~95', [[0, 3], [9, 3], [null, 3], [2, null]].every(([n, total]) => { const p = view({ step: 'draw', n, total }).percent; return p >= 0 && p <= 95; }));

/* Worker — DB 대신 가짜 응답으로 주소 하나를 끝까지 부릅니다. */
const worker = (await load('worker/src/index.ts', 'worker.mjs')).default;
const KEY = 'k'.repeat(24);
const env = { PC_API_KEY: KEY, SUPABASE_URL: 'http://db.test', SUPABASE_ANON_KEY: 'a', SUPABASE_SERVICE_ROLE_KEY: 's', ALLOWED_ORIGINS: 'http://x' };
const calls = [];
globalThis.fetch = async (url, init) => { calls.push({ url: String(url), body: JSON.parse(init.body) }); return Response.json(false); };
const post = (body, key = KEY) => worker.fetch(new Request('http://w/pc/jobs/progress', { method: 'POST', headers: { 'X-PC-Key': key }, body: JSON.stringify(body) }), env, { waitUntil() {} });
const good = { job_id: '11111111-2222-3333-4444-555555555555', order_number: 'CB-261226-000001', seq: 4, step: 'draw', n: 2, total: 3, eta_sec: 20 };
const answer = await post({ ...good, name: '홍길동', image: 'x' });
ok('받으면 ok (DB가 버린 것도)', answer.status === 200 && (await answer.json()).ok === true);
ok('정해진 칸만 DB로', calls.length === 1 && calls[0].url.endsWith('/rpc/copybox_pc_set_progress') && JSON.stringify(calls[0].body) === '{"p_job_id":"11111111-2222-3333-4444-555555555555","p_order_number":"CB-261226-000001","p_seq":4,"p_step":"draw","p_n":2,"p_total":3,"p_eta":20}', calls);
ok('열쇠가 틀리면 401', (await post(good, 'x'.repeat(24))).status === 401);
const statuses = [];
for (const patch of [{ step: 'done' }, { seq: '4' }, { seq: -1 }, { job_id: 'x' }, { order_number: '' }]) statuses.push((await post({ ...good, ...patch })).status);
ok('모양이 틀리면 400, DB는 안 부름', statuses.every((status) => status === 400) && calls.length === 1, statuses);
await post({ ...good, step: 'received', n: null, total: null, eta_sec: null });
ok('received는 숫자 없이', JSON.stringify([calls[1].body.p_n, calls[1].body.p_total, calls[1].body.p_eta]) === '[null,null,null]');

/* 실패 이유(code)마다 부르는 함수 */
const failWith = async (code, released) => {
  const names = [];
  globalThis.fetch = async (url) => { names.push(String(url).split('/rpc/')[1]); return Response.json(released); };
  const reply = await worker.fetch(new Request('http://w/pc/jobs/fail', { method: 'POST', headers: { 'X-PC-Key': KEY }, body: JSON.stringify({ job_id: good.job_id, reason: '시험', code }) }), env, { waitUntil() {} });
  return `${names.join()} ${JSON.stringify(await reply.json())}`;
};
const fails = [await failWith('paper', true), await failWith('paper', false), await failWith('paper_unknown', false), await failWith(undefined, false)];
ok('용지와 안 맞으면 확정 풀기, 못 풀면 보통 실패', fails[0] === 'copybox_pc_paper_mismatch {"ok":true,"repick":true}' && fails[1] === 'copybox_pc_paper_mismatch,copybox_pc_fail_job {"ok":true}', fails);
ok('모르는 용지는 멈추기, code가 없으면 보통 실패', fails[2] === 'copybox_pc_stop_job {"ok":true}' && fails[3] === 'copybox_pc_fail_job {"ok":true}', fails);

console.log(fail ? `실패 ${fail}` : '모두 통과');
process.exit(fail ? 1 : 0);
