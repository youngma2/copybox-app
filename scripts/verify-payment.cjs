// 토스 결제창 연결·이용약관 화면 확인(데모) — 사용: npm run build && npx vite preview 후 node scripts/verify-payment.cjs [주소] [그림 폴더]
// 토스 서버 대신 가짜 결제창을 끼워, 우리 쪽에서 보내는 값과 돌아온 뒤 화면만 봅니다. 진짜 결제창은 verify-toss-window.cjs 로 확인합니다.
const { chromium } = require('playwright');
(async () => {
  const U = process.argv[2] || 'http://127.0.0.1:4175/';
  const SHOTS = process.argv[3];
  const T = (id) => `[data-testid=${id}]`;
  const ok = (label, cond, detail = '') => {
    console.log(cond ? 'PASS' : 'FAIL', label, cond ? '' : detail);
    if (!cond) process.exitCode = 1;
  };
  const browser = await chromium.launch();

  async function open(mode, width = 390) {
    const ctx = await browser.newContext({ viewport: { width, height: 844 } });
    await ctx.addInitScript((m) => {
      localStorage.setItem('copybox.notice.dismissUntil', String(Date.now() + 9e9));
      window.fakeMode = m;
    }, mode);
    await ctx.route('https://js.tosspayments.com/**', (route) =>
      mode === 'blocked'
        ? route.abort()
        : route.fulfill({
            contentType: 'text/javascript',
            body: `window.TossPayments = (key) => ({ payment: ({ customerKey }) => ({ requestPayment: async (r) => {
              sessionStorage.setItem('fakeRequest', JSON.stringify({ key, customerKey, ...r }));
              if (window.fakeMode === 'cancel') throw Object.assign(new Error('취소'), { code: 'USER_CANCEL' });
              const u = new URL(window.fakeMode === 'fail' ? r.failUrl : r.successUrl);
              const add = window.fakeMode === 'fail'
                ? { code: 'REJECT_CARD_COMPANY', message: '카드사에서 거절했습니다.', orderId: r.orderId }
                : { paymentKey: 'pk', orderId: r.orderId, amount: r.amount.value + (window.fakeMode === 'tampered' ? -1000 : 0) };
              for (const [k, v] of Object.entries(add)) u.searchParams.set(k, v);
              location.href = u.href;
            } }) }); window.TossPayments.ANONYMOUS = 'ANONYMOUS';`,
          }),
    );
    const p = await ctx.newPage();
    p.setDefaultTimeout(8000);
    p.on('pageerror', (e) => ok(String(e), false));
    await p.goto(U + '#/a4', { waitUntil: 'networkidle' });
    return p;
  }
  async function pay(p) {
    await p.setInputFiles(T('body-file-input'), `${__dirname}/sample-6p.pdf`);
    await p.check('[data-testid=copyright-agree]');
    await p.waitForSelector(T('body-file-row'));
    if (await p.isVisible(T('order-step-4'))) await p.click(T('order-step-4'));
    await p.fill(T('order-name'), '홍길동');
    await p.fill(T('order-phone'), '01012345678');
    await p.fill(T('order-email'), 'hong@example.com');
    await p.fill(T('order-address'), '서울');
    await p.click(T('order-agree'));
    await p.click(T('order-refund-agree'));
    await p.click(T('submit-order'));
    await p.waitForSelector(T('payment-step'));
    const label = await p.innerText(T('confirm-payment'));
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/pay-step-${p.viewportSize().width}.png` });
    await p.click(T('confirm-payment'));
    return Number(label.replace(/\D/g, ''));
  }
  const request = (p) => p.evaluate(() => JSON.parse(sessionStorage.getItem('fakeRequest')));

  let p = await open('success');
  let total = await pay(p);
  await p.waitForSelector(T('pay-result'));
  const r = await request(p);
  ok('시험용 키만 씀', r.key.startsWith('test_'), r.key);
  ok('보낸 금액 = 버튼 금액', r.amount.value === total && r.amount.currency === 'KRW', JSON.stringify(r.amount));
  ok('주문번호 형식(6~64자)', /^[A-Za-z0-9_=-]{6,64}$/.test(r.orderId), r.orderId);
  ok('이름·연락처·메일·주소는 안 보냄', !/홍길동|01012345678|hong@|서울/.test(JSON.stringify(r)));
  ok('성공 안내', (await p.getAttribute(T('pay-result'), 'data-result')) === 'success');
  ok('돈이 안 나간다고 안내', (await p.innerText(T('pay-result'))).includes('돈이 나가지 않고'));
  ok('승인 전이라 결제 완료로 안 바꿈', (await p.innerText(T('history-order'))).includes('결제 확인 대기'));
  ok('주소에서 결제 값 지움', !p.url().includes('paymentKey') && p.url().includes('#/history'), p.url());
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/pay-success.png` });
  await p.reload({ waitUntil: 'networkidle' });
  ok('새로고침하면 안내 사라짐', !(await p.locator(T('pay-result')).count()));

  p = await open('tampered');
  await pay(p);
  await p.waitForSelector(T('pay-result'));
  await p.waitForSelector(T('history-order'));
  ok('금액이 다르면 거절', (await p.innerText(T('pay-result'))).includes('주문 금액과 달라'));

  p = await open('fail');
  await pay(p);
  await p.waitForSelector(T('pay-result'));
  ok('실패 이유와 다시 결제', (await p.innerText(T('pay-result'))).includes('카드사에서 거절') && (await p.locator('[data-testid^=history-pay-]').count()) === 1);
  const first = (await request(p)).orderId;
  await p.evaluate(() => { window.fakeMode = 'cancel'; });
  await p.click('[data-testid^=history-pay-]');
  await p.waitForFunction((id) => JSON.parse(sessionStorage.getItem('fakeRequest')).orderId !== id, first);
  ok('다시 결제할 때 새 번호', true);

  p = await open('cancel', 1280);
  await pay(p);
  await p.waitForSelector(T('receipt'));
  await p.waitForFunction(() => document.querySelector('[data-testid=toast]')?.textContent.includes('결제창을 닫았어요'));
  ok('창을 닫으면 접수증에 [결제하기]', await p.isEnabled(T('receipt-pay')));
  ok('결제 전에는 접수 완료로 안 보임', (await p.innerText(T('receipt-title'))).includes('결제가 남았어요'));

  p = await open('blocked');
  await pay(p);
  await p.waitForFunction(() => document.querySelector('[data-testid=toast]')?.textContent.includes('열지 못했어요'));
  ok('결제창을 못 불러와도 주문은 남음', await p.isVisible(T('receipt-pay')));
  ok('못 열었을 때도 결제가 남았다고 보임', (await p.innerText(T('receipt-title'))).includes('결제가 남았어요'));
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/pay-not-opened.png` });

  for (const width of [360, 1280]) {
    p = await open('success', width);
    await p.click(T('terms-link'));
    ok(`${width} 이용약관`, (await p.innerText(T('page-terms'))).includes('10. 분쟁 해결'));
    await p.click(T('refund-link'));
    ok(`${width} 배송·취소·환불`, (await p.innerText(T('page-terms'))).includes('불량·오타·누락'));
    ok(`${width} 가로 넘침 없음`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/terms-${width}.png`, fullPage: true });
    await p.click(T('privacy-link'));
    ok(`${width} 처리방침에 토스`, (await p.innerText(T('privacy-toss'))).includes('토스페이먼츠'));
  }
  await browser.close();
})();
