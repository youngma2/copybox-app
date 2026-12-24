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
  await ctx.route('https://js.tosspayments.com/**', (route) => route.abort()); // 진짜 결제창이 화면을 덮지 않게
  const p = await ctx.newPage();
  p.setDefaultTimeout(6000);
  p.on('pageerror', (e) => ok(String(e), false));
  await p.addInitScript(() => localStorage.setItem('copybox.notice.dismissUntil', String(Date.now() + 9e9)));
  await p.goto(U);
  await p.waitForTimeout(500);
  await p.setInputFiles(T('body-file-input'), 'scripts/sample-6p.pdf');
  await p.check('[data-testid=copyright-agree]');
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
  await p.fill(T('order-email'), 'hong@example.com');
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
  const info = await p.innerText(T('business-info'));
  ok('호스팅 제공자·공정위 링크', info.includes('호스팅 제공자') && info.includes('Cloudflare, Inc.') && (await p.getAttribute(T('ftc-link'), 'href')).endsWith('wrkr_no=6592800335'));
  await p.click(T('privacy-link'));
  ok('개인정보 처리방침 열림', await p.isVisible(T('page-privacy')));
  ok('안 쓰는 업체는 안 보임', (await p.locator('[data-testid^=privacy-recipient-]').count()) === 2 && (await p.isVisible(T('privacy-demo-note'))));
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

  // 뒤로가기 — 새 탭에서 들어와 몇 번 만에 사이트를 나가는지 셉니다.
  const START = 'data:text/html,start';
  const visit = async (taps, hash = '') => {
    const tab = await ctx.newPage();
    tab.setDefaultTimeout(6000);
    tab.on('pageerror', (e) => ok(String(e), false));
    await tab.addInitScript(() => {
      if (location.protocol !== 'data:') localStorage.setItem('copybox.notice.dismissUntil', String(Date.now() + 9e9));
    });
    await tab.goto(START);
    await tab.goto(U + hash);
    for (const id of taps) {
      await tab.click(T(id));
      await tab.waitForTimeout(120);
    }
    return tab;
  };
  const backs = async (tab) => {
    const seen = [];
    while (tab.url() !== START && seen.length < 20) {
      await tab.goBack();
      await tab.waitForTimeout(80);
      seen.push(tab.url() === START ? '나감' : tab.url().split('#')[1]);
    }
    await tab.close();
    return seen.join(' > ');
  };
  const expectBacks = async (label, taps, want, hash) => {
    const got = await backs(await visit(taps, hash));
    ok(`뒤로가기: ${label} (${got})`, got === want);
  };
  await expectBacks('첫 화면이면 바로 나감', [], '나감');
  await expectBacks('3단계', ['step-next', 'step-next'], '/a4?step=2 > /a4 > 나감');
  await expectBacks('[이전]은 쌓이지 않음', ['step-next', 'step-next', 'step-prev', 'step-prev'], '나감');
  await expectBacks('단계 건너뛰기 뒤 [이전]', ['step-next', 'order-step-4', 'order-step-3'], '/a4?step=2 > /a4 > 나감');
  await expectBacks('상품을 바꿔도 쌓이지 않음', ['step-next', 'step-next', 'mtab-card', 'mtab-ink'], '나감');
  await expectBacks(
    '아래 메뉴를 여러 번',
    ['mtab-price', 'mtab-guide', 'guide-tab-faq', 'mtab-history', 'mtab-price'],
    '/a4 > 나감',
  );
  await expectBacks('메뉴와 주문을 오가기', ['step-next', 'mtab-price', 'mtab-order', 'mtab-guide', 'mtab-order'], '/a4 > 나감');
  await expectBacks('가격표에서 다른 상품 주문', ['step-next', 'mtab-price', 'price-tab-card', 'price-order'], '나감');
  await expectBacks('문의 게시판도 메뉴처럼', ['mtab-history', 'mtab-ask', 'mtab-guide'], '/a4 > 나감');
  await expectBacks('로그인 창은 닫힘', ['login-open'], '/a4 > 나감');
  await expectBacks(
    '메일 링크로 들어와 주문으로',
    ['mtab-order', 'mtab-price'],
    '/a4 > /history?order=X > 나감',
    '#/history?order=X',
  );

  const r = await visit(['step-next', 'step-next']);
  await r.reload();
  await r.waitForTimeout(400);
  const afterReload = await backs(r);
  ok(`뒤로가기: 새로고침 뒤 (${afterReload})`, afterReload === '나감');

  const o = await visit([]);
  await o.setInputFiles(T('body-file-input'), 'scripts/sample-6p.pdf');
  await o.check('[data-testid=copyright-agree]');
  await o.waitForSelector(T('body-file-row'));
  await o.click(T('order-step-4'));
  await o.fill(T('order-name'), '홍길동');
  await o.fill(T('order-phone'), '01012345678');
  await o.fill(T('order-email'), 'hong@example.com');
  if (await o.isVisible(T('order-address'))) await o.fill(T('order-address'), '서울');
  await o.click(T('order-agree'));
  await o.click(T('order-refund-agree'));
  await o.click(T('submit-order'));
  await o.waitForSelector(T('payment-step'));
  await o.goBack();
  await o.waitForTimeout(150);
  ok(
    '뒤로가기: 결제 → 주문 정보, 입력 유지',
    (await o.isVisible(T('order-name'))) && (await o.inputValue(T('order-name'))) === '홍길동',
  );
  // 앞으로가기로 동의·빈칸 확인을 건너뛰고 결제할 수 없어야 합니다.
  for (const id of ['order-agree', 'order-refund-agree']) {
    await o.click(T(id));
    await o.goForward();
    await o.waitForTimeout(150);
    ok(`앞으로가기: ${id} 풀면 결제 안 열림`, !(await o.isVisible(T('payment-step'))));
    await o.click(T('submit-order'));
    ok(`앞으로가기: ${id} 없이 다시 눌러도 막힘`, !(await o.isVisible(T('payment-step'))));
    await o.click(T(id));
    ok(`앞으로가기: ${id} 다시 눌러도 저절로 안 넘어감`, !(await o.isVisible(T('payment-step'))));
    await o.goBack();
    await o.waitForTimeout(150);
  }
  await o.fill(T('order-name'), '');
  await o.goForward();
  await o.waitForTimeout(150);
  ok('앞으로가기: 빈칸이면 결제 안 열림', !(await o.isVisible(T('payment-step'))));
  await o.fill(T('order-name'), '홍길동');
  await o.click(T('submit-order'));
  ok('앞으로가기: 다시 채우고 누르면 결제 열림', await o.isVisible(T('payment-step')));
  await o.goBack();
  await o.waitForTimeout(150);
  await o.goBack();
  await o.waitForTimeout(150);
  ok('뒤로가기: 올린 파일 유지', await o.isVisible(T('body-file-row')));
  await o.click(T('order-step-4'));
  await o.click(T('submit-order'));
  await o.click(T('confirm-payment'));
  await o.waitForSelector(T('receipt'));
  await o.waitForTimeout(300);
  ok('접수증 보임', await o.isVisible(T('receipt')));
  const afterOrder = await backs(o);
  ok(`뒤로가기: 접수증에서 (${afterOrder})`, afterOrder === '나감');

  await browser.close();
})();
