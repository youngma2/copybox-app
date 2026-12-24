// 방문 수령 사진 → 손님 [받았어요] 데모 흐름 확인 — 사용: npm run build && npx vite preview --port 4175 후 node scripts/verify-pickup-confirm.cjs [BASE]
const { chromium } = require('playwright');
(async () => {
  const BASE = process.argv[2] || 'http://127.0.0.1:4175/';
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.route('https://js.tosspayments.com/**', (route) => route.abort()); // 진짜 결제창이 화면을 덮지 않게
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const ok = (label, cond) => console.log(`${cond ? 'PASS' : 'FAIL'} ${label}`);
  await page.goto(BASE + '#/print', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  const close = page.locator('[data-testid=notice-close]');
  if (await close.count()) await close.first().click();
  await page.locator('input[type=file]').first().setInputFiles(__dirname + '/sample-6p.pdf');
  await page.waitForTimeout(1500);
  await page.click('[data-testid=pickup-store]');
  await page.fill('[data-testid=order-name]', '홍길동');
  await page.fill('[data-testid=order-phone]', '01012345678');
  await page.fill('[data-testid=order-email]', 'hong@example.com');
  await page.click('[data-testid=order-agree]');
  await page.click('[data-testid=order-refund-agree]');
  await page.click('[data-testid=submit-order]');
  await page.waitForSelector('[data-testid=payment-step]');
  await page.click('[data-testid=confirm-payment]');
  await page.waitForSelector('[data-testid=receipt]');
  const no = (await page.locator('[data-testid=receipt-order-no]').innerText()).trim();

  const hist = `[data-testid=history-order][data-order-number="${no}"]`;
  await page.click('[data-testid=tab-history]');
  await page.waitForSelector(hist);
  ok('손님: 사진 전엔 [받았어요] 없음', (await page.locator(`${hist} [data-testid=pickup-confirm]`).count()) === 0);
  ok('손님: 사진 올린다는 안내', (await page.locator(`${hist} [data-testid=pickup-photos]`).innerText()).includes('사장님이 사진을 올려요'));

  const admin = `[data-testid=admin-order][data-order-number="${no}"]`;
  await page.click('[data-testid=tab-admin]');
  await page.waitForSelector(admin);
  ok('사장님: 물건만 찍으라는 안내', (await page.locator(`${admin} [data-testid=pickup-photo-guide]`).innerText()).includes('건네드릴 물건만'));
  await page.click(`[data-testid=admin-status-${no}-done]`);
  await page.waitForTimeout(300);
  await page.locator(`${admin} [data-testid=pickup-photo-input]`).setInputFiles(__dirname + '/test-photo.png');
  await page.waitForSelector(`${admin} [data-testid=pickup-photo]`);
  ok('사장님: 사진 올라감', (await page.locator(`${admin} [data-testid=pickup-photo]`).count()) === 1);
  ok('사장님: 손님 확인 기다리는 중', (await page.locator(`${admin} [data-testid=pickup-waiting]`).count()) === 1);

  await page.click('[data-testid=tab-history]');
  await page.waitForSelector(hist);
  ok('손님: 사진 보임', (await page.locator(`${hist} [data-testid=pickup-photo]`).count()) === 1);
  await page.click(`${hist} [data-testid=pickup-confirm]`);
  await page.waitForSelector(`${hist} [data-testid=pickup-confirmed]`);
  ok('손님: 받았어요 시각 표시', (await page.locator(`${hist} [data-testid=pickup-confirmed]`).innerText()).includes('받았어요'));
  ok('손님: 버튼 사라짐', (await page.locator(`${hist} [data-testid=pickup-confirm]`).count()) === 0);
  await page.locator(hist).screenshot({ path: '/tmp/pickup-history.png' });

  await page.click('[data-testid=tab-admin]');
  await page.waitForSelector(admin);
  ok('사장님: 받았어요 시각 보임', (await page.locator(`${admin} [data-testid=pickup-confirmed]`).count()) === 1);
  ok('완료 → 배송 완료로 넘어감', (await page.locator(admin).innerText()).includes('배송 완료'));
  const db = await page.evaluate(() => JSON.parse(localStorage.getItem('copybox.v3.db') || '{}'));
  const row = (db.orders || []).find((o) => o.orderNumber === no);
  ok('주문에 누른 시각 저장', Boolean(row && row.pickupConfirmedAt));
  ok('사진 파기 예정일 잡힘', Boolean(row && row.pdfPurgeAt));
  await page.locator(admin).screenshot({ path: '/tmp/pickup-admin.png' });
  console.log('errors:', errors);
  await browser.close();
})();
