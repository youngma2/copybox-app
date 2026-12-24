// 명함 [직접 만들기] 편집 화면: 틀 채우기, 끌기·자석·크기·확대·되돌리기, 확인 안내, 인쇄 PDF, 주문·다시 주문
// 사용: npm run build && npx vite preview --port 4175 후 node scripts/verify-card-design.cjs [BASE] [PDF를 남길 폴더]
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { chromium } = require('playwright');
const { PDFDocument, PDFName, PDFRawStream } = require('pdf-lib');

(async () => {
  const U = process.argv[2] || 'http://127.0.0.1:4175/';
  const out = process.argv[3];
  const T = (id) => `[data-testid=${id}]`;
  const ok = (name, pass, extra = '') => { console.log(pass ? 'PASS' : 'FAIL', name, pass ? '' : extra); if (!pass) process.exitCode = 1; };
  const browser = await chromium.launch();

  for (const [width, height] of [[360, 740], [1280, 900]]) {
    const phone = width < 1024;
    const tag = `[${width}]`;
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: phone, isMobile: phone });
    await context.addInitScript(() => {
      localStorage.setItem('copybox.notice.dismissUntil', String(Date.now() + 9e9));
      // 주문할 때 만들어지는 인쇄 PDF를 시험에서 열어 보려고 붙잡아 둡니다.
      const Real = window.File;
      window.File = class extends Real {
        constructor(parts, name, options) { super(parts, name, options); if (/직접꾸민명함/.test(name)) window.madeCard = this; }
      };
    });
    await context.route('https://js.tosspayments.com/**', (route) => route.abort());
    let fontsBlocked = false;
    await context.route('**/*.woff', (route) => (fontsBlocked ? route.abort() : route.continue()));
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', (error) => ok(`${tag} 화면 오류 ${error}`, false));
    const see = (id) => page.locator(T(id)).first().isVisible();
    const next = async () => { if (phone) { await page.click(T('step-next')); await page.waitForTimeout(250); } };
    const glyphs = () => page.waitForSelector(`${T('design-canvas')}[data-ready=true]`);
    const box = async (id) => { const b = await page.locator(`${T('design-canvas')} [data-item="${id}"]`).boundingBox(); return { ...b, cx: b.x + b.width / 2, cy: b.y + b.height / 2 }; };
    const pick = async (id) => { const b = await box(id); await page.mouse.click(b.cx, b.cy); };
    const drag = async (from, to, { hold } = {}) => {
      await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(to.x, to.y, { steps: 8 });
      if (hold) await hold();
      await page.mouse.up(); await page.waitForTimeout(60);
    };
    const mm = async (id) => Number(await page.inputValue(T(id)));

    await page.goto(`${U}#/card`);
    await page.click(T('card-ai-mode-manual'));
    await next();
    ok(`${tag} AI에게 줄 칸(분위기·추가 문구)은 없음`, !(await page.locator(T('card-info-mood')).count()) && !(await page.locator(T('card-text')).count()));

    // 아무것도 안 적으면 예시가 들어가고 끝낼 수 없음
    await next();
    if (phone) { await page.waitForSelector(T('card-template-plain')); await page.click(T('step-next')); ok(`${tag} 안 꾸미면 못 넘어감`, await see('card-design-error')); }
    await page.click(T('card-template-center'));
    await glyphs();
    await page.click(T('design-done'));
    ok(`${tag} 예시 글자가 남으면 못 끝냄`, (await page.innerText(T('design-note'))).includes('예시 글자') && (await see('design-editor')));
    if (phone) await page.goBack(); else await page.click(T('design-close'));
    await page.waitForSelector(T('design-editor'), { state: 'detached' });
    ok(`${tag} 닫으면 디자인 단계 그대로`, await see('card-design-open'));

    // 적은 글자가 틀에 채워짐
    if (phone) await page.click(T('step-prev'));
    const info = { name: '김하늘', title: '대표', company: '하늘베이커리', phone: '010-1234-5678', email: 'sky@example.com' };
    for (const [key, value] of Object.entries(info)) await page.fill(T(`card-info-${key}`), value);
    await page.fill(T('card-info-address'), '경기도 고양시 일산동구 중앙로 1234');
    await next();
    await page.click(T('card-design-open'));
    await glyphs();
    await page.click(T('design-template-plain'));
    await glyphs();
    ok(`${tag} 적은 글자 6개가 모두 들어감`, (await page.locator(`${T('design-canvas')} [data-item]`).count()) === 6);

    // 끌어 옮기기 + 자석
    const start = await box('name');
    const canvas = await page.locator(T('design-canvas')).boundingBox();
    const middle = canvas.x + canvas.width / 2;
    await drag({ x: start.cx, y: start.cy }, { x: middle + 3, y: start.cy - 2 }, { hold: async () => ok(`${tag} 가운데에 붙고 분홍 선이 보임`, (await page.locator(T('design-snap-x')).count()) === 1) });
    const moved = await box('name');
    ok(`${tag} 글자가 명함 한가운데로`, Math.abs(moved.cx - middle) < 1.5, `${moved.cx} ${middle}`);
    ok(`${tag} 손을 떼면 선이 사라짐`, !(await page.locator(T('design-snap-x')).count()));
    await page.click(T('design-tab-place'));
    const pageX = await mm('design-x');
    await page.click(T('design-undo'));
    ok(`${tag} 끌기 한 번이 되돌리기 한 번`, Math.abs((await box('name')).x - start.x) < 0.6 && (await mm('design-x')) === 6);
    await page.click(T('design-redo'));
    ok(`${tag} 다시 하기`, (await mm('design-x')) === pageX);
    await page.fill(T('design-x'), '10');
    await page.keyboard.press('Enter');
    ok(`${tag} 숫자(mm)로 옮기기`, (await mm('design-x')) === 10);
    await page.click(T('design-align-right'));
    await page.click(T('design-nudge-left'));
    ok(`${tag} 오른쪽 맞춤 뒤 조금 왼쪽`, (await mm('design-x')) > 50 && (await box('name')).x > middle);

    // 크기: 손잡이와 단추
    await page.click(T('design-tab-size'));
    const before = parseFloat(await page.innerText(T('design-size-label')));
    const grip = await page.locator(T('design-grip')).boundingBox();
    await drag({ x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 }, { x: grip.x + grip.width / 2 + 24, y: grip.y + grip.height / 2 + 8 });
    const after = parseFloat(await page.innerText(T('design-size-label')));
    ok(`${tag} 손잡이로 커짐`, after > before, `${before} ${after}`);
    await page.click(T('design-smaller'));
    ok(`${tag} 단추로 0.5씩`, parseFloat(await page.innerText(T('design-size-label'))) === after - 0.5);
    await page.click(T('design-tab-font'));
    await page.click(T('design-font-myeongjo'));
    await glyphs();
    await page.click(T('design-tab-color'));
    await page.click(T('design-color-b8262c'));
    ok(`${tag} 색 바꾸기`, (await page.getAttribute(`${T('design-canvas')} [data-item=name]`, 'fill')).toUpperCase() === '#B8262C');

    // 두 손가락 확대
    if (phone) {
      const cdp = await context.newCDPSession(page);
      const at = await box('email');
      const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
      const wide = (await box('company')).width;
      const spot = (await page.locator(`${T('design-canvas')} [data-item=email]`).getAttribute('transform'));
      await touch('touchStart', [[at.cx, at.cy]]);
      await touch('touchMove', [[at.cx + 12, at.cy + 9]]);
      await touch('touchStart', [[at.cx + 12, at.cy + 9], [at.cx + 60, at.cy + 9]]);
      for (let step = 1; step <= 6; step += 1) await touch('touchMove', [[at.cx + 12 - step * 5, at.cy + 9], [at.cx + 60 + step * 5, at.cy + 9]]);
      await touch('touchEnd', []);
      await page.waitForTimeout(100);
      ok(`${tag} 두 손가락으로 확대`, (await box('company')).width > wide * 1.5);
      ok(`${tag} 확대하다 글자가 밀리지 않음`, (await page.locator(`${T('design-canvas')} [data-item=email]`).getAttribute('transform')) === spot);
      while (await page.isEnabled(T('design-zoom-out'))) await page.click(T('design-zoom-out'));
      ok(`${tag} 다시 전체 보기`, Math.abs((await box('company')).width - wide) < 0.6);
      // 손가락 끌기도 자석에 붙음
      const c = await box('company');
      await touch('touchStart', [[c.cx, c.cy]]);
      for (let step = 1; step <= 8; step += 1) await touch('touchMove', [[c.cx + ((middle - c.cx) * step) / 8, c.cy]]);
      await touch('touchEnd', []);
      await page.waitForTimeout(100);
      ok(`${tag} 손가락으로 끌어 가운데로`, Math.abs((await box('company')).cx - middle) < 1.5);
    }

    // 글자 고치기: 인쇄할 수 없는 글자, 빈 글자 넣기
    await pick('phone');
    await page.click(T('design-tab-text'));
    await page.fill(T('design-text'), '010-1234-5678 😀');
    await glyphs();
    await page.click(T('design-done'));
    ok(`${tag} 글꼴에 없는 글자는 막음`, (await page.innerText(T('design-note'))).includes('😀'), await page.innerText(T('design-note')));
    await page.fill(T('design-text'), '010-9999-0000');
    await glyphs();
    await pick('title');
    await page.click(T('design-remove'));
    ok(`${tag} 빼기`, !(await page.locator(`${T('design-canvas')} [data-item=title]`).count()));
    await page.click(T('design-tab-add'));
    await page.click(T('design-add-title'));
    ok(`${tag} 뺀 글자를 다시 넣기`, (await page.inputValue(T('design-text'))) === '대표');

    // 영어·한자 글꼴. 李(U+F9E1)는 한국 자판이 넣는 호환 한자, 硏은 붓 한자 글꼴에 없는 글자
    const drawn = () => page.getAttribute(`${T('design-canvas')} [data-item=title]`, 'd');
    const seen = new Set();
    await page.fill(T('design-text'), '代表 \uF9E1硏究 Kim');
    await glyphs();
    await page.click(T('design-tab-font'));
    for (const font of ['hanja-gothic', 'hanja-myeongjo', 'hanja-brushHanja', 'latin-playfair', 'latin-cinzel', 'latin-bebas', 'latin-josefin', 'latin-pacifico']) {
      const [group, name] = font.split('-');
      await page.click(T(`design-fonts-${group}`));
      await page.click(T(`design-font-${name}`));
      await glyphs();
      seen.add(await drawn());
    }
    ok(`${tag} 영어·한자 글꼴 8가지가 모두 다르게 나옴`, seen.size === 8 && !seen.has(null) && !seen.has(''), seen.size);
    await page.click(T('design-fonts-hanja'));
    await page.click(T('design-font-brushHanja'));
    await glyphs();
    if (out) await page.screenshot({ path: path.join(out, `fonts-${width}.png`) });

    // 로고
    await page.keyboard.press('Escape');
    if (!(await see('design-tab-add'))) await page.keyboard.press('Escape');
    await page.click(T('design-tab-add'));
    const logo = await page.evaluate(() => {
      const c = document.createElement('canvas'); c.width = 900; c.height = 450; const x = c.getContext('2d');
      x.fillStyle = '#B8262C'; x.beginPath(); x.arc(225, 225, 200, 0, 7); x.fill(); x.fillStyle = '#141414'; x.fillRect(480, 160, 380, 130);
      return c.toDataURL('image/png').split(',')[1];
    });
    await page.setInputFiles(T('design-logo-file'), { name: '로고.png', mimeType: 'image/png', buffer: Buffer.from(logo, 'base64') });
    await page.waitForSelector(`${T('design-canvas')} image`);
    ok(`${tag} 편집 화면에서 로고 넣기`, true);

    // 뒷면 → 양면
    await page.click(T('design-side-back'));
    await page.click(T('design-double'));
    await page.waitForSelector(T('design-double'), { state: 'detached' });
    await page.click(T('design-tab-palette'));
    await page.click(T('design-accent-1f6b45'));
    await glyphs();
    await page.click(T('design-side-front'));

    // 가장자리 안내는 막지 않음
    const company = await box('company');
    await drag({ x: company.cx, y: company.cy }, { x: company.cx, y: company.cy - 200 });
    await page.keyboard.press('Escape');
    await page.click(T('design-done'));
    ok(`${tag} 잘리는 글자를 알려 줌`, (await see('design-warnings')) && /잘려 나가요|잘릴 수/.test(await page.innerText(T('design-warnings'))));
    await page.click(T('design-fix'));
    ok(`${tag} [고칠게요]는 그 글자로`, await see('design-selection'));
    await page.click(T('design-undo'));
    ok(`${tag} 옆으로 넘치지 않음`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (out) await page.screenshot({ path: path.join(out, `editor-${width}.png`) });

    // 글꼴을 못 받을 때
    await pick('email');
    await page.click(T('design-tab-text'));
    fontsBlocked = true;
    await page.fill(T('design-text'), 'sky@example.com 뷁');
    await page.waitForSelector(T('design-font-retry'));
    ok(`${tag} 글꼴을 못 받으면 알려 줌`, true);
    fontsBlocked = false;
    await page.click(T('design-font-retry'));
    await glyphs();
    await page.fill(T('design-text'), 'sky@example.com');
    await glyphs();
    await page.click(T('design-done'));
    if (await see('design-warnings')) await page.click(T('design-keep'));
    await page.waitForSelector(T('card-design-done'));
    ok(`${tag} 한자가 빠지지 않아 끝낼 수 있음`, true);
    ok(`${tag} 다 꾸미면 두 면이 보임`, (await page.locator(`${T('card-design-made')} svg[data-ready]`).count()) === 2);

    // 주문
    if (phone) { await page.click(T('step-next')); ok(`${tag} 저작권 확인 전에는 못 넘어감`, await see('copyright-error')); }
    await page.check(T('copyright-agree'));
    while (phone && !(await see('order-name'))) await next();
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
    const db = await page.evaluate(() => JSON.parse(localStorage.getItem('copybox.v3.db')));
    const order = db.orders.find((row) => row.orderNumber === no);
    ok(`${tag} 양면 금액 그대로(새 금액 없음)`, (await page.locator(T('receipt-total')).first().innerText()).trim() === '24,000원');
    ok(`${tag} 꾸민 내용이 주문에 남음`, order.cardInfo.design?.front.items.some((item) => item.text === '010-9999-0000') && order.cardInfo.fileUse === 'print');
    ok(`${tag} AI 시안을 부탁하지 않음(횟수 안 씀)`, !(db.aiJobs ?? []).some((job) => job.orderId === order.id));

    // 인쇄 PDF
    const bytes = Buffer.from(await page.evaluate(async () => { const b = new Uint8Array(await window.madeCard.arrayBuffer()); let s = ''; b.forEach((v) => { s += String.fromCharCode(v); }); return btoa(s); }), 'base64');
    if (out) fs.writeFileSync(path.join(out, `card-${width}.pdf`), bytes);
    const pdf = await PDFDocument.load(bytes);
    const [front, back] = pdf.getPages();
    const size = (box) => [box.width, box.height].map((value) => Math.round((value / 72) * 254) / 10).join('x');
    ok(`${tag} PDF 두 쪽, 작업 92x52 · 재단 90x50`, pdf.getPageCount() === 2 && size(front.getSize()) === '92x52' && size(back.getTrimBox()) === '90x50');
    const text = pdf.context.enumerateIndirectObjects().flatMap(([, object]) => (object instanceof PDFRawStream && !object.dict.get(PDFName.of('Subtype')) ? [safeInflate(object.contents)] : [])).join('\n');
    ok(`${tag} 색은 모두 CMYK`, / k\b/.test(text) && !/ rg\b| g\b/.test(text));
    ok(`${tag} 글자는 모두 외곽선(글꼴 없음)`, !/\bTj\b|\bTJ\b/.test(text) && !bytes.includes('/FontFile'));
    ok(`${tag} 검은 글자는 K100`, /(^|\s)0 0 0 1 k/.test(text));
    const images = pdf.context.enumerateIndirectObjects().filter(([, object]) => object.dict?.get(PDFName.of('Subtype'))?.toString() === '/Image').map(([, object]) => object.dict.get(PDFName.of('ColorSpace')).toString());
    ok(`${tag} 로고도 CMYK`, images.includes('/DeviceCMYK') && !images.includes('/DeviceRGB'), images.join());

    // 관리 화면, 다시 주문
    await page.click(T(phone ? 'mtab-admin' : 'tab-admin'));
    ok(`${tag} 관리 화면에 직접 꾸민 명함`, (await page.locator(T(`admin-card-file-${no}`)).innerText()).includes('직접 꾸민 명함'));
    await page.click(T(phone ? 'mtab-history' : 'tab-history'));
    await page.click(T(`reorder-${no}`));
    await page.waitForTimeout(500);
    if (phone) { await next(); await next(); }
    await page.waitForSelector(T('card-design-open'));
    await page.click(T('card-design-open'));
    await glyphs();
    await pick('phone');
    await page.click(T('design-tab-text'));
    ok(`${tag} 다시 주문하면 꾸민 명함을 이어서 고침`, (await page.inputValue(T('design-text'))) === '010-9999-0000');
    await context.close();
  }
  await browser.close();
})().catch((error) => { console.error('FAIL', error); process.exit(1); });

function safeInflate(contents) {
  try { return zlib.inflateSync(Buffer.from(contents)).toString('latin1'); } catch { return Buffer.from(contents).toString('latin1'); }
}
