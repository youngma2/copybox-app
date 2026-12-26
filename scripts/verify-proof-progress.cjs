// 시안을 기다리는 화면(게이지·문구) — 사용: npm run build && npx vite preview --port 4175 후 node scripts/verify-proof-progress.cjs [주소] [--mobile] [--shots=폴더]
const { chromium } = require('playwright');

(async () => {
  const BASE = process.argv.slice(2).find((arg) => /^https?:/.test(arg)) || 'http://127.0.0.1:4175/';
  const MOBILE = process.argv.includes('--mobile');
  const SHOTS = process.argv.find((arg) => arg.startsWith('--shots='))?.slice(8);
  let fail = 0;
  const ok = (label, cond, detail = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${label}${cond ? '' : ` ${detail}`}`); if (!cond) fail += 1; };
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: MOBILE ? { width: 390, height: 844 } : { width: 1280, height: 900 }, isMobile: MOBILE, hasTouch: MOBILE, deviceScaleFactor: SHOTS ? 2 : 1 });
  await ctx.route('https://js.tosspayments.com/**', (route) => route.abort());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.clock.install();
  await page.goto(`${BASE}#/card`, { waitUntil: 'networkidle' });
  await page.clock.runFor(1500);
  const close = page.locator('[data-testid=notice-close]');
  if (await close.count()) await close.first().click();
  const next = async (n = 1) => { if (MOBILE) for (let i = 0; i < n; i += 1) { await page.click('[data-testid=step-next]'); await page.clock.runFor(300); } };
  await next();
  await page.fill('[data-testid=card-info-name]', '홍길동');
  await page.fill('[data-testid=card-info-phone]', '010-1111-2222');
  await page.fill('[data-testid=card-info-industry]', '카페');
  await next(3);
  await page.fill('[data-testid=order-name]', '홍길동');
  await page.fill('[data-testid=order-phone]', '01012345678');
  await page.fill('[data-testid=order-email]', 'hong@example.com');
  await page.fill('[data-testid=order-address]', '경기도 고양시 일산동구 중앙로 1');
  await page.click('[data-testid=order-agree]');
  await page.click('[data-testid=order-refund-agree]');
  await page.click('[data-testid=submit-order]');
  await page.click('[data-testid=confirm-payment]');
  const no = (await page.locator('[data-testid=receipt-order-no]').innerText()).trim();
  await page.goto(`${BASE}#/history?order=${no}`);
  const box = page.locator(`[data-testid=card-proof-waiting-${no}]`);
  await box.locator('[data-testid=proof-progress]').waitFor();
  const percent = async () => Number((await box.locator('[data-testid=proof-progress-percent]').innerText()).replace('%', ''));
  const words = () => box.locator('[data-testid=proof-progress-text]').innerText();

  const seen = [];
  let last = 0;
  let rising = true;
  let spoken = await box.locator('[role=status]').textContent();
  let changes = 0;
  for (let sec = 0; sec < 120 && (await box.locator('[data-testid=proof-progress]').getAttribute('data-kind')) === 'making'; sec += 1) {
    const value = await percent();
    if (value < last || value > 95) rising = false;
    last = value;
    const text = await words();
    if (!seen.includes(text)) {
      seen.push(text);
      if (SHOTS && /어울리는 색|두 번째/.test(text)) { await page.clock.runFor(1200); await page.waitForTimeout(1100); await box.screenshot({ path: `${SHOTS}/${MOBILE ? 'm' : 'pc'}-${seen.length}.png` }); }
    }
    const now = await box.locator('[role=status]').textContent();
    if (now !== spoken) { spoken = now; changes += 1; }
    await page.clock.runFor(1000);
  }
  ok('업종을 넣은 문구', seen.some((text) => text === '카페에 어울리는 색을 고르고 있어요.'), seen.join('|'));
  ok('같은 단계에서 문구가 바뀜', seen.includes('글꼴도 몇 가지 대 보는 중이에요.'), seen.join('|'));
  ok('그리는 중과 마무리 문구', seen.some((text) => /번째 배경을 그리고/.test(text)) && seen.some((text) => /글자를 얹고/.test(text)), seen.join('|'));
  ok('게이지는 뒤로 안 가고 95%까지만', rising && last > 85, last);
  ok('소리로 읽는 말은 단계가 바뀔 때만', changes <= 4, changes);
  ok('다 되면 매장 확인 안내', /다 만들었어요/.test(await words()));
  ok('확인 전 시안은 안 보임', (await page.locator(`[data-testid=ai-variants-${no}]`).count()) === 0);
  ok('가로로 안 밀림', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  if (SHOTS) await box.screenshot({ path: `${SHOTS}/${MOBILE ? 'm' : 'pc'}-done.png` });
  await page.reload();
  await box.locator('[data-testid=proof-progress]').waitFor();
  ok('새로 고쳐도 그대로', /다 만들었어요/.test(await words()));
  ok('화면 오류 없음', errors.length === 0, errors.join('|'));
  await browser.close();
  console.log(fail ? `실패 ${fail}` : '모두 통과');
  process.exit(fail ? 1 : 0);
})();
