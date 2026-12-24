// 파일 저작권 확인(데모) — 사용: npm run build && npx vite preview 후 node scripts/verify-copyright.cjs [주소] [캡처 폴더]

const { chromium } = require('playwright');
const PDF = `${__dirname}/sample-6p.pdf`;
const T = (id) => `[data-testid=${id}]`;
const ok = (label, cond) => {
  console.log(cond ? 'PASS' : 'FAIL', label);
  if (!cond) process.exitCode = 1;
};
(async () => {
  const U = process.argv[2] || 'http://127.0.0.1:4175/';
  const shots = process.argv[3];
  const browser = await chromium.launch();
  async function open(options, path) {
    const ctx = await browser.newContext(options);
    await ctx.route('https://js.tosspayments.com/**', (route) => route.abort());
    const p = await ctx.newPage();
    p.setDefaultTimeout(6000);
    p.on('pageerror', (e) => ok(String(e), false));
    await p.addInitScript(() => localStorage.setItem('copybox.notice.dismissUntil', String(Date.now() + 9e9)));
    await p.goto(U + path);
    await p.locator(T('copyright-field')).waitFor({ state: 'attached' });
    return p;
  }
  const phone = { viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
  const fillOrder = async (p) => {
    await p.fill(T('order-name'), '홍길동');
    await p.fill(T('order-phone'), '01012345678');
    await p.fill(T('order-email'), 'hong@example.com');
    if (await p.isVisible(T('order-address'))) await p.fill(T('order-address'), '서울');
    await p.click(T('order-agree'));
    await p.click(T('order-refund-agree'));
  };

  for (const route of ['#/a4', '#/ink']) {
    const p = await open(phone, route);
    ok(`${route} 미리 체크하지 않음`, !(await p.isChecked(T('copyright-agree'))));
    await p.click(T('step-next'));
    ok(`${route} 파일 없으면 그냥 넘어감`, p.url().endsWith('step=2'));
    await p.goBack();
    await p.setInputFiles(T('body-file-input'), PDF);
    await p.waitForSelector(T('body-file-row'));
    await p.click(T('step-next'));
    await p.locator(T('copyright-error')).waitFor();
    await p.waitForTimeout(700);
    ok(`${route} 체크 없으면 못 넘어감`, !p.url().includes('step='));
    if (shots) await p.screenshot({ path: `${shots}/copy-${route.slice(2)}-warn.png` });
    await p.check(T('copyright-agree'));
    ok(`${route} 체크하면 안내 사라짐`, (await p.locator(T('copyright-error')).count()) === 0);
    if (shots) await p.screenshot({ path: `${shots}/copy-${route.slice(2)}-ok.png` });
    await p.click(T('body-remove'));
    await p.waitForTimeout(200);
    ok(`${route} 파일을 빼면 체크 풀림`, !(await p.isChecked(T('copyright-agree'))));
    // 주소로 단계를 건너뛰어도 주문은 막힙니다.
    await p.setInputFiles(T('body-file-input'), PDF);
    await p.waitForSelector(T('body-file-row'));
    await p.evaluate((h) => { location.hash = `${h}?step=4`; }, route);
    await p.locator(T('order-name')).waitFor();
    await fillOrder(p);
    await p.click(T('submit-order'));
    ok(`${route} 주문서에서도 막힘`, (await p.isVisible(T('missing-file'))) && !(await p.isVisible(T('payment-step'))));
    await p.click(T('missing-file'));
    await p.locator(T('copyright-error')).waitFor();
    await p.waitForTimeout(700);
    await p.check(T('copyright-agree'));
    await p.evaluate((h) => { location.hash = `${h}?step=4`; }, route);
    await p.click(T('submit-order'));
    await p.click(T('confirm-payment'));
    await p.waitForSelector(T('receipt'));
    ok(`${route} 체크 뒤 주문됨`, true);
  }

  const card = await open(phone, '#/card');
  await card.click(T('step-next'));
  await card.click(T('step-next'));
  if (shots) {
    await card.locator(T('copyright-field')).scrollIntoViewIfNeeded();
    await card.evaluate(() => window.scrollBy(0, 160));
    await card.waitForTimeout(300);
    await card.screenshot({ path: `${shots}/copy-card.png` });
  }
  await card.setInputFiles(T('card-ai-logo-album'), { name: 'logo.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') });
  await card.waitForSelector(T('card-ai-logo-preview'));
  await card.click(T('step-next'));
  await card.locator(T('copyright-error')).waitFor();
  ok('명함 로고만 올려도 체크 필요', card.url().endsWith('step=3'));
  await card.check(T('copyright-agree'));
  await card.click(T('step-next'));
  ok('명함 체크 뒤 넘어감', card.url().endsWith('step=4'));

  const pc = await open({ viewport: { width: 1280, height: 900 } }, '#/a4');
  await pc.setInputFiles(T('body-file-input'), PDF);
  await pc.waitForSelector(T('body-file-row'));
  await fillOrder(pc);
  await pc.click(T('submit-order'));
  ok('PC 주문서에서 막힘', await pc.isVisible(T('missing-file')));
  await pc.click(T('missing-file'));
  await pc.waitForTimeout(1200);
  ok('PC 체크 칸으로 이동', await pc.locator(T('copyright-agree')).evaluate((el) => { const r = el.getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight; }));
  await browser.close();
})();
