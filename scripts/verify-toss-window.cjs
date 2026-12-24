// 진짜 토스 결제창이 뜨는지 확인(인터넷 필요) — 사용: npm run build && npx vite preview 후 node scripts/verify-toss-window.cjs [주소] [그림 폴더]
// 시험용 키라 돈은 나가지 않고, 결제창의 카드 목록이 보이는 데까지만 봅니다.
const { chromium, devices } = require('playwright');
(async () => {
  const U = process.argv[2] || 'http://127.0.0.1:4175/';
  const SHOTS = process.argv[3];
  const T = (id) => `[data-testid=${id}]`;
  const browser = await chromium.launch();
  async function check(name, options) {
    const ctx = await browser.newContext(options);
    await ctx.addInitScript(() => localStorage.setItem('copybox.notice.dismissUntil', String(Date.now() + 9e9)));
    const p = await ctx.newPage();
    p.setDefaultTimeout(15000);
    let reason = '';
    p.on('response', async (r) => {
      if (/tosspayments\.com/.test(r.url()) && r.status() >= 400) reason += ` ${r.status()} ${(await r.text().catch(() => '')).slice(0, 200)}`;
    });
    try {
      await p.goto(`${U}#/a4`, { waitUntil: 'networkidle' });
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
      await p.click(T('confirm-payment'));
      let text = '';
      for (let i = 0; i < 40 && !/신용·체크카드/.test(text); i += 1) {
        await p.waitForTimeout(500);
        const frame = p.frames().find((f) => /payment-gateway.*tosspayments\.com/.test(f.url()));
        if (frame) text = await frame.evaluate(() => document.body.innerText).catch(() => '');
      }
      const opened = /신용·체크카드/.test(text);
      console.log(opened ? 'PASS' : 'FAIL', name, '토스 결제창 카드 목록', opened ? '' : `${reason} ${text.slice(0, 200)}`);
      if (!opened) process.exitCode = 1;
    } catch (error) {
      console.log('FAIL', name, String(error).slice(0, 300), reason);
      process.exitCode = 1;
    }
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/toss-${name}.png` });
  }
  await Promise.all([check('pc', { viewport: { width: 1280, height: 900 } }), check('android', devices['Galaxy S9+'])]);
  await browser.close();
})();
