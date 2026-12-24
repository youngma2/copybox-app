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
  await page.click(T('summary-pickup-store'));
  await page.check(T('copyright-agree'));
  await page.fill(T('order-name'), '홍길동');
  await page.fill(T('order-phone'), '01012345678');
  await page.click(T('order-agree'));
  await page.click(T('order-refund-agree'));
  await page.click(T('submit-order'));
  ok('메일 주소가 없으면 결제로 못 넘어감', (await page.locator(T('payment-step')).count()) === 0 && (await page.locator('#order').innerText()).includes('메일 주소를 확인해'));
  await page.fill(T('order-email'), 'hong@example');
  await page.click(T('submit-order'));
  ok('잘못 쓴 메일 주소도 막음', (await page.locator(T('payment-step')).count()) === 0);
  await page.fill(T('order-email'), 'hong@example.com');
  await page.click(T('submit-order'));
  await page.click(T('confirm-payment'));
  const no = (await page.locator(T('receipt-order-no')).innerText()).trim();

  const post = `${T('question-post')}[data-order-number="${no}"]`;
  const mine = `${T('history-order')}[data-order-number="${no}"]`;
  const state = (target) => target.locator(post).getAttribute('data-state');
  const opened = (target) => target.waitForSelector(`${post} [data-testid^=messages-]`);
  await page.click(T('tab-ask'));
  await page.waitForSelector(T('ask-empty'));
  ok('손님: 글이 없으면 빈 게시판', (await page.locator(T('question-post')).count()) === 0);
  await page.click(T('ask-new'));
  await page.click(T(`ask-pick-${no}`));
  await page.locator(`${T('ask-draft')} textarea`).fill('언제 찾으러 가면 될까요?\n저녁이 좋아요.');
  await page.locator(`${T('ask-draft')} [data-testid^=message-send-]`).click();
  await opened(page);
  ok('손님: 남긴 글이 목록에 [답변 대기]로', (await state(page)) === 'waiting' && (await page.locator(post).innerText()).includes('저녁이 좋아요') && (await page.locator(post).innerText()).includes('답변 대기'));
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/board-customer.png` });
  await page.click(`${post} ${T('question-toggle')}`);
  ok('손님: 다시 누르면 접힘', (await page.locator(`${post} textarea`).count()) === 0);

  await page.click(T('tab-history'));
  await page.locator(`${mine} [data-testid^=ask-]`).click();
  await opened(page);
  ok('내 주문의 [이 주문 문의하기]가 그 글을 펼침', page.url().endsWith(`#/ask?order=${no}`));
  await page.goBack();
  await page.waitForSelector(mine);
  ok('뒤로가기는 내 주문으로', page.url().endsWith('#/history'));

  await page.click(T('tab-admin'));
  await page.waitForSelector(T('admin-tab-needs-reply'));
  ok('사장님: 탭에 [답변 대기] 개수', (await page.locator(T('admin-tab-needs-reply')).innerText()).includes('1'));
  ok('메일 있는 주문엔 "메일 없음" 안 뜸', (await page.locator(T('admin-no-email')).count()) === 0);
  await page.click(T('admin-tab-questions'));
  await page.waitForSelector(post);
  ok('사장님: 손님 이름과 문의가 목록에', (await page.locator(post).innerText()).includes('홍길동') && (await state(page)) === 'waiting');
  await page.click(`${post} ${T('question-toggle')}`);
  if (SHOTS) { await opened(page); await page.waitForTimeout(300); await page.screenshot({ path: `${SHOTS}/board-admin.png` }); }
  await page.locator(`${post} [data-testid^=message-check-]`).click();
  await page.waitForSelector(T('admin-tab-needs-reply'), { state: 'detached' });
  await page.waitForSelector(`${post}[data-state=checked]`);
  await page.click(T('questions-refresh'));
  await page.waitForTimeout(400);
  ok('[확인함]을 누르면 꺼지고 새로고침해도 그대로', (await page.locator(T('admin-tab-needs-reply')).count()) === 0 && (await state(page)) === 'checked');
  await page.click(T('questions-waiting'));
  ok('[답변 대기]만 보기: 펼친 글만 남음', (await page.locator(T('question-post')).count()) === 1);
  await page.click(T('question-show-order'));
  ok('[이 주문 보기]는 그 주문만', (await page.locator(T('admin-order')).count()) === 1 && (await page.locator(T('admin-order')).getAttribute('data-order-number')) === no);

  // 알림 메일 링크 — 새 창에서 그 글까지
  await page.click(T('tab-ask'));
  await page.click(`${post} ${T('question-toggle')}`);
  await page.locator(`${post} textarea`).fill('하나 더 여쭤볼게요');
  await page.locator(`${post} [data-testid^=message-send-]`).click();
  await page.waitForSelector(`${post}[data-state=waiting]`);
  const owner = await context.newPage();
  await owner.goto(`${BASE}#/admin?order=${no}&ask=1`, { waitUntil: 'networkidle' });
  await closeNotice(owner);
  await opened(owner);
  await owner.waitForTimeout(900);
  ok('사장님 메일 링크: 게시판에서 그 글이 펼쳐져 화면에', await inView(owner.locator(`${post} [data-testid^=messages-]`)));
  await owner.locator(`${post} textarea`).fill('저녁 7시에 오세요');
  await owner.locator(`${post} [data-testid^=message-send-]`).click();
  await owner.waitForSelector(T('admin-tab-needs-reply'), { state: 'detached' });
  await owner.waitForSelector(`${post}[data-state=answered]`);
  ok('그 자리에서 답하면 [답변 완료]', true);
  const phone = await context.newPage();
  await phone.setViewportSize({ width: 360, height: 740 });
  await phone.goto(`${BASE}#/ask?order=${no}`, { waitUntil: 'networkidle' });
  await closeNotice(phone);
  await opened(phone);
  await phone.waitForTimeout(900);
  ok('손님 메일 링크: [답변 완료]와 답글이 화면에', (await state(phone)) === 'answered' && (await phone.locator(post).innerText()).includes('저녁 7시') && (await inView(phone.locator(`${post} [data-testid^=messages-]`))));
  const fits = (target) => target.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  ok('폰 폭에서 옆으로 안 넘침', await fits(phone));
  if (SHOTS) await phone.screenshot({ path: `${SHOTS}/board-phone.png` });
  await phone.goto(`${BASE}#/admin?order=${no}&ask=1`, { waitUntil: 'networkidle' });
  await opened(phone);
  ok('폰 폭 사장님 게시판도 안 넘침', await fits(phone));
  if (SHOTS) { await phone.waitForTimeout(900); await phone.screenshot({ path: `${SHOTS}/board-admin-phone.png` }); }

  // 다른 브라우저의 손님에게는 아무 글도 안 보임
  const other = await (await browser.newContext({ viewport: { width: 1024, height: 800 } })).newPage();
  await other.goto(`${BASE}#/ask?order=${no}`, { waitUntil: 'networkidle' });
  await closeNotice(other);
  ok('다른 손님에게는 안 보이고 로그인 안내', (await other.locator(T('question-post')).count()) === 0 && (await other.isVisible(T('ask-login'))));
  const menuFits = () => { const nav = document.querySelector('header nav'); const next = nav.nextElementSibling.getBoundingClientRect(); return document.documentElement.scrollWidth <= innerWidth && nav.getBoundingClientRect().right <= next.left && next.right <= innerWidth; };
  ok('메뉴가 1024 폭에서 안 넘침', await other.evaluate(menuFits));
  await owner.setViewportSize({ width: 1024, height: 800 });
  ok('로그인한 상태도 1024 폭에서 메뉴가 안 넘침', await owner.evaluate(menuFits));
  if (SHOTS) await other.screenshot({ path: `${SHOTS}/board-1024.png` });

  await page.goto(`${BASE}#/guide?tab=faq`);
  await page.waitForSelector(T('faq-list'));
  await page.click(T('faq-toggle-contact'));
  ok('자주 묻는 질문에 문의 방법', (await page.locator(T('faq-answer-contact')).innerText()).includes('문의 게시판'));
  let kakao = 0;
  for (const hash of ['a4', 'card', 'ink', 'price', 'guide?tab=store', 'guide?tab=faq', 'history', 'ask']) {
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
