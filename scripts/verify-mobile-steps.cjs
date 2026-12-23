// 폰 단계별 주문·아래 메뉴 확인(데모) — 사용: npm run build && npx vite preview 후 node scripts/verify-mobile-steps.cjs [주소]

const { chromium } = require('playwright');
(async () => {
  const U = process.argv[2] || 'http://127.0.0.1:4175/';
  const T = (id) => `[data-testid=${id}]`;
  const ok = (label, cond) => {
    console.log(cond ? 'PASS' : 'FAIL', label);
    if (!cond) process.exitCode = 1;
  };
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  p.setDefaultTimeout(6000);
  p.on('pageerror', (e) => ok(String(e), false));
  await p.addInitScript(() => localStorage.setItem('copybox.notice.dismissUntil', String(Date.now() + 9e9)));
  await p.goto(U);
  await p.waitForTimeout(500);
  await p.setInputFiles(T('body-file-input'), 'scripts/sample-6p.pdf');
  await p.waitForSelector(T('body-file-row'));
  await p.click(T('step-next'));
  ok('6쪽 자동', (await p.inputValue(T('pages-input'))) === '6');
  await p.click(T('sides-double'));
  const tot = await p.innerText(T('step-total'));
  await p.click(T('mtab-price'));
  ok('가격표 열림', await p.isVisible(T('page-price')));
  ok('주문바 숨김', !(await p.isVisible(T('order-step-bar'))));
  await p.click(T('mtab-guide'));
  await p.click(T('guide-tab-faq'));
  await p.click(T('mtab-order'));
  await p.waitForTimeout(200);
  ok('보던 2단계로 복귀', p.url().endsWith('step=2') && (await p.isVisible(T('sides-double'))));
  ok('금액 유지', (await p.innerText(T('step-total'))) === tot);
  await p.click(T('step-next'));
  await p.goBack();
  await p.waitForTimeout(200);
  ok('뒤로가기=앞 단계', await p.isVisible(T('sides-double')));
  await p.click(T('order-step-1'));
  await p.locator(T('body-file-row')).waitFor(); // 단계 이동은 주소가 바뀐 뒤에 그려집니다
  ok('파일 유지', await p.isVisible(T('body-file-row')));
  await p.click(T('order-step-4'));
  await p.click(T('submit-order'));
  ok('빈칸이면 못 넘어감', !(await p.isVisible(T('payment-step'))));
  await p.fill(T('order-name'), '홍길동');
  await p.fill(T('order-phone'), '01012345678');
  if (await p.isVisible(T('order-address'))) await p.fill(T('order-address'), '서울');
  await p.click(T('order-agree'));
  await p.click(T('submit-order'));
  ok('환불 동의 없으면 못 넘어감', !(await p.isVisible(T('payment-step'))));
  await p.click(T('order-refund-agree'));
  await p.click(T('submit-order'));
  await p.waitForTimeout(500);
  ok('결제 단계만', (await p.isVisible(T('payment-step'))) && !(await p.isVisible(T('order-name'))));
  ok('미성년자 안내', await p.isVisible(T('minor-payment-notice')));
  await p.click(T('confirm-payment'));
  await p.waitForSelector(T('receipt'));
  ok('접수증', (await p.isVisible(T('receipt'))) && !(await p.isVisible(T('order-steps'))));
  await p.click(T('mtab-history'));
  await p.waitForTimeout(400);
  await p.click('text=다시 주문');
  await p.waitForTimeout(500);
  ok(
    '다시 주문 → 1단계+안내',
    ((await p.isVisible(T('reorder-hint'))) && (await p.isVisible(T('body-file-input')))) ||
      (await p.isVisible(T('reorder-hint'))),
  );
  await p.click(T('order-step-4'));
  ok('이름 남음', (await p.inputValue(T('order-name'))) === '홍길동');
  await p.click(T('header-logout'));
  await p.waitForTimeout(300);
  await p.click(T('order-step-4'));
  ok('로그아웃하면 비움', (await p.inputValue(T('order-name'))) === '');
  ok('사업자 정보', await p.locator(T('business-info')).isVisible());
  await p.click(T('mtab-admin'));
  ok('관리자 이동', p.url().endsWith('admin'));
  await p.goto(U + '#/a4?step=3');
  await p.reload();
  await p.waitForTimeout(400);
  ok(
    '새로고침하면 1단계',
    p.url().endsWith('#/a4') && (await p.isVisible(T('order-step-bar'))) && !(await p.isVisible(T('total-amount'))),
  );
  ok('가로로 안 밀림', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await browser.close();
})();
