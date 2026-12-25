// 추천 로고 — 많이 고른 그림이 앞에. 사용: npm run build && npx vite preview --port 4175 후 node scripts/verify-logo-rank.cjs [BASE] (그림 저장: SHOT=폴더)
// Worker 가 세는 것은 진짜 D1(wrangler 로컬)로 봅니다. worker 에서 npm install 먼저.
const { chromium } = require('playwright');
const { buildSync } = require('esbuild');
const { spawn, execFile } = require('node:child_process');
const { promisify } = require('node:util');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const T = (id) => `[data-testid=${id}]`;
const ROOT = path.join(__dirname, '..');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'rank-'));

const LOOKS = ['badge', 'line', 'cute', 'block'];
const PLATES = [...['bakery', 'cafe'].flatMap((set) => LOOKS.flatMap((look) => [4, 5].map((no) => `${set}-${look}-${no}`))), 'mean-moon-badge-4', 'mean-star-line-4', 'mean-sun-cute-4'];
let bad = 0;
const ok = (label, pass, extra = '') => { console.log(`${pass ? 'PASS' : 'FAIL'} ${label} ${pass ? '' : extra}`); if (!pass) bad += 1; };

function order() {
  const out = path.join(work, 'rank.cjs');
  buildSync({ entryPoints: [path.join(ROOT, 'src/lib/logo-rank.ts')], outfile: out, format: 'cjs', bundle: true, platform: 'node', define: { 'import.meta.env': '{"BASE_URL":"/"}' } });
  const kept = {};
  globalThis.localStorage = { getItem: (key) => kept[key] ?? null, setItem: (key, value) => { kept[key] = value; } };
  const { recommend, pickPlate, countOrdered, resetCounted } = require(out);
  const [mine, other] = [new File(['a'], '로고.png'), new File(['a'], '로고.png')];
  pickPlate(mine, 'cafe-line-4');
  countOrdered([other]);
  const before = kept['copybox.demo.logo-picks'];
  countOrdered([mine]);
  countOrdered([mine]);
  resetCounted();
  countOrdered([mine]);
  ok('그 그림으로 주문까지 하면 한 번 더 셈, 다른 로고 주문은 안 셈', before === '{"cafe-line-4":[0,1,0]}' && kept['copybox.demo.logo-picks'] === '{"cafe-line-4":[0,1,1]}', JSON.stringify(kept));
  const all = PLATES.map((id) => { const [, set, look] = /^(.+)-([a-z]+)-\d+$/.exec(id); return { id, set, look }; });
  const ids = (trade, picks, name = '가온') => recommend(all, trade, picks, name).map((row) => row.id);
  const none = ids('bakery', {});
  ok('기록이 없으면 우리가 정한 차례, 느낌은 서로 다름', none[0] === 'bakery-badge-4' && none[1] === 'bakery-line-4' && none.length === 6 && new Set(none).size === 6 && new Set(none.slice(0, 4).map((id) => id.split('-')[1])).size === 4, none.join());
  const seen = Object.fromEntries(PLATES.map((id) => [id, [100, 5, 0]]));
  ok('많이 고른 그림이 맨 앞', ids('bakery', { ...seen, 'bakery-block-5': [100, 30, 0] })[0] === 'bakery-block-5');
  ok('주문까지 한 그림은 고르기만 한 그림보다 앞', ids('bakery', { ...seen, 'bakery-cute-4': [100, 12, 10], 'bakery-line-5': [100, 20, 0] })[0] === 'bakery-cute-4');
  ok('한 번 보여 한 번 뽑힌 그림이 바로 1등이 되지 않음', ids('bakery', { ...seen, 'bakery-block-5': [1, 1, 0], 'bakery-cute-5': [100, 30, 0] })[0] === 'bakery-cute-5');
  // 앞 네 자리에 늘 뽑힐 그림 넷을 두고, 덜 보인 둘이 같은 느낌이어도 뒤 두 자리에 나오는지
  const top = Object.fromEntries(['badge', 'line', 'cute', 'block'].map((look) => [`bakery-${look}-4`, [100, 40, 0]]));
  const late = ids('bakery', { ...seen, ...top, 'bakery-badge-5': [3, 0, 0], 'bakery-line-5': [9, 0, 0] });
  ok('마지막 두 자리는 가장 덜 보인 그림', late.slice(4).join() === 'bakery-badge-5,bakery-line-5' && late.slice(0, 4).every((id) => top[id]), late.join());
  ok('다른 업종 그림은 안 나옴', ids('cafe', { 'bakery-line-4': [10, 10, 10] }).every((id) => id.startsWith('cafe-')));
  ok('업종을 모르면 달·별 같은 그림', ids('', {}).every((id) => id.startsWith('mean-')) && ids('law', {}).length === 3);
  ok('그림이 모자라도 있는 만큼', recommend(all.slice(0, 1), 'bakery', {}, '가온').length === 1 && recommend([], 'bakery', {}, '가온').length === 0);
}

async function screen(browser, U) {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2 });
  await context.addInitScript(() => localStorage.setItem('copybox.notice.dismissUntil', String(Date.now() + 9e9)));
  await context.route('https://js.tosspayments.com/**', (route) => route.abort());
  const asked = [];
  await context.route('**/logo-library/*', (route) => {
    const file = route.request().url().split('/').at(-1);
    if (file === 'list.json') return route.fulfill({ json: PLATES });
    asked.push(file.replace('.png', ''));
    const no = PLATES.indexOf(file.replace('.png', ''));
    return route.fulfill({ contentType: 'image/svg+xml', body: `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1000"><rect width="1000" height="1000" rx="${no * 25}" fill="#000"/><circle cx="500" cy="500" r="${200 + no * 12}" fill="#606060"/><rect x="430" y="400" width="140" height="140" fill="#c0c0c0"/></svg>` });
  });
  const start = async () => {
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    page.on('pageerror', (error) => ok(`화면 오류 ${error}`, false));
    asked.length = 0;
    await page.goto(`${U}#/card`);
    await page.waitForSelector(T('card-info-company'), { state: 'attached' });
    const step = async (id) => { while (!(await page.isVisible(T(id)))) { await page.click(T('step-next')); await page.waitForTimeout(150); } };
    await step('card-info-company');
    await page.fill(T('card-info-company'), '가온 과자점');
    await step('logo-maker-open');
    await page.click(T('logo-maker-open'));
    await page.waitForSelector(T('logo-best-6'));
    await page.waitForSelector(T('logo-ai-ask'));
    return page;
  };
  const picks = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('copybox.demo.logo-picks')));
  let page = await start();
  const first = [...asked];
  ok('[로고 만들기]를 열면 추천 로고 6개가 맨 위에', first.length === 6 && first.every((id) => id.startsWith('bakery-')) && (await page.evaluate(() => document.querySelector('[data-testid=logo-best-1]').getBoundingClientRect().top < document.querySelector('[data-testid=logo-option-1]').getBoundingClientRect().top)), first.join());
  ok('추천은 AI 로고 횟수를 줄이지 않음', (await page.innerText(T('logo-ai'))).includes('2번 더 볼 수 있어요') && (await page.evaluate(() => sessionStorage.getItem('copybox.ai-uses'))) === null);
  ok('본 그림 여섯을 한 번씩만 셈, 손님 정보 없음', JSON.stringify(Object.values(await picks(page))) === JSON.stringify(Array(6).fill([1, 0, 0])) && !JSON.stringify(await picks(page)).includes('가온'));
  await page.selectOption(T('logo-maker-trade'), 'cafe');
  await page.waitForFunction(() => document.querySelectorAll('[data-testid^=logo-best-]').length >= 6);
  await page.waitForTimeout(600);
  ok('업종을 바꾸면 그 업종 추천', asked.slice(6).length === 6 && asked.slice(6).every((id) => id.startsWith('cafe-')), asked.join());
  await page.selectOption(T('logo-maker-trade'), 'bakery');
  await page.waitForTimeout(600);
  ok('돌아오면 앞의 추천 그대로, 다시 받지 않음', asked.length === 12);
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/best-0.png` });
  await page.click(T('logo-best-3'));
  ok('고르면 바로 아래에 글꼴·배치, 단추는 한 벌만', (await page.locator(T('logo-ai-beside')).count()) === 1 && (await page.isVisible(`${T('logo-best')} ${T('logo-ai-beside')}`)));
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/best-1.png` });
  ok('옆으로 넘치지 않음', await page.evaluate(() => { const box = document.querySelector('[data-testid=logo-maker] .overflow-y-auto'); return box.scrollWidth <= box.clientWidth; }));
  await page.click(T('logo-ai-ask'));
  await page.click(T('logo-wizard-auto'));
  await page.waitForSelector(T('logo-ai-option-3'));
  ok('더 보기에서 추천 그림이 또 나오지 않음', new Set(asked).size === asked.length && asked.length === 15, asked.join());
  await page.click(T('logo-maker-done'));
  await page.waitForSelector(T('card-ai-logo-preview'));
  ok('쓴 그림만 고른 것으로 셈', Object.entries(await picks(page)).filter(([, row]) => row[1] > 0).map(([id]) => id).join() === first[2], JSON.stringify(await picks(page)));
  await page.close();
  await context.addInitScript((id) => localStorage.setItem('copybox.demo.logo-picks', JSON.stringify({ [id]: [40, 30, 5] })), 'bakery-block-5');
  page = await start();
  ok('다음 손님에게는 많이 고른 그림이 첫 칸', asked[0] === 'bakery-block-5', asked.join());
  await context.close();
}

async function worker() {
  const cwd = path.join(ROOT, 'worker');
  const wrangler = path.join(cwd, 'node_modules/.bin/wrangler');
  const toml = fs.readFileSync(path.join(cwd, 'wrangler.toml'), 'utf8').replace('main = "src/index.ts"', `main = "${path.join(cwd, 'src/index.ts')}"`);
  fs.writeFileSync(path.join(work, 'wrangler.toml'), `${toml}\n[[d1_databases]]\nbinding = "DROP_DB"\ndatabase_name = "copybox-drop"\ndatabase_id = "local"\n`);
  fs.writeFileSync(path.join(work, 'list.json'), JSON.stringify(PLATES));
  const local = ['--config', path.join(work, 'wrangler.toml'), '--persist-to', path.join(work, 'state')];
  const run = async (...args) => (await promisify(execFile)(wrangler, args, { cwd, env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' } })).stdout;
  // 프록시 안내 같은 글이 앞에 붙을 수 있어 JSON 부터 읽습니다
  const sql = async (command) => { const out = await run('d1', 'execute', 'copybox-drop', '--local', ...local, '--json', '--command', command); return JSON.parse(out.slice(out.search(/^\[/m)))[0].results; };
  await run('d1', 'execute', 'copybox-drop', '--local', ...local, '--file', path.join(cwd, 'drop-schema.sql'));
  const server = spawn(wrangler, ['dev', ...local, '--port', '8798', '--ip', '127.0.0.1', '--var', 'SUPABASE_SERVICE_ROLE_KEY:test'], { cwd, detached: true, stdio: 'ignore', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } });
  const W = 'http://127.0.0.1:8798/logo-library';
  const get = async () => (await fetch(`${W}/picks.json`)).json();
  const count = (body) => fetch(`${W}/count`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(async (response) => { if (response.status >= 500) console.log(await response.text()); return response.status; });
  try {
    for (let tries = 0; tries < 60 && !(await fetch(`${W}/list.json`).catch(() => null)); tries += 1) await new Promise((done) => setTimeout(done, 500));
    ok('[Worker] 표를 아직 안 만들었어도 추천이 막히지 않음', JSON.stringify(await get()) === '{}');
    await run('d1', 'execute', 'copybox-drop', '--local', ...local, '--file', path.join(cwd, 'logo-schema.sql'));
    const bucket = /bucket_name = "([^"]+)"/.exec(toml)[1];
    await run('r2', 'object', 'put', `${bucket}/logo-library/list.json`, '--local', ...local, '--file', path.join(work, 'list.json'));
    const two = ['bakery-badge-4', 'bakery-line-4'];
    ok('[Worker] 세고', (await count({ kind: 'seen', plates: two })) === 200 && (await count({ kind: 'picked', plates: [two[0]] })) === 200 && (await count({ kind: 'ordered', plates: [two[0]] })) === 200);
    ok('[Worker] 읽음', JSON.stringify(await get()) === '{"bakery-badge-4":[1,1,1],"bakery-line-4":[1,0,0]}', JSON.stringify(await get()));
    for (let again = 0; again < 5; again += 1) await count({ kind: 'picked', plates: [two[0]] });
    ok('[Worker] 같은 사람이 여러 번 눌러도 하루 한 번', (await get())[two[0]][1] === 1);
    await count({ kind: 'picked', plates: ['없는-그림', 'bakery-badge-99', 7] });
    ok('[Worker] 없는 그림은 안 셈', Object.keys(await get()).length === 2);
    ok('[Worker] 틀린 요청은 거절', (await count({ kind: 'seen; drop', plates: two })) === 400 && (await count({ kind: 'seen', plates: [] })) === 400 && (await count({ kind: 'seen', plates: Array(13).fill(two[0]) })) === 400);
    const marks = await sql('select who, what from logo_marks');
    ok('[Worker] 접속 주소를 그대로 남기지 않음', marks.length === 4 && marks.every((row) => !/127\.0\.0\.1|::1/.test(row.who)), JSON.stringify(marks));
  } finally {
    try { process.kill(-server.pid); } catch { // 이미 꺼짐
    }
  }
}

(async () => {
  order();
  const browser = await chromium.launch();
  try {
    await Promise.all([screen(browser, process.argv[2] ?? 'http://127.0.0.1:4175/'), worker()]);
  } finally {
    await browser.close();
    fs.rmSync(work, { recursive: true, force: true });
  }
  console.log(bad ? `${bad}개 실패` : '모두 통과');
  process.exitCode = bad ? 1 : 0;
})();
