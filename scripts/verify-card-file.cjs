// 명함 [자동 시안]/[직접 만들기], 완성된 파일(이대로 인쇄·내 정보만 바꾸기), 명함 사진 바탕 — 사용: npm run build && npx vite preview --port 4175 후 node scripts/verify-card-file.cjs [BASE]
const { chromium } = require('playwright');
(async () => {
  const U = process.argv[2] || 'http://127.0.0.1:4175/';
  const T = (id) => `[data-testid=${id}]`;
  const ok = (name, pass, extra = '') => { console.log(pass ? 'PASS' : 'FAIL', name, extra); if (!pass) process.exitCode = 1; };
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const PDF = { name: '내명함.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') };
  const browser = await chromium.launch();
  for (const [width, height] of [[360, 740], [1280, 900]]) {
    const phone = width < 1024;
    for (const kind of ['print', 'edit', 'photo']) {
      const context = await browser.newContext({ viewport: { width, height } });
      await context.addInitScript(() => localStorage.setItem('copybox.notice.dismissUntil', String(Date.now() + 9e9)));
      await context.route('https://js.tosspayments.com/**', (route) => route.abort());
      const page = await context.newPage();
      page.setDefaultTimeout(6000);
      const tag = `[${width} ${kind}]`;
      page.on('pageerror', (error) => ok(`${tag} 화면 오류 ${error}`, false));
      const see = (id) => page.locator(T(id)).first().isVisible();
      const next = async () => { if (phone) { await page.click(T('step-next')); await page.waitForTimeout(250); } };
      await page.goto(`${U}#/card`);
      await page.waitForSelector(T('card-ai-mode-manual'));
      ok(`${tag} 방식 고르기가 맨 위, 파일 칸은 처음에 없음`, (await see('card-make-choice')) && !(await page.getByText('완성된 명함 파일 (선택)').count()));
      if (kind === 'photo') {
        await next();
        await page.fill(T('card-info-name'), '홍길동');
        await next();
        ok(`${tag} 사진 전에는 바탕을 묻지 않음`, !(await page.locator(T('card-photo-base')).count()));
        await page.setInputFiles(T('card-ai-sample-album'), { name: 'card.png', mimeType: 'image/png', buffer: PNG });
        await page.waitForSelector(T('card-photo-base'));
        ok(`${tag} 미리 골라 두지 않음`, !(await page.locator(`${T('card-photo-base')} [aria-checked=true]`).count()));
        await page.click(T('card-photo-base-white'));
        ok(`${tag} 흰 바탕엔 안내 없음`, !(await page.locator(T('card-photo-base-note')).count()));
        await page.click(T('card-photo-base-paper'));
        ok(`${tag} 종이 색엔 안내`, await see('card-photo-base-note'));
      } else {
        await next();
        await page.fill(T('card-info-name'), '홍길동');
        if (phone) await page.click(T('step-prev'));
        await page.click(T('card-ai-mode-manual'));
        await next();
        ok(`${tag} 방식을 바꿔도 적은 글자 그대로`, (await page.inputValue(T('card-info-name'))) === '홍길동');
        await page.setInputFiles(`input[type=file][accept*=".ai"]`, PDF);
        await page.waitForSelector(T('card-file-use'));
        ok(`${tag} 파일 쓰임을 미리 골라 두지 않음`, !(await page.locator(`${T('card-file-use')} [aria-checked=true]`).count()));
        if (phone) { await next(); ok(`${tag} 안 고르면 못 넘어감`, (await see('card-file-use')) && (await see('card-file-use-error'))); }
        await page.click(T(`card-file-use-${kind}`));
        ok(`${tag} 글자 칸은 바꿀 때만`, (await see('card-info')) === (kind === 'edit'));
        if (phone) { await next(); ok(`${tag} 저작권 확인 전에는 못 넘어감`, await see('copyright-field')); }
      }
      await page.check(T('copyright-agree'));
      if (kind === 'edit' && phone) {
        await next();
        await page.click(T('step-prev'));
        await page.waitForTimeout(250);
        ok(`${tag} 이전도 3단계를 건너뜀`, await see('card-file-use'));
      }
      while (phone && !(await see('order-name'))) {
        ok(`${tag} 시안에 쓸 것 단계`, kind === 'photo' || !(await page.locator(T('card-ai-proof')).count()));
        await next();
      }
      await page.fill(T('order-name'), '홍길동');
      await page.fill(T('order-phone'), '01012345678');
      await page.fill(T('order-email'), 'hong@example.com');
      await page.fill(T('order-address'), '경기도 고양시 일산동구 중앙로 1');
      await page.click(T('order-agree'));
      await page.click(T('order-refund-agree'));
      await page.click(T('submit-order'));
      await page.click(T('confirm-payment'));
      await page.waitForSelector(T('receipt'));
      const no = (await page.locator(T('receipt-order-no')).first().innerText()).trim();
      const order = await page.evaluate(() => { return JSON.parse(localStorage.getItem('copybox.v3.db')).orders.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0]; });
      const info = order.cardInfo;
      ok(`${tag} 추가금 없음`, (await page.locator(T('receipt-total')).first().innerText()).trim() === '18,000원');
      if (kind === 'print') ok(`${tag} 그대로 인쇄로 접수, 안 쓰는 글자는 안 보냄`, info.fileUse === 'print' && info.proofSource !== 'ai' && !info.name, JSON.stringify(info));
      if (kind === 'edit') ok(`${tag} 정보만 바꾸기로 접수`, info.fileUse === 'edit' && info.proofSource === 'ai' && info.name === '홍길동', JSON.stringify(info));
      if (kind === 'photo') ok(`${tag} 바탕 답이 주문에 들어감`, info.photoBase === 'paper' && !info.fileUse, JSON.stringify(info));
      await page.click(T(phone ? 'mtab-admin' : 'tab-admin'));
      const note = await page.locator(T(`admin-card-file-${no}`)).innerText();
      ok(`${tag} 관리 화면에 보임`, note.includes({ print: '이대로 인쇄', edit: '내 정보만 바꾸기', photo: '종이 색이에요' }[kind]), note.replace(/\n/g, ' '));
      ok(`${tag} 옆으로 넘치지 않음`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await context.close();
    }
  }
  await browser.close();
})().catch((error) => { console.error('FAIL', error); process.exit(1); });
