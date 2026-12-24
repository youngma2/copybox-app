// 택배 예측 맞추기(실제 무게 기록 → 어림과 비교·제안) 데모 확인 — 사용: npm run build && npx vite preview --port 4175 후 node scripts/verify-parcel-record.cjs [BASE]
const { chromium } = require('playwright');
(async () => {
  const BASE = process.argv[2] || 'http://127.0.0.1:4175/';
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.route('https://js.tosspayments.com/**', (route) => route.abort()); // 진짜 결제창이 화면을 덮지 않게
  let page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const ok = (label, cond) => console.log(`${cond ? 'PASS' : 'FAIL'} ${label}`);
  async function order(pickup) {
    await page.close();
    page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(BASE + '#/print', { waitUntil: 'networkidle' });
    await page.waitForTimeout(800);
    const close = page.locator('[data-testid=notice-close]');
    if (await close.count()) await close.first().click();
    await page.locator('input[type=file]').first().setInputFiles(__dirname + '/sample-6p.pdf');
    await page.check('[data-testid=copyright-agree]');
    await page.waitForTimeout(1200);
    await page.click(`[data-testid=summary-pickup-${pickup}]`);
    await page.fill('[data-testid=order-name]', '홍길동');
    await page.fill('[data-testid=order-phone]', '01012345678');
  await page.fill('[data-testid=order-email]', 'hong@example.com');
    if (pickup !== 'store') await page.fill('[data-testid=order-address]', '경기도 고양시 일산동구 중앙로 1');
    await page.check('[data-testid=order-agree]', { force: true });
    await page.check('[data-testid=order-refund-agree]', { force: true });
    await page.click('[data-testid=submit-order]');
    await page.waitForSelector('[data-testid=payment-step]');
    await page.click('[data-testid=confirm-payment]');
    await page.waitForSelector('[data-testid=receipt]');
    return (await page.locator('[data-testid=receipt-order-no]').innerText()).trim();
  }
  const store = await order('store');
  const no = await order('delivery');
  await page.click('[data-testid=tab-admin]');
  const card = `[data-testid=admin-order][data-order-number="${no}"]`;
  await page.waitForSelector(card);
  ok('택배 주문에 실제 값 적는 칸', (await page.locator(`${card} [data-testid=parcel-record]`).count()) === 1);
  ok('방문 수령 주문엔 없음', (await page.locator(`[data-testid=admin-order][data-order-number="${store}"] [data-testid=parcel-record]`).count()) === 0);
  ok('어림 보임 (봉투·4,000원)', /봉투.*4,000원/.test(await page.locator(`${card} [data-testid=parcel-record]`).innerText()));
  await page.click(`${card} [data-testid=parcel-save]`);
  ok('빈 칸이면 안내', (await page.locator(`${card} [data-testid=parcel-record]`).innerText()).includes('kg으로 적어'));
  await page.fill(`${card} [data-testid=parcel-kg]`, '0.12');
  await page.fill(`${card} [data-testid=parcel-fee]`, '4000');
  await page.click(`${card} [data-testid=parcel-save]`);
  await page.waitForSelector(`${card} [data-testid=parcel-recorded]`);
  ok('적은 값 보임', (await page.locator(`${card} [data-testid=parcel-recorded]`).innerText()).includes('120g'));

  await page.click('[data-testid=admin-tab-parcel]');
  await page.waitForSelector('[data-testid=parcel-accuracy]');
  ok('비교 표 1건', (await page.locator('[data-testid=parcel-accuracy-row]').count()) === 1);
  ok('5건 전엔 제안 안 함', (await page.locator('[data-testid=parcel-suggestions]').innerText()).includes('5건 모이면'));

  // 실제가 어림보다 무겁고 상자가 더 든 기록 6건을 넣어 제안 확인
  await page.evaluate(() => {
    const key = 'copybox.v3.db';
    const db = JSON.parse(localStorage.getItem(key));
    const base = db.orders.find((o) => o.pickup !== 'store' && o.product !== 'card');
    const rows = [0, 1, 2, 3, 4, 5].map((i) => (i === 0 ? base : { ...JSON.parse(JSON.stringify(base)), id: `${base.id}-t${i}`, orderNumber: `${base.orderNumber}-T${i}` }));
    rows.slice(1).forEach((o) => db.orders.push(o));
    rows.forEach((o, i) => {
      o.parcelRecord = {
        actualBoxes: i === 0 ? 2 : 1,
        actualGrams: 1200 + i * 10,
        actualFee: i === 0 ? 8000 : 4000,
        estimate: { boxes: 1, perBoxGrams: 1000, grams: 1000, envelope: true, fee: 4000 },
        recordedAt: new Date(Date.now() - i * 60000).toISOString(),
      };
    });
    localStorage.setItem(key, JSON.stringify(db));
  });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  const close2 = page.locator('[data-testid=notice-close]');
  if (await close2.count()) await close2.first().click();
  await page.click('[data-testid=admin-tab-parcel]');
  await page.waitForSelector('[data-testid=parcel-accuracy]');
  const sug = await page.locator('[data-testid=parcel-suggestions]').innerText();
  console.log('  ', sug.replace(/\n/g, ' / '));
  ok('무게 여유 올리기 제안', /여유를 8% → \d+%로 올리기/.test(sug));
  ok('상자 양 줄이기 제안', sug.includes('2,500장 → 1,200장분'));
  ok('덜 받은 건 표시', (await page.locator('[data-testid=parcel-accuracy]').innerText()).includes('1건 · 4,000원'));
  await page.locator('[data-testid=parcel-accuracy]').screenshot({ path: '/tmp/parcel-accuracy.png' });
  console.log('errors:', errors);
  await browser.close();
})();
