// [접수]와 취소 데모 흐름 — 사용: npm run build && npx vite preview --port 4175 후 node scripts/verify-accept-cancel.cjs [BASE] [그림 폴더]
const { chromium, devices } = require('playwright');
(async () => {
  const BASE = process.argv[2] || 'http://127.0.0.1:4175/';
  const SHOTS = process.argv[3];
  const browser = await chromium.launch();
  const { defaultBrowserType, ...iphone } = devices['iPhone 13'];
  let failed = 0;
  const ok = (label, cond, detail = '') => {
    console.log(`${cond ? 'PASS' : 'FAIL'} ${label}${cond ? '' : ` ${detail}`}`);
    if (!cond) failed += 1;
  };
  const T = (id) => `[data-testid=${id}]`;

  async function flow(tag, options) {
    const context = await browser.newContext({ deviceScaleFactor: 2, ...options });
    context.setDefaultTimeout(10000);
    await context.route('https://js.tosspayments.com/**', (route) => route.abort());
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => /TossPayments/.test(String(error)) || errors.push(String(error)));
    const see = (id) => page.locator(T(id)).isVisible();
    const phone = Boolean(options.isMobile);
    const shot = async (name, target) => {
      if (!SHOTS) return;
      await page.waitForFunction(() => !document.querySelector('[data-testid=toast]')).catch(() => {});
      const size = page.viewportSize();
      await page.setViewportSize({ width: size.width, height: 2600 });
      await page.waitForTimeout(300);
      await (target ? page.locator(target) : page).screenshot({ path: `${SHOTS}/${tag}_${name}.png` });
      await page.setViewportSize(size);
    };
    const tab = async (name, no) => {
      await page.goto(`${BASE}#/${name}`);
      await page.locator(`[data-order-number="${no}"]`).waitFor();
      await page.waitForTimeout(300);
    };
    const closeNotice = async () => {
      await page.waitForTimeout(1000);
      const close = page.locator(T('notice-close'));
      if (await close.count()) await close.first().click();
    };
    const next = async () => {
      for (let step = 0; phone && step < 8 && !(await see('order-name')); step += 1) {
        await page.locator(T('step-next')).click();
        await page.waitForTimeout(300);
      }
    };
    const order = async (name) => {
      await page.fill(T('order-name'), name);
      await page.fill(T('order-phone'), '01012345678');
      await page.fill(T('order-email'), 'example@example.com');
      if (await see('order-address')) await page.fill(T('order-address'), '경기도 고양시 예시로 1');
      const consent = await page.locator('body').innerText();
      await page.click(T('order-agree'));
      await page.click(T('order-refund-agree'));
      await page.click(T('submit-order'));
      await page.click(T('confirm-payment'));
      await page.waitForSelector(T('receipt'));
      return { no: (await page.innerText(T('receipt-order-no'))).trim(), consent };
    };
    const print = async () => {
      await page.goto(`${BASE}#/print`);
      await page.reload();
      await closeNotice();
      await page.locator('input[type=file]').first().setInputFiles(`${__dirname}/sample-6p.pdf`);
      await page.check(T('copyright-agree'));
      await page.waitForTimeout(1200);
      await next();
      return order('김예시');
    };
    const pay = (no) => page.click(T(`admin-payment-${no}`));

    // ── 접수 전: 손님이 바로 취소
    const first = await print();
    ok(`${tag} 동의 문구: 접수 전 취소·접수 뒤 요청`, /접수하기 전에는/.test(first.consent) && first.consent.includes('받아들여지지 않을 수 있어요'));
    await tab('history', first.no);
    await page.click(T(`cancel-${first.no}`));
    await shot('손님_주문취소', T(`cancel-box-${first.no}`));
    await page.click(T(`cancel-yes-${first.no}`));
    await page.waitForSelector(T(`canceled-${first.no}`));
    ok(`${tag} 접수 전 [주문 취소]는 바로 취소됨`, !(await see(`history-pay-${first.no}`)) && !(await see(`cancel-${first.no}`)));
    await tab('admin', first.no);
    ok(`${tag} 취소한 주문은 접수할 수 없음`, !(await see(`admin-accept-${first.no}`)) && !(await see(`admin-status-${first.no}-printing`)) && (await see(`admin-canceled-${first.no}`)));

    // ── 접수 뒤: 요청만, 거절
    const second = await print();
    await tab('admin', second.no);
    const card = `[data-order-number="${second.no}"]`;
    ok(`${tag} 접수 전에는 파일 잠금 안내`, await page.locator(`${card} ${T('admin-files-locked')}`).isVisible());
    ok(`${tag} 접수 전에는 상태를 못 바꿈`, !(await see(`admin-status-${second.no}-done`)));
    await page.click(T(`admin-accept-${second.no}`));
    ok(`${tag} 결제 확인 전이면 접수할 때 알림`, await see('admin-accept-unpaid'));
    await page.click(`${T(`admin-accept-box-${second.no}`)} >> text=아니요`);
    await pay(second.no);
    await page.waitForTimeout(400);
    await shot('관리자_접수전', card);
    await page.click(T(`admin-accept-${second.no}`));
    ok(`${tag} 결제를 확인했으면 알림 없음`, !(await see('admin-accept-unpaid')));
    await shot('관리자_접수확인', T(`admin-accept-box-${second.no}`));
    await page.click(T(`admin-accept-yes-${second.no}`));
    await page.waitForSelector(T(`admin-status-${second.no}-done`));
    ok(`${tag} 접수하면 파일 잠금이 풀림`, !(await page.locator(`${card} ${T('admin-files-locked')}`).count()));
    await tab('history', second.no);
    ok(`${tag} 접수 뒤에는 [주문 취소]가 없음`, !(await see(`cancel-${second.no}`)) && (await see(`cancel-request-${second.no}`)));
    await page.click(T(`cancel-request-${second.no}`));
    ok(`${tag} 이유를 적어야 보냄`, await page.locator(T(`cancel-request-send-${second.no}`)).isDisabled());
    await page.fill(T(`cancel-request-text-${second.no}`), '쪽수를 잘못 올렸어요.');
    await shot('손님_취소요청', T(`cancel-box-${second.no}`));
    await page.click(T(`cancel-request-send-${second.no}`));
    await page.waitForSelector(T(`cancel-waiting-${second.no}`));
    await tab('admin', second.no);
    ok(`${tag} 관리자 취소 요청 수`, (await page.innerText(T('admin-cancel-filter'))).includes('1'));
    await page.click(T('admin-cancel-filter'));
    ok(`${tag} 취소 요청만 보기`, (await page.locator(T('admin-order')).count()) === 1);
    await shot('관리자_취소요청', card);
    await page.click(T('admin-cancel-filter'));
    await page.click(T(`admin-cancel-refuse-${second.no}`));
    await page.fill(T(`admin-cancel-refuse-text-${second.no}`), '이미 인쇄를 마쳤어요.');
    await page.click(T(`admin-cancel-refuse-yes-${second.no}`));
    await page.waitForSelector(T(`admin-cancel-refused-${second.no}`));
    await tab('history', second.no);
    ok(`${tag} 거절한 이유가 손님에게 보임`, (await page.innerText(T(`cancel-refused-${second.no}`))).includes('이미 인쇄를 마쳤어요.'));

    // ── 카피박스 잘못은 접수 뒤에도 취소·환불
    await tab('admin', second.no);
    await page.click(`${T(`admin-cancel-${second.no}`)} summary`);
    ok(`${tag} 접수 뒤에는 '손님이 부탁함'이 없음`, !(await page.locator(`${card} ${T('admin-cancel-reason-change_mind')}`).count()));
    await page.check(`${card} ${T('admin-cancel-reason-fault')}`);
    await shot('관리자_사장님취소', T(`admin-cancel-${second.no}`));
    await page.click(T(`admin-cancel-yes-${second.no}`));
    await page.waitForSelector(T(`admin-canceled-${second.no}`));
    await tab('history', second.no);
    ok(`${tag} 손님에게 카피박스 잘못과 환불 안내`, /카피박스 잘못[\s\S]*돌려드려요/.test(await page.innerText(T(`canceled-${second.no}`))));

    // ── 요청을 받아 주기
    const third = await print();
    await tab('admin', third.no);
    await pay(third.no);
    await page.click(T(`admin-accept-${third.no}`));
    await page.click(T(`admin-accept-yes-${third.no}`));
    await tab('history', third.no);
    await page.click(T(`cancel-request-${third.no}`));
    await page.fill(T(`cancel-request-text-${third.no}`), '수량을 바꾸려고요.');
    await page.click(T(`cancel-request-send-${third.no}`));
    await page.waitForSelector(T(`cancel-waiting-${third.no}`));
    await tab('admin', third.no);
    await page.click(T(`admin-cancel-accept-${third.no}`));
    await page.click(T(`admin-cancel-accept-yes-${third.no}`));
    await page.waitForSelector(T(`admin-canceled-${third.no}`));
    ok(`${tag} 받아 주면 취소됨`, (await page.innerText(T(`admin-canceled-${third.no}`))).includes('받아 줌'));

    const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    ok(`${tag} 옆으로 넘치지 않음`, !wide);
    ok(`${tag} 화면 오류 없음`, errors.length === 0, errors.join());
    await context.close();
  }

  // ── 명함: 시안을 확정해도 접수해야 인쇄 파일
  async function cardFlow() {
    const context = await browser.newContext({ viewport: { width: 1100, height: 900 }, deviceScaleFactor: 2 });
    context.setDefaultTimeout(10000);
    await context.route('https://js.tosspayments.com/**', (route) => route.abort());
    const page = await context.newPage();
    const jobs = () => page.evaluate(() => JSON.parse(localStorage.getItem('copybox.v3.db')).aiJobs.filter((job) => job.kind === 'make_print_pdf').length);
    await page.goto(`${BASE}#/card`);
    await page.waitForTimeout(1200);
    const close = page.locator(T('notice-close'));
    if (await close.count()) await close.first().click();
    await page.fill(T('card-info-name'), '홍길동');
    await page.fill(T('card-info-phone'), '010-0000-0000');
    for (const [id, value] of Object.entries({ name: '홍길동', phone: '01012345678', email: 'example@example.com', address: '경기도 고양시 예시로 1' })) await page.fill(T(`order-${id}`), value);
    for (const id of ['order-agree', 'order-refund-agree', 'submit-order', 'confirm-payment']) await page.click(T(id));
    await page.waitForSelector(T('receipt'));
    const no = (await page.innerText(T('receipt-order-no'))).trim();
    await page.click(T('tab-admin'));
    await page.waitForSelector(T(`admin-accept-box-${no}`));
    ok('명함 시안 확정 전에는 접수 못 함', await page.locator(T(`admin-accept-${no}`)).isDisabled());
    await page.click(T(`admin-payment-${no}`));
    await page.click(T('admin-demo-pc'));
    await page.waitForSelector(`${T('admin-ai-variants')} img`);
    await page.click(T(`admin-approve-proof-${no}`));
    await page.waitForTimeout(600);
    await page.click(T('tab-history'));
    await page.click(`${T(`ai-variants-${no}`)} ${T('ai-variant-1')}`);
    await page.click(T(`card-proof-confirm-${no}`));
    await page.click(T(`card-proof-confirm-yes-${no}`));
    await page.waitForSelector(T('card-proof-confirmed'));
    ok('명함 확정만으로는 인쇄 파일을 안 만듦', (await jobs()) === 0);
    ok('명함 확정한 뒤에도 접수 전이면 취소할 수 있음', await page.isVisible(T(`cancel-${no}`)));
    await page.click(T('tab-admin'));
    await page.waitForSelector(T('admin-print-waiting'));
    if (SHOTS) {
      await page.setViewportSize({ width: 1100, height: 2600 });
      await page.waitForTimeout(6000);
      await page.locator(`[data-order-number="${no}"]`).screenshot({ path: `${SHOTS}/명함_관리자_접수전.png` });
    }
    await page.click(T(`admin-accept-${no}`));
    await page.click(T(`admin-accept-yes-${no}`));
    await page.waitForSelector(T('admin-ai-pending'));
    ok('명함 접수하면 인쇄 파일 작업이 하나 생김', (await jobs()) === 1);
    await context.close();
  }

  const runs = [() => flow('PC', { viewport: { width: 1100, height: 900 } }), () => flow('휴대폰', iphone), cardFlow];
  await Promise.all(runs.map((run) => run().catch((error) => ok(`끝까지 감 ${run}`.slice(0, 40), false, String(error).slice(0, 400)))));
  await browser.close();
  console.log(failed ? `\n${failed}개 실패` : '\n모두 통과');
  process.exit(failed ? 1 : 0);
})();
