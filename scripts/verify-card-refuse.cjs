// 받지 않는 명함 안내 — 사용: npm run build && npx vite preview --port 4175 후 node scripts/verify-card-refuse.cjs [BASE] (그림 저장: SHOT=폴더)
const { chromium } = require('playwright');
const { buildSync } = require('esbuild');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const T = (id) => `[data-testid=${id}]`;
let bad = 0;
const ok = (label, pass, extra = '') => { console.log(`${pass ? 'PASS' : 'FAIL'} ${label} ${pass ? '' : extra}`); if (!pass) bad += 1; };
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'refuse-'));
buildSync({ entryPoints: [path.join(__dirname, '../src/config/refuse.ts')], outfile: path.join(work, 'refuse.cjs'), format: 'cjs', bundle: true, platform: 'node' });
const { refusedCard } = require(path.join(work, 'refuse.cjs'));
const caught = ['대부업', '일수', '일수 대출', '유흥주점', '스포츠 마사지', '룸살롱', '중고차 매매', '폐차장', '철거'].filter((text) => !refusedCard(text, ''));
ok('받지 않는 업종을 알아봄', caught.length === 0 && refusedCard('', '가온대부') === '대부업·일수', caught.join());
const wrong = ['대리운전', '이사', '용달', '미용실', '네일', '부동산', '자동차 정비', '세차', '건설', '술집', '횟집', ''].filter((text) => refusedCard(text, ''));
ok('받는 업종은 걸리지 않음', wrong.length === 0 && ['대부도 횟집', '김일수 건축', '안나 헤어'].every((name) => !refusedCard('', name)), wrong.join());

async function screen(browser, U, width) {
  const phone = width < 1024;
  const context = await browser.newContext({ viewport: { width, height: phone ? 740 : 900 }, hasTouch: phone, isMobile: phone, deviceScaleFactor: 2 });
  await context.addInitScript(() => localStorage.setItem('copybox.notice.dismissUntil', String(Date.now() + 9e9)));
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on('pageerror', (error) => ok(`[${width}] 화면 오류 ${error}`, false));
  const until = async (id) => { while (phone && !(await page.isVisible(T(id)))) { await page.click(T('step-next')); await page.waitForTimeout(250); } };
  await page.goto(`${U}#/card`);
  await page.waitForSelector(T('card-refuse'));
  ok(`[${width}] 첫 화면에 받지 않는 업종과 환불 안내`, /대부업.*유흥.*환불/s.test(await page.innerText(T('card-refuse'))) && (await page.locator(T('card-refuse-found')).count()) === 0);
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/refuse-first-${width}.png`, fullPage: phone });
  await until('card-info-industry');
  await page.fill(T('card-info-industry'), '일수 대출');
  await page.waitForSelector(T('card-refuse-found'), { state: 'attached' });
  await page.locator(T('card-refuse-found')).evaluate((node) => { for (let at = node.parentElement; at; at = at.parentElement) at.classList.remove('max-lg:hidden'); });
  ok(`[${width}] 걸리는 업종을 적으면 결제 전에 한 번 더`, (await page.innerText(T('card-refuse-found'))).includes('대부업·일수 명함은 만들지 않아요'));
  if (process.env.SHOT) await page.locator(T('card-refuse-found')).screenshot({ path: `${process.env.SHOT}/refuse-found-${width}.png` });
  await page.fill(T('card-info-industry'), '이사');
  ok(`[${width}] 받는 업종으로 고치면 사라짐`, (await page.locator(T('card-refuse-found')).count()) === 0);
  ok(`[${width}] 옆으로 넘치지 않음`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.goto(`${U}#/terms`);
  await page.waitForFunction(() => document.body.innerText.includes('명함은 다음 업종의 주문을 받지 않습니다'));
  ok(`[${width}] 이용약관에도 있음`, true);
  await context.close();
}

(async () => {
  const browser = await chromium.launch();
  const U = process.argv[2] ?? 'http://127.0.0.1:4175/';
  await Promise.all([360, 1280].map((width) => screen(browser, U, width)));
  await browser.close();
  fs.rmSync(work, { recursive: true, force: true });
  process.exitCode = bad ? 1 : 0;
})().catch((error) => { console.error('FAIL', error); process.exit(1); });
