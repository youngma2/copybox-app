// 명함 템플릿 순위 — 많이 고른 템플릿이 앞에, 관리 화면의 횟수. 사용: npm run build && npx vite preview --port 4175 후 node scripts/verify-template-rank.cjs [BASE] (그림 저장: SHOT=폴더)
// Worker 가 세는 것은 node 안의 SQLite 로 봅니다(Cloudflare 계정·설치 필요 없음).
const { chromium } = require('playwright');
const { buildSync } = require('esbuild');
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const T = (id) => `[data-testid=${id}]`;
const ROOT = path.join(__dirname, '..');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'template-rank-'));
const LOCAL = 'copybox.demo.logo-picks';
let bad = 0;
const ok = (label, pass, extra = '') => { console.log(`${pass ? 'PASS' : 'FAIL'} ${label} ${pass ? '' : extra}`); if (!pass) bad += 1; };
const bundle = (file, format = 'cjs') => {
  const outfile = path.join(work, `${path.basename(file, '.ts')}.${format === 'cjs' ? 'cjs' : 'mjs'}`);
  buildSync({ entryPoints: [path.join(ROOT, file)], outfile, format, bundle: true, platform: 'node', external: ['cloudflare:*'], define: { 'import.meta.env': '{"BASE_URL":"/"}' }, loader: { '.woff': 'empty', '.woff2': 'empty' } });
  return outfile;
};

function order() {
  const { GALLERY, galleryFor } = require(bundle('src/lib/card-gallery.ts'));
  const all = GALLERY.map((row) => row.id);
  const ids = (trade, picks = {}, bare = false) => galleryFor(trade, Object.fromEntries(Object.entries(picks).map(([id, row]) => [`template-${id}`, row])), bare).map((row) => row.id);
  const same = Object.fromEntries(all.map((id) => [id, [100, 5, 0]]));
  const trades = [null, 'hair', 'bakery', 'law', 'build'];
  ok('기록이 없으면 우리가 정한 차례', ids('hair').slice(0, 2).join() === 'sign,arch' && ids(null)[0] === 'slant', ids('hair').join());
  const light = (id) => GALLERY.some((row) => row.id === id && (row.quiet || row.calls));
  ok('색을 빼는 용지는 업종에 맞는 것 안에서 색이 적은 디자인이 먼저', ids('hair', {}, true).slice(0, 2).join() === 'arch,sign' && ids(null, {}, true).slice(0, 4).every(light), ids(null, {}, true).join());
  ok('어떤 기록이어도 빠지거나 두 번 나오지 않음', trades.every((trade) => [{}, same, { wave: [3, 1, 1] }].every((picks) => ids(trade, picks).slice().sort().join() === all.slice().sort().join())));
  ok('업종에 맞는 것 안에서 많이 고른 것이 첫 칸', ids('hair', { ...same, sign: [100, 30, 0] })[0] === 'sign');
  ok('주문까지 한 것이 고르기만 한 것보다 앞', ids(null, { ...same, wave: [100, 20, 0], slant: [100, 12, 10] })[0] === 'slant');
  ok('다른 업종용은 많이 골라도 맞는 것보다 뒤', ids('hair', { ...same, blueprint: [100, 90, 90] }).indexOf('blueprint') >= 6);
  ok('업종을 모르면 많이 고른 것부터', ids(null, { ...same, blueprint: [100, 90, 90] })[0] === 'blueprint');
  ok('한 번 보여 한 번 고른 것이 바로 1등이 되지 않음', ids(null, { ...same, wave: [1, 1, 0], slant: [100, 30, 0] })[0] === 'slant');
  ok('처음 보이는 여섯 가운데 하나는 덜 보인 것', ids(null, { ...same, talldoor: [0, 0, 0], wave: [500, 0, 0] })[5] === 'talldoor' || ids(null, { ...same, talldoor: [0, 0, 0] }).slice(0, 6).includes('talldoor'));
  return all;
}

async function worker(all) {
  const sqlite = new DatabaseSync(':memory:');
  for (const file of ['drop-schema.sql', 'logo-schema.sql']) sqlite.exec(fs.readFileSync(path.join(ROOT, 'worker', file), 'utf8'));
  const statement = (query, values = []) => ({
    bind: (...next) => statement(query, next),
    first: async () => sqlite.prepare(query).get(...values) ?? null,
    all: async () => ({ results: sqlite.prepare(query).all(...values) }),
    run: async () => ({ meta: { changes: Number(sqlite.prepare(query).run(...values).changes) } }),
  });
  let listReads = 0;
  const env = {
    DROP_DB: { prepare: (query) => statement(query), batch: (rows) => Promise.all(rows.map((row) => row.run())) },
    BUCKET: { get: async () => { listReads += 1; return { json: async () => ['cafe-line-4'] }; } },
    SUPABASE_SERVICE_ROLE_KEY: 'test',
  };
  const { countLogoPicks, readLogoPicks } = await import(bundle('worker/src/logo-picks.ts', 'esm'));
  const count = (kind, plates, ip = '203.0.113.7') => countLogoPicks(new Request('https://files.example/logo-library/count', { method: 'POST', headers: { 'CF-Connecting-IP': ip }, body: JSON.stringify({ kind, plates }) }), env);
  const names = all.map((id) => `template-${id}`);
  // 앱처럼 12개씩 나눠 보냄
  for (let from = 0; from < names.length; from += 12) await count('seen', names.slice(from, from + 12));
  ok('[Worker] 앱의 템플릿을 모두 셈(목록이 같음), 로고 목록은 안 읽음', Object.keys(await readLogoPicks(env)).sort().join() === names.slice().sort().join() && listReads === 0, JSON.stringify(await readLogoPicks(env)));
  await count('picked', [names[0], 'template-없는것', 'template-constructor', 'cafe-line-4', 'arch', 7]);
  const rows = await readLogoPicks(env);
  ok('[Worker] 로고와 함께 세고, 없는 이름은 안 셈', Object.keys(rows).length === names.length + 1 && rows['cafe-line-4'][1] === 1 && rows[names[0]].join() === '1,1,0', JSON.stringify(rows));
  await count('picked', [names[0]]);
  await count('picked', [names[0]], '203.0.113.8');
  ok('[Worker] 같은 사람은 하루 한 번, 다른 사람은 더함', (await readLogoPicks(env))[names[0]][1] === 2);
  sqlite.close();
}

async function screen(browser, U, width, total) {
  const phone = width < 1024;
  const tag = `[${width}]`;
  const context = await browser.newContext({ viewport: { width, height: phone ? 740 : 900 }, hasTouch: phone, isMobile: phone, deviceScaleFactor: process.env.SHOT ? 2 : 1 });
  await context.addInitScript(() => localStorage.setItem('copybox.notice.dismissUntil', String(Date.now() + 9e9)));
  await context.route('https://js.tosspayments.com/**', (route) => route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on('pageerror', (error) => ok(`${tag} 화면 오류 ${error}`, false));
  const picks = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '{}'), LOCAL);
  const shown = () => page.locator('[data-testid^=card-gallery-][aria-pressed]').evaluateAll((rows) => rows.map((row) => row.dataset.testid.slice(13)));
  const next = async () => { await page.click(T('step-next')); await page.waitForTimeout(250); };
  const until = async (id) => { while (phone && !(await page.isVisible(T(id)))) await next(); };
  const open = async () => {
    await page.goto(`${U}#/card`);
    await page.reload();
    await until('card-make-template');
    await page.click(T('card-make-template'));
    await page.waitForSelector(T('card-gallery'), { state: 'attached' });
  };

  await open();
  await page.waitForTimeout(400);
  if (phone) ok(`${tag} 템플릿 칸에 오기 전에는 본 것으로 안 셈`, Object.keys(await picks()).length === 0, JSON.stringify(await picks()));
  await until('card-info-company');
  for (const [key, value] of Object.entries({ name: '김하늘', company: '하늘헤어', industry: '미용실', phone: '010-1234-5678' })) await page.fill(T(`card-info-${key}`), value);
  await until('card-gallery');
  await page.locator(T('card-gallery-more')).scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  const seen = await picks();
  ok(`${tag} 보인 템플릿을 한 번씩 셈, 손님 정보 없음`, Object.keys(seen).length >= 4 && Object.entries(seen).every(([id, row]) => id.startsWith('template-') && row.join() === '1,0,0') && !JSON.stringify(seen).includes('하늘'), JSON.stringify(seen));
  await page.click(T('card-gallery-sign'));
  await page.waitForSelector(T('card-gallery-picked'));
  await page.click(T('card-gallery-browse'));
  await page.click(T('card-gallery-sign'));
  ok(`${tag} 다시 눌러도 고른 것은 한 번`, (await picks())['template-sign'][1] === 1 && Object.values(await picks()).filter((row) => row[1] > 0).length === 1);
  await page.check(T('copyright-agree'));
  await until('order-name');
  for (const [id, value] of Object.entries({ name: '김하늘', phone: '01012345678', email: 'sky@example.com', address: '경기도 고양시 일산동구 중앙로 1234' })) await page.fill(T(`order-${id}`), value);
  for (const id of ['order-agree', 'order-refund-agree', 'submit-order']) await page.click(T(id));
  await page.waitForSelector(T('payment-step'));
  await page.click(T('confirm-payment'));
  await page.waitForSelector(T('receipt'));
  ok(`${tag} 주문하면 주문 수 하나`, (await picks())['template-sign'].slice(1).join() === '1,1', JSON.stringify(await picks()));

  // 많이 고른 기록이 쌓인 뒤 온 손님
  await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({ 'template-sign': [120, 41, 12], 'template-arch': [130, 22, 5], 'template-wave': [140, 38, 9], 'template-poster': [135, 12, 2], 'template-slant': [90, 9, 1], 'template-talldoor': [88, 14, 3], 'template-awning': [70, 15, 3], 'template-frame': [40, 6, 1] })), LOCAL);
  await open();
  await until('card-info-industry');
  await page.fill(T('card-info-company'), '하늘헤어');
  await page.fill(T('card-info-industry'), '미용실');
  await until('card-gallery');
  await page.locator(T('card-gallery-more')).scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  const now = await shown();
  ok(`${tag} 다음 손님에게는 많이 고른 것이 첫 칸`, now.length === 6 && now.slice(0, 4).join() === 'sign,arch,wave,talldoor', now.join());
  if (process.env.SHOT) { await page.waitForTimeout(600); await page.locator(T('card-gallery')).screenshot({ path: `${process.env.SHOT}/gallery-${width}.png` }); }

  await page.goto(`${U}#/admin`);
  await page.click(T('admin-tab-templates'));
  await page.waitForSelector(T('admin-templates'));
  const rows = await page.locator(`${T('admin-templates')} > li`).evaluateAll((list) => list.map((row) => [row.dataset.testid.slice(15), ...[...row.querySelectorAll('dd')].map((dd) => dd.textContent)].join(' ')));
  ok(`${tag} 관리 화면: 모든 템플릿, 많이 고른 것부터 본·고른·주문 수`, rows.length === total && rows[0] === 'sign 121 41 12' && rows[1] === 'wave 141 38 9' && rows.includes('seal 0 0 0'), rows.join(' / '));
  ok(`${tag} 관리 화면이 옆으로 넘치지 않음`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  if (process.env.SHOT) { await page.waitForTimeout(800); await page.locator(T('admin-templates')).screenshot({ path: `${process.env.SHOT}/admin-${width}.png` }); }
  await context.close();
}

(async () => {
  const all = order();
  const browser = await chromium.launch();
  try {
    const U = process.argv[2] ?? 'http://127.0.0.1:4175/';
    await Promise.all([worker(all), screen(browser, U, 360, all.length), screen(browser, U, 1280, all.length)]);
  } finally {
    await browser.close();
    fs.rmSync(work, { recursive: true, force: true });
  }
  console.log(bad ? `${bad}개 실패` : '모두 통과');
  process.exitCode = bad ? 1 : 0;
})();
