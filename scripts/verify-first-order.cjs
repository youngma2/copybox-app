// 첫 주문 할인 화면 확인 (시안 모드)
//   켠 화면: VITE_FIRST_ORDER_DEMO=1 npx vite build --outDir /tmp/first-on && npx vite preview --outDir /tmp/first-on --port 4176
//   끈 화면: npm run build && npx vite preview --port 4175
//   node scripts/verify-first-order.cjs [켠 주소] [끈 주소]
const { chromium } = require('playwright');
(async () => {
  const ON = process.argv[2] || 'http://127.0.0.1:4176/';
  const OFF = process.argv[3] || 'http://127.0.0.1:4175/';
  const T = (id) => `[data-testid=${id}]`;
  const ok = (label, cond, detail = '') => {
    console.log(`${cond ? 'PASS' : 'FAIL'} ${label}${cond ? '' : ` ${detail}`}`);
    if (!cond) process.exitCode = 1;
  };
  const browser = await chromium.launch();

  async function visit(base, route = 'print', width = 1280) {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    await context.route('https://js.tosspayments.com/**', (route) => route.abort()); // 진짜 결제창이 화면을 덮지 않게
    await context.addInitScript(() => localStorage.setItem('copybox.notice.dismissUntil', String(Date.now() + 9e9)));
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', (error) => ok(String(error), false));
    await page.goto(`${base}#/${route}`, { waitUntil: 'networkidle' });
    return page;
  }
  /** 6페이지 × 3부 + 크리스탈링 = 출력·제본비 8,400원 / 4부 = 11,200원 */
  async function choose(page, copies) {
    await page.setInputFiles(T('body-file-input'), `${__dirname}/sample-6p.pdf`);
    await page.check('[data-testid=copyright-agree]');
    await page.waitForSelector(T('body-file-row'));
    await page.click(T('binding-coil'));
    await page.fill(T('copies-input'), String(copies));
    await page.waitForTimeout(200);
  }
  const total = async (page) => Number(await page.getAttribute(T('total-amount'), 'data-total'));
  async function toPay(page, phone, address) {
    await page.fill(T('order-name'), '홍길동');
    await page.fill(T('order-phone'), phone);
    await page.fill(T('order-email'), 'hong@example.com');
    await page.fill(T('order-address'), address);
    await page.check(T('order-agree'), { force: true });
    await page.check(T('order-refund-agree'), { force: true });
    await page.click(T('submit-order'));
    await page.waitForSelector(T('payment-step'));
  }
  const discount = T('first-order-discount');
  const hint = T('first-order-hint');

  /* 끈 화면 */
  const off = await visit(OFF);
  await choose(off, 4);
  const full = await total(off);
  ok('꺼져 있으면 할인·안내 없음', !(await off.locator(discount).count()) && !(await off.locator(hint).count()));

  /* 켠 화면 */
  let page = await visit(ON);
  await choose(page, 3);
  ok('1만 원 미만이면 안내만', (await page.locator(hint).innerText()).includes('10,000원 이상') && !(await page.locator(discount).count()));
  await page.fill(T('copies-input'), '4');
  await page.waitForSelector(discount);
  ok('1만 원 넘으면 2,000원 할인', (await total(page)) === full - 2000, `${await total(page)} / ${full}`);
  await page.click(T('speed-eco'));
  ok('여유 제작 특가와 겹치지 않음', !(await page.locator(discount).count()) && (await page.locator(hint).innerText()).includes('함께 쓸 수 없어요'));
  await page.click(T('speed-normal'));
  await toPay(page, '01012345678', '시험시 시험로 1, 101동 202호');
  await page.click(T('confirm-payment'));
  await page.waitForSelector(T('receipt'));
  const receipt = await page.innerText(T('receipt'));
  ok('접수증에 첫 주문 할인', receipt.includes('첫 주문 할인') && !receipt.includes('여유 제작 특가 (') && Number((await page.innerText(T('receipt-total'))).replace(/\D/g, '')) === full - 2000);
  await page.click(T('tab-admin'));
  ok('관리 화면에 첫 주문 할인', (await page.locator(T('admin-order')).first().innerText()).includes('첫 주문 할인'));

  /* 주문한 손님은 다시 안 보이고, 로그아웃해 다른 사람처럼 와도 저장할 때 걸림 */
  await page.goto(`${ON}#/ink`);
  await page.reload({ waitUntil: 'networkidle' });
  ok('주문한 손님에겐 안 보임', !(await page.locator(hint).count()) && !(await page.locator(discount).count()));
  await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('copybox.v3.db'));
    localStorage.setItem('copybox.v3.db', JSON.stringify({ ...db, sessionCustomerId: null }));
  });
  const context = page.context();
  await page.close();
  page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', (error) => ok(String(error), false));
  await page.goto(`${ON}#/print`, { waitUntil: 'networkidle' });
  await choose(page, 4);
  ok('새 손님처럼 오면 할인 보임', (await total(page)) === full - 2000);
  await toPay(page, '01099998888', '시험시 시험로1 101동 202호');
  await page.click(T('confirm-payment'));
  await page.waitForSelector('[role=alert]');
  ok('같은 집이면 이유를 알림', (await page.innerText('[role=alert]')).startsWith('첫 주문 할인을 받을 수 없는'));
  ok('할인 뺀 금액으로 바뀜', (await total(page)) === full && (await page.innerText(T('pay-method-card'))).includes(full.toLocaleString('ko-KR')));
  await page.click(T('confirm-payment'));
  await page.waitForSelector(T('receipt'));
  ok('확인하고 다시 누르면 원래 금액으로 접수', Number((await page.innerText(T('receipt-total'))).replace(/\D/g, '')) === full);

  /* 폰 화면 */
  for (const width of [360, 390]) {
    const phone = await visit(ON, 'print', width);
    await phone.setInputFiles(T('body-file-input'), `${__dirname}/sample-6p.pdf`);
    await phone.check('[data-testid=copyright-agree]');
    await phone.waitForSelector(T('body-file-row'));
    await phone.click(T('step-next'));
    await phone.click(T('binding-coil'));
    await phone.fill(T('copies-input'), '4');
    await phone.click(T('step-next'));
    await phone.waitForSelector(discount);
    const over = await phone.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok(`${width}px 할인 보임·가로 넘침 없음`, over <= 0, String(over));
    await phone.screenshot({ path: `/tmp/first-order-${width}.png`, fullPage: true });
  }
  await browser.close();
})();
