// [문자 보내기] 화면 확인 (시안 모드, 진짜 문자는 나가지 않음)
//   켠 화면: VITE_SMS_DEMO=1 npx vite build --outDir /tmp/sms-on && npx vite preview --outDir /tmp/sms-on --port 4177
//   끈 화면: npm run build && npx vite preview --port 4175
//   node scripts/verify-ready-sms.cjs [켠 주소] [끈 주소] [그림 폴더]
const { chromium } = require('playwright');
(async () => {
  const [ON = 'http://127.0.0.1:4177/', OFF = 'http://127.0.0.1:4175/', SHOTS] = process.argv.slice(2);
  const browser = await chromium.launch();
  let failed = 0;
  const ok = (label, cond) => { console.log(`${cond ? 'PASS' : 'FAIL'} ${label}`); if (!cond) failed += 1; };
  async function open(BASE) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    page.setDefaultTimeout(8000);
    page.on('pageerror', (e) => ok(`화면 오류 ${e}`, false));
    await page.route('https://js.tosspayments.com/**', (route) => route.abort());
    await page.goto(BASE + '#/print', { waitUntil: 'networkidle' });
    const closeNotice = async () => {
      const close = page.locator('[data-testid=notice-close]');
      if (await close.waitFor({ timeout: 1500 }).then(() => true, () => false)) await close.click();
    };
    await closeNotice();
    // 주문 흐름은 verify-pickup-confirm.cjs 가 보므로, 여기서는 예시 주문 하나를 완료된 방문 수령으로 바꿔 씁니다.
    await page.goto(BASE + '#/admin', { waitUntil: 'networkidle' });
    const seed = page.locator('button', { hasText: '예시' }).first();
    if (await seed.count()) await seed.click();
    await page.waitForSelector('[data-testid=admin-order]');
    const no = await page.evaluate(() => {
      const key = Object.keys(localStorage).find((name) => { try { return Array.isArray(JSON.parse(localStorage[name]).orders); } catch { return false; } });
      const db = JSON.parse(localStorage[key]);
      const order = db.orders.find((row) => row.product !== 'card');
      Object.assign(order, { pickup: 'store', status: 'done' });
      db.customers.find((row) => row.id === order.customerId).phone = '01000000001';
      localStorage[key] = JSON.stringify(db);
      return order.orderNumber;
    });
    await page.reload({ waitUntil: 'networkidle' });
    await closeNotice();
    const card = page.locator(`[data-testid=admin-order][data-order-number="${no}"]`);
    await card.locator('[data-testid=ready-notice]').waitFor();
    return { page, box: card.locator('[data-testid=ready-notice]') };
  }
  const shot = async (box, name) => SHOTS && box.screenshot({ path: `${SHOTS}/${name}.png` });

  const off = await open(OFF);
  ok('꺼짐: 문자 보내기 없음, 문자 앱·복사는 그대로', (await off.box.locator('[data-testid=sms-open]').count()) === 0 && (await off.box.locator('[data-testid=ready-sms]').count()) === 1 && (await off.box.locator('[data-testid=ready-copy]').count()) === 1);
  ok('꺼짐: 내 폰으로 보내는 문구에는 발신 전용 안내 없음', !(await off.box.locator('[data-testid=ready-text]').innerText()).includes('발신 전용'));

  const { box, page } = await open(ON);
  await box.locator('[data-testid=ready-place]').fill('왼쪽 두 번째 칸, 비밀번호 0000');
  await box.locator('[data-testid=sms-open]').click();
  const text = await box.locator('[data-testid=sms-text]').innerText();
  ok('확인 창: 받는 번호', (await box.locator('[data-testid=sms-to]').innerText()) === '010-0000-0001');
  ok('확인 창: 캐비닛 칸과 발신 전용 안내', text.includes('비밀번호 0000') && text.includes('발신 전용이라 전화와 답장을 받을 수 없어요'));
  ok('확인 창: 크기와 요금', /긴 문자 · \d+\/2,000바이트 · 한 통 약 30원/.test(await box.locator('[data-testid=sms-size]').innerText()));
  await shot(box, '1_확인창');
  await box.locator('[data-testid=sms-send]').dblclick();
  await box.locator('[data-testid=sms-logs]').waitFor();
  await page.waitForTimeout(300);
  ok('두 번 눌러도 기록 하나', (await box.locator('[data-testid=sms-logs] li').count()) === 1);
  ok('알린 시각 표시', (await box.locator('[data-testid=ready-time]').innerText()).includes('누른 시각'));
  await shot(box, '2_보낸뒤');
  await box.locator('[data-testid=sms-open]').click();
  ok('다시 보낼 때 한 번 더 알림', (await box.locator('[data-testid=sms-confirm]').innerText()).includes('이미 문자를 보냈어요'));
  await box.locator('[data-testid=ready-place]').fill('🎉');
  ok('이모지는 막음', (await box.locator('[data-testid=sms-problem]').count()) === 1 && (await box.locator('[data-testid=sms-send]').isDisabled()));
  ok('옆으로 넘치지 않음', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
