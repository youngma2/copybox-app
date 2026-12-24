// 비회원 주문 조회 화면 확인 — 사용: npm run build && npx vite preview --port 4175 후 node scripts/verify-guest-order.cjs [BASE]
const { chromium } = require('playwright');
(async () => {
  const BASE = process.argv[2] || 'http://127.0.0.1:4175/';
  const SHOTS = process.env.SHOTS;
  const T = (id) => `[data-testid=${id}]`;
  const ok = (label, cond, detail = '') => {
    console.log(`${cond ? 'PASS' : 'FAIL'} ${label}${cond ? '' : ` ${JSON.stringify(detail)}`}`);
    if (!cond) process.exitCode = 1;
  };
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  await context.route('https://js.tosspayments.com/**', (route) => route.abort());
  await context.addInitScript(() => location.protocol === 'http:' && localStorage.setItem('copybox.notice.dismissUntil', String(Date.now() + 86400000)));
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', (error) => ok(`화면 오류 ${error}`, false));
  const shot = async (name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png` });
  const fill = async (no, phone) => {
    await page.fill(T('lookup-order-number'), no);
    await page.fill(T('lookup-phone'), phone);
    await page.click(T('lookup-submit'));
  };

  // 예시 주문을 넣고 로그아웃한 상태에서 시작 (다른 기기 손님)
  await page.goto(`${BASE}#/admin`, { waitUntil: 'networkidle' });
  await page.locator('button', { hasText: '예시' }).first().click();
  const pick = () => page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('copybox.v3.db'));
    const row = (order) => ({ id: order.id, no: order.orderNumber, phone: db.customers.find((c) => c.id === order.customerId).phone, owner: order.customerId });
    return { print: row(db.orders.find((o) => o.product === 'print')), card: row(db.orders.find((o) => o.product === 'card')) };
  });
  await page.waitForFunction(() => (JSON.parse(localStorage.getItem('copybox.v3.db') || '{}').orders || []).length > 1);
  const { print, card } = await pick();

  await page.goto(`${BASE}#/history?order=${print.no}`);
  await page.waitForSelector(T('order-lookup'));
  ok('예전 알림 링크: 주문번호가 미리 채워짐', (await page.inputValue(T('lookup-order-number'))) === print.no);
  if (SHOTS) { await page.waitForTimeout(5200); await page.evaluate(() => scrollTo(0, 0)); }
  await shot('1_조회');
  await page.click(T('lookup-submit'));
  ok('연락처가 없으면 안내', (await page.locator(T('lookup-error')).innerText()).includes('연락처'));
  await fill(print.no, '01099998888');
  await page.waitForSelector(T('lookup-error'));
  const wrong = await page.locator(T('lookup-error')).innerText();
  await fill('CB-000000-000000', print.phone);
  await page.waitForTimeout(200);
  ok('연락처가 틀릴 때와 번호가 없을 때 같은 안내', wrong === (await page.locator(T('lookup-error')).innerText()) && wrong.includes('찾지 못했어요'), wrong);

  await fill(print.no.replace('CB', 'cb').replaceAll('-', ' '), print.phone);
  await page.waitForSelector(T('history-order'));
  ok('맞으면 그 주문 하나만 열림 (띄어 적어도)', (await page.locator(T('history-order')).count()) === 1 && (await page.locator(T('history-order')).getAttribute('data-order-number')) === print.no);
  ok('탈퇴·다시 주문·파일은 안 보임', (await page.locator(T('history-delete-account')).count()) === 0 && (await page.locator('[data-testid^=reorder-]').count()) === 0 && (await page.locator(T('history-order-file')).innerText()).includes('주문하신 휴대폰'));
  ok('로그인된 것은 아님', (await page.locator(T('user-chip')).count()) === 0);
  await page.locator('[data-testid^=message-input-]').fill('조회하고 남긴 문의');
  await page.locator('[data-testid^=message-send-]').click();
  await page.waitForFunction(() => document.querySelector('[data-testid^=messages-]').innerText.includes('조회하고 남긴 문의'));
  ok('그 자리에서 문의를 남김', true);
  ok('옆으로 안 넘침', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.evaluate(() => scrollTo(0, 0));
  await shot('2_조회한_주문');
  await page.reload({ waitUntil: 'networkidle' });
  ok('새로고침해도 이어서 보임', (await page.locator(T('history-order')).count()) === 1);
  await page.click(T('mtab-history'));
  ok('아래 메뉴 [내 주문]에도 조회한 주문', (await page.locator(T('history-order')).count()) === 1);
  await page.goto(`${BASE}?pay=fail&order=${print.no}&code=PAY_PROCESS_CANCELED`, { waitUntil: 'networkidle' });
  ok('결제창에서 돌아와도 그 주문과 결과가 보임', (await page.locator(T('pay-result')).count()) === 1 && (await page.locator(T('history-order')).count()) === 1);
  await page.click(T('guest-close'));
  await page.waitForSelector(T('order-lookup'));
  await page.reload({ waitUntil: 'networkidle' });
  ok('[조회 닫기] 뒤에는 새로고침해도 안 보임', (await page.locator(T('history-order')).count()) === 0);

  // 주문 링크
  await page.goto('about:blank');
  await page.goto(`${BASE}#/o?k=${card.id}`, { waitUntil: 'networkidle' });
  await page.waitForSelector(T('history-order'));
  ok('링크로 바로 열리고 열쇠는 주소에서 지워짐', page.url().endsWith('#/order') && !(await page.evaluate(() => JSON.stringify(sessionStorage))).includes('#/o?k'), page.url());
  await page.locator('[data-testid^=card-proof-confirm-]').first().waitFor();
  ok('링크로 연 명함 주문에서 시안 확정 버튼', true);
  await page.goto('about:blank');
  await page.goto(`${BASE}#/o?k=${print.id}&ask=1`, { waitUntil: 'networkidle' });
  await page.waitForSelector('[data-testid^=messages-]');
  await page.waitForTimeout(1200);
  const box = await page.locator('[data-testid^=messages-]').boundingBox();
  ok('답글 링크는 문의 자리까지', box.y >= 0 && box.y < 844, box);
  await page.goto('about:blank');
  await page.goto(`${BASE}#/o?k=wrong`, { waitUntil: 'networkidle' });
  ok('틀린 링크는 안내와 조회 칸, 앞서 연 주문은 안 보임', (await page.locator(T('order-lookup-notice')).innerText()).includes('링크') && (await page.locator(T('history-order')).count()) === 0);

  // 잠금
  for (let i = 0; i < 5; i += 1) {
    await fill(print.no, '0109999888' + i);
    await page.waitForTimeout(120);
  }
  await fill(print.no, print.phone);
  await page.waitForTimeout(200);
  ok('5번 틀리면 맞게 적어도 잠김', (await page.locator(T('lookup-error')).innerText()).includes('15분'));
  await page.click(T('lookup-forgot'));
  await page.fill(T('lookup-email'), '틀린메일');
  await page.click(T('lookup-email-submit'));
  ok('메일 모양이 아니면 막음', (await page.locator(T('lookup-error')).innerText()).includes('메일 주소'));
  await page.fill(T('lookup-email'), 'nobody@example.com');
  await shot('3_번호_다시받기');
  await page.click(T('lookup-email-submit'));
  await page.waitForSelector(T('lookup-sent'));
  ok('번호 다시 받기: 시험 운영이라 안 나간다고 알림', (await page.locator(T('lookup-sent')).innerText()).includes('실제로 나가지 않아요'));

  // 로그인 창 → 조회, 뒤로가기
  await page.goto('about:blank');
  await page.goto(`${BASE}#/a4`, { waitUntil: 'networkidle' });
  await page.click(T('login-open'));
  await page.click(T('login-lookup'));
  await page.waitForSelector(T('page-order'));
  ok('로그인 창의 [주문번호로 주문 조회]', (await page.locator(T('login-modal')).count()) === 0 && (await page.locator(T('lookup-phone')).count()) === 1);
  await page.goBack();
  await page.waitForTimeout(400);
  ok('뒤로가기에 로그인 창이 다시 안 뜸', page.url().endsWith('#/a4') && (await page.locator(T('login-modal')).count()) === 0, page.url());

  // 주문한 브라우저에서 링크를 열면 내 주문으로
  await page.evaluate((owner) => { const db = JSON.parse(localStorage.getItem('copybox.v3.db')); db.sessionCustomerId = owner; localStorage.setItem('copybox.v3.db', JSON.stringify(db)); }, print.owner);
  await page.goto('about:blank');
  await page.goto(`${BASE}#/o?k=${print.id}`, { waitUntil: 'networkidle' });
  await page.waitForSelector(`${T('history-order')}[data-order-number="${print.no}"]`);
  ok('주문한 브라우저에서는 내 주문의 그 주문으로', page.url().endsWith(`#/history?order=${print.no}`) && (await page.locator(T('guest-close')).count()) === 0 && (await page.locator(`${T('history-order')}[data-focused=true]`).count()) === 1, page.url());
  await browser.close();
})();
