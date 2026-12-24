// 주문별 1:1 문의 데모 흐름 확인 — 사용: npm run build && npx vite preview --port 4175 후 node scripts/verify-order-ask.cjs [BASE]
const { chromium } = require('playwright');
(async () => {
  const BASE = process.argv[2] || 'http://127.0.0.1:4175/';
  const SHOTS = process.env.SHOTS;
  const T = (id) => `[data-testid=${id}]`;
  const ok = (label, cond) => {
    console.log(`${cond ? 'PASS' : 'FAIL'} ${label}`);
    if (!cond) process.exitCode = 1;
  };
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  await context.route('https://js.tosspayments.com/**', (route) => route.abort()); // 진짜 결제창이 화면을 덮지 않게
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', (error) => ok(`화면 오류 ${error}`, false));
  const closeNotice = async (target) => {
    await target.waitForTimeout(700);
    const close = target.locator(T('notice-close'));
    if (await close.count()) await close.first().click();
  };
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await closeNotice(page);
  await page.locator('input[type=file]').first().setInputFiles(`${__dirname}/sample-6p.pdf`);
  await page.waitForTimeout(1500);
  await page.click(T('pickup-store'));
  await page.fill(T('order-name'), '홍길동');
  await page.fill(T('order-phone'), '01012345678');
  await page.click(T('order-agree'));
  await page.click(T('order-refund-agree'));
  await page.click(T('submit-order'));
  ok('메일 주소가 없으면 결제로 못 넘어감', (await page.locator(T('payment-step')).count()) === 0 && (await page.locator('#order').innerText()).includes('메일 주소를 정확히'));
  await page.fill(T('order-email'), 'hong@example');
  await page.click(T('submit-order'));
  ok('잘못 쓴 메일 주소도 막음', (await page.locator(T('payment-step')).count()) === 0);
  await page.fill(T('order-email'), 'hong@example.com');
  await page.click(T('submit-order'));
  await page.click(T('confirm-payment'));
  const no = (await page.locator(T('receipt-order-no')).innerText()).trim();

  const mine = `${T('history-order')}[data-order-number="${no}"]`;
  const theirs = `${T('admin-order')}[data-order-number="${no}"]`;
  await page.click(T('tab-history'));
  await page.waitForSelector(mine);
  ok('손님: 글이 없으면 [이 주문 문의하기] 버튼만', (await page.locator(`${mine} textarea`).count()) === 0);
  await page.locator(`${mine} [data-testid^=ask-]`).click();
  await page.locator(`${mine} textarea`).fill('언제 찾으러 가면 될까요?\n저녁이 좋아요.');
  await page.locator(`${mine} [data-testid^=message-send-]`).click();
  await page.waitForFunction((selector) => document.querySelector(selector)?.innerText.includes('저녁이 좋아요'), mine);
  ok('손님: 남긴 글이 보임', true);
  if (SHOTS) await page.locator(`${mine} [data-testid^=messages-]`).screenshot({ path: `${SHOTS}/ask-customer.png` });

  await page.click(T('tab-admin'));
  await page.waitForSelector(theirs);
  ok('사장님: [답 필요] 표시와 개수', (await page.locator(`${theirs} ${T('admin-needs-reply')}`).count()) === 1 && (await page.locator(T('admin-tab-needs-reply')).innerText()).includes('1'));
  ok('메일 있는 주문엔 "메일 없음" 안 뜸', (await page.locator(`${theirs} ${T('admin-no-email')}`).count()) === 0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/ask-admin.png` });
  await page.locator(`${theirs} [data-testid^=message-check-]`).click();
  await page.waitForSelector(T('admin-tab-needs-reply'), { state: 'detached' });
  await page.click(T('admin-refresh'));
  await page.waitForSelector(theirs);
  ok('[확인함]을 누르면 꺼지고 새로고침해도 그대로', (await page.locator(T('admin-tab-needs-reply')).count()) === 0);

  // 답글 메일 링크 — 새 창에서 그 주문의 문의 칸까지
  await page.click(T('tab-history'));
  await page.locator(`${mine} textarea`).fill('하나 더 여쭤볼게요');
  await page.locator(`${mine} [data-testid^=message-send-]`).click();
  await page.waitForTimeout(300);
  const owner = await context.newPage();
  await owner.goto(`${BASE}#/admin?order=${no}&ask=1`, { waitUntil: 'networkidle' });
  await closeNotice(owner);
  await owner.waitForSelector(theirs);
  await owner.waitForTimeout(900);
  ok('사장님 메일 링크: 그 주문만, 문의 칸이 화면에', (await owner.locator(T('admin-order')).count()) === 1 && (await inView(owner.locator(`${theirs} [data-testid^=messages-]`))));
  await owner.locator(`${theirs} textarea[data-testid^=message-input-]`).fill('저녁 7시에 오세요');
  await owner.locator(`${theirs} [data-testid^=message-send-]`).click();
  await owner.waitForSelector(T('admin-tab-needs-reply'), { state: 'detached' });
  ok('답글을 달면 [답 필요] 꺼짐', true);
  const phone = await context.newPage();
  await phone.setViewportSize({ width: 360, height: 640 });
  await phone.goto(`${BASE}#/history?order=${no}&ask=1`, { waitUntil: 'networkidle' });
  await closeNotice(phone);
  await phone.waitForSelector(mine);
  await phone.waitForTimeout(900);
  ok('손님 메일 링크: 답글이 보이고 문의 칸이 화면에', (await phone.locator(mine).innerText()).includes('저녁 7시') && (await inView(phone.locator(`${mine} [data-testid^=messages-]`))));
  ok('폰 폭에서 옆으로 안 넘침', await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  if (SHOTS) await phone.screenshot({ path: `${SHOTS}/ask-phone.png` });

  await page.goto(`${BASE}#/guide?tab=faq`);
  await page.waitForSelector(T('faq-list'));
  await page.click(T('faq-toggle-contact'));
  ok('자주 묻는 질문에 문의 방법', (await page.locator(T('faq-answer-contact')).innerText()).includes('이 주문 문의하기'));
  let kakao = 0;
  for (const hash of ['a4', 'card', 'ink', 'price', 'guide?tab=store', 'guide?tab=faq', 'history']) {
    await page.goto(`${BASE}#/${hash}`);
    await page.waitForTimeout(250);
    const text = await page.locator('body').innerText();
    if (/카톡|카카오톡/.test(text)) {
      kakao += 1;
      console.log('카톡 글자가 남은 화면:', hash);
    }
  }
  ok('영업시간을 정하기 전에는 카톡 안내가 어디에도 없음', kakao === 0);
  await browser.close();

  async function inView(locator) {
    const box = await locator.boundingBox();
    const height = locator.page().viewportSize().height;
    return Boolean(box && box.y >= 0 && box.y < height);
  }
})();
