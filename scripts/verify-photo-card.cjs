// 사진 명함: 배송 완료 뒤 후기를 쓴 손님에게만(별점이 낮아도), 받은 후기 표시, 둥근 모서리와 옅은 바탕, 양면도 앞면 한 장, 휴대폰 저장, 완성 파일의 재단 여유, 밖으로 안 보냄 (PC에서 QR로 휴대폰에 옮기기는 verify-qr-drop.cjs)
// 사용: npm run build && npx vite preview --port 4175 후 node scripts/verify-photo-card.cjs [BASE] [화면을 남길 폴더]
const path = require('node:path');
const { chromium, devices } = require('playwright');
const { PDFDocument, rgb } = require('pdf-lib');

const U = process.argv[2] || 'http://127.0.0.1:4175/';
const out = process.argv[3];
const T = (id) => `[data-testid=${id}]`;
const ok = (name, pass, extra = '') => { console.log(pass ? 'PASS' : 'FAIL', name, pass ? '' : extra); if (!pass) process.exitCode = 1; };
const INFO = { name: '김하늘', title: '대표', company: '하늘헤어', industry: '미용실', phone: '010-1234-5678', email: 'sky@example.com', address: '경기도 고양시 일산동구 중앙로 1234' };
const LOGO = '<svg xmlns="http://www.w3.org/2000/svg" width="1800" height="700" viewBox="0 0 180 70"><circle cx="35" cy="35" r="30" fill="#00C800"/><path d="M80 20h90v12H80zM80 40h60v10H80z" fill="#141414"/></svg>';

/** 작업 크기(재단 여유 1mm는 빨강) 안에 파란 명함 */
async function pdfOf(widthMm, heightMm, pages) {
  const mm = 72 / 25.4;
  const pdf = await PDFDocument.create();
  for (let at = 0; at < pages; at += 1) {
    const page = pdf.addPage([widthMm * mm, heightMm * mm]);
    page.drawRectangle({ x: 0, y: 0, width: widthMm * mm, height: heightMm * mm, color: rgb(1, 0, 0) });
    page.drawRectangle({ x: mm, y: mm, width: (widthMm - 2) * mm, height: (heightMm - 2) * mm, color: at ? rgb(0, 0.6, 0) : rgb(0, 0, 1) });
  }
  return Buffer.from(await pdf.save());
}

const CASES = [
  { tag: '아이폰·템플릿·로고·양면', width: 390, double: true, share: true },
  { tag: '안드로이드·템플릿·단면', width: 390 },
  { tag: '완성 PDF·재단 여유·양면', width: 1280, double: true, file: ['card.pdf', () => pdfOf(92, 52, 2)] },
  { tag: '완성 PDF·A4', width: 1280, file: ['a4.pdf', () => pdfOf(210, 297, 1)], bad: true },
  { tag: '완성 파일·정보만 바꾸기', width: 1280, file: ['card.pdf', () => pdfOf(90, 50, 1)], edit: true },
];

async function run(browser, row) {
  const phone = row.width < 1024;
  const ok2 = (name, pass, extra) => ok(`[${row.tag}] ${name}`, pass, extra);
  const context = await browser.newContext({ viewport: { width: row.width, height: phone ? 760 : 900 }, hasTouch: phone, isMobile: phone, ...(row.share ? { userAgent: devices['iPhone 13'].userAgent } : {}), deviceScaleFactor: out ? 2 : 1 });
  await context.addInitScript((share) => {
    localStorage.setItem('copybox.notice.dismissUntil', String(Date.now() + 9e9));
    window.shared = [];
    navigator.canShare = (data) => share && data.files.length > 0;
    navigator.share = async (data) => { window.shared.push(data.files.map((file) => `${file.name}|${file.type}`)); };
  }, Boolean(row.share));
  await context.route('https://js.tosspayments.com/**', (route) => route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', (error) => ok2(`화면 오류 ${error}`, false));
  const see = (id) => page.isVisible(T(id));
  const next = async () => { if (phone) { await page.click(T('step-next')); await page.waitForTimeout(250); } };
  const tab = (name) => page.click(T(`${phone ? 'mtab' : 'tab'}-${name}`));
  const shot = async (name) => { if (!out) return; await page.waitForTimeout(4000); await page.screenshot({ path: path.join(out, `${name}-${row.width}.png`) }); };

  await page.goto(`${U}#/card`);
  if (row.double) await page.click(T('card-print-double4'));
  if (row.file) {
    await page.click(T('card-make-draw'));
    await page.setInputFiles('input[type=file][accept*=".ai"]', { name: row.file[0], mimeType: 'application/pdf', buffer: await row.file[1]() });
    await page.click(T(`card-file-use-${row.edit ? 'edit' : 'print'}`));
    if (row.edit) for (const key of ['name', 'phone']) await page.fill(T(`card-info-${key}`), INFO[key]);
  } else {
    await page.click(T('card-make-template'));
    await next();
    for (const [key, value] of Object.entries(INFO)) await page.fill(T(`card-info-${key}`), value);
    await next();
    if (row.double) {
      await page.setInputFiles(T('card-ai-logo-album'), { name: 'logo.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(LOGO) });
      await page.waitForSelector(T('card-ai-logo-preview'));
    }
    await page.click(T('card-gallery-slant'));
    await page.waitForSelector(T('card-design-done'));
  }
  await page.check(T('copyright-agree'));
  while (phone && !(await see('order-name'))) await next();
  for (const [id, value] of Object.entries({ name: '김하늘', phone: '01012345678', email: 'sky@example.com', address: INFO.address })) await page.fill(T(`order-${id}`), value);
  for (const id of ['order-agree', 'order-refund-agree', 'submit-order', 'confirm-payment']) await page.click(T(id));
  await page.waitForSelector(T('receipt'));
  const no = (await page.locator(T('receipt-order-no')).first().innerText()).trim();

  await tab('history');
  await page.waitForSelector(`[data-order-number="${no}"]`);
  ok2('주문하자마자는 단추가 없음', !(await page.locator(T(`photo-card-${no}`)).count()));
  if (row.edit) { await context.close(); return; }

  const upload = async () => {
    await tab('admin');
    await page.setInputFiles(T(`admin-proof-upload-${no}`), { name: 'proof.png', mimeType: 'image/png', buffer: await page.screenshot({ clip: { x: 0, y: 0, width: 90, height: 50 } }) });
    await page.waitForFunction((number) => { const db = JSON.parse(localStorage.getItem('copybox.v3.db')); const { id } = db.orders.find((o) => o.orderNumber === number); return db.cardProofLogs.some((log) => log.orderId === id && log.kind === 'proof'); }, no);
    await page.click(T(`admin-approve-proof-${no}`));
    await page.waitForTimeout(500);
    await tab('history');
  };
  await upload();
  await page.click(T(`card-proof-confirm-${no}`));
  await page.click(T(`card-proof-confirm-yes-${no}`));
  const admin = async (...ids) => {
    await tab('admin');
    for (const id of ids) { await page.click(T(id)); await page.waitForTimeout(400); }
    await tab('history');
    await page.waitForSelector(`[data-order-number="${no}"]`);
    await page.waitForTimeout(400);
  };
  /** 화면에 없는 상태를 저장된 주문에 바로 적습니다. 새로 열면 올린 파일이 사라져 그림을 다 본 뒤에만 씁니다. */
  const rewrite = async (what) => {
    await page.evaluate(([number, change]) => {
      const db = JSON.parse(localStorage.getItem('copybox.v3.db'));
      const order = db.orders.find((o) => o.orderNumber === number);
      if (change === 'cancel') order.status = 'canceled';
      else {
        order.status = 'printing';
        db.reviews = db.reviews.filter((review) => review.orderId !== order.id);
        db.cardProofLogs.push({ ...db.cardProofLogs.find((log) => log.orderId === order.id), id: 'test-revision', kind: 'revision', body: '글자를 키워 주세요' });
      }
      localStorage.setItem('copybox.v3.db', JSON.stringify(db));
    }, [no, what]);
    await page.reload();
    await page.waitForSelector(`[data-order-number="${no}"]`);
    await page.waitForTimeout(400);
  };
  await admin(`admin-accept-${no}`, `admin-accept-yes-${no}`, `admin-status-${no}-delivered`);
  ok2('결제가 확인되지 않으면 준다고 하지 않음', (await see('review-form-' + no)) && !(await see('review-gift-offer')));
  await admin(`admin-payment-${no}`, `admin-status-${no}-printing`);
  ok2('배송 완료 전에는 단추가 없음', !(await see(`photo-card-${no}`)) && !(await see('review-form-' + no)));
  await admin(`admin-status-${no}-delivered`);
  ok2('배송 완료 뒤에도 후기 전에는 안내만', (await see('review-gift-offer')) && !(await see(`photo-card-${no}`)));
  await page.locator(T(`review-form-${no}`)).scrollIntoViewIfNeeded();
  await shot(`0-후기전-${row.double ? '양면' : '단면'}`);
  await page.click(T('review-star-1'));
  await page.fill(T('review-body'), '색이 생각보다 어두워요');
  await page.click(T('review-submit'));
  await page.waitForSelector(T(`photo-card-${no}`));
  ok2('별 하나여도 주고, 받고 쓴 후기라고 표시', (await page.innerText(T('review-gift'))).includes('무료로 받고 쓴 후기'));
  await page.locator(T(`photo-card-${no}`)).scrollIntoViewIfNeeded();
  await shot(`1-내주문-${row.double ? '양면' : '단면'}`);

  const sent = [];
  page.on('request', (request) => { if (request.method() !== 'GET') sent.push(request.url()); });
  await page.click(T(`photo-card-open-${no}`));
  if (row.bad) {
    await page.waitForSelector(`${T('photo-card')} [role=alert]`);
    ok2('명함 한 장이 아닌 파일은 이유를 알려 줌', (await page.innerText(T('photo-card'))).includes('명함 한 장만'));
    await context.close();
    return;
  }
  await page.waitForSelector(`${T('photo-card')} img`);
  await page.waitForTimeout(300);
  await shot(`2-사진명함-${row.double ? '양면' : '단면'}`);
  const pictures = await page.locator(`${T('photo-card')} img`).evaluateAll((images) => Promise.all(images.map(async (image) => {
    await image.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: image.naturalWidth, height: image.naturalHeight });
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    const at = (x, y) => [...context.getImageData(x, y, 1, 1).data];
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    // 바탕과 다른 화소 수 (그림자는 바탕보다 조금만 어두움)
    const marks = (top, bottom) => { let n = 0; for (let y = top; y < bottom; y += 1) for (let x = 0; x < canvas.width; x += 1) if (data[(y * canvas.width + x) * 4] < 120) n += 1; return n; };
    let green = 0; let red = 0; let clear = 0;
    for (let i = 0; i < data.length; i += 4) { if (data[i + 3] < 255) clear += 1; if (data[i] < 20 && data[i + 1] > 180 && data[i + 2] < 20) green += 1; if (data[i] > 200 && data[i + 1] < 60 && data[i + 2] < 60) red += 1; }
    return { w: canvas.width, h: canvas.height, corner: at(46, 46), edge: at(canvas.width / 2, 47), middle: at(canvas.width / 2, 266), below: marks(490, canvas.height), above: marks(0, 44), back: at(4, 4), green, red, clear };
  })));
  const close = (a, b) => a.slice(0, 3).every((value, i) => Math.abs(value - b[i]) < 45);
  const paper = [221, 227, 238];
  ok2('앞면 한 장', pictures.length === 1, pictures.length);
  ok2('크기 888×532', pictures.every(({ w, h }) => w === 888 && Math.abs(h - 532) <= 1), JSON.stringify(pictures.map(({ w, h }) => [w, h])));
  ok2('모서리는 옅은 바탕, 투명한 곳 없음', pictures.every((p) => close(p.corner, paper) && close(p.back, paper) && p.clear === 0), JSON.stringify(pictures));
  ok2('명함 둘레에 아무 글자·표시 없음', pictures.every((p) => p.below === 0 && p.above === 0), JSON.stringify(pictures.map(({ below, above }) => [below, above])));
  if (row.file) ok2('재단 여유를 잘라 냄', pictures.every((p) => p.red === 0) && close(pictures[0].edge, [0, 0, 255]) && close(pictures[0].middle, [0, 0, 255]), JSON.stringify(pictures));
  else if (row.double) ok2('로고가 들어감', pictures.some((p) => p.green > 150), JSON.stringify(pictures));

  const saves = page.locator(T('photo-card-save'));
  if (row.share) {
    ok2('아이폰: 저장 단추 하나와 방법 안내', !(await saves.count()) && (await page.innerText(T('photo-card-hint'))).includes('이미지 저장'));
    await page.click(T('photo-card-sheet'));
    ok2('아이폰: 저장 창에 PNG 한 장', JSON.stringify(await page.evaluate(() => window.shared)) === JSON.stringify([['사진명함.png|image/png']]));
  } else {
    ok2('저장 단추 하나', (await saves.count()) === pictures.length && !(await see('photo-card-sheet')) && (await see('photo-card-hint')) === phone);
    const [download] = await Promise.all([page.waitForEvent('download'), saves.first().click()]);
    const saved = require('node:fs').readFileSync(await download.path());
    if (out) require('node:fs').writeFileSync(path.join(out, `사진명함-${row.width}.png`), saved);
    // 한글 파일 이름은 이 브라우저가 못 읽을 수 있어 단추에 적힌 이름을 봅니다.
    ok2('저장', saved.readUInt32BE(0) === 0x89504e47 && saved.readUInt32BE(16) === 888 && /^사진명함\.png$/.test(await saves.first().getAttribute('download')));
  }
  ok2(phone ? '휴대폰에는 QR이 없음' : 'PC에는 QR', phone ? !(await see('qr-receive-code')) : /#\/p\?k=/.test(await page.getAttribute(T('qr-receive-code'), 'data-url')));
  ok2('밖으로 보낸 것이 없음', sent.length === 0, sent.join());
  ok2('옆으로 넘치지 않음', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.keyboard.press('Escape');
  ok2('Esc로 닫힘', !(await page.locator(T('photo-card')).count()));

  await page.goto(`${U}#/guide?tab=reviews`);
  await page.reload();
  const listed = page.locator(`${T('review-item')}:has-text("색이 생각보다 어두워요") ${T('review-gift')}`);
  ok2('공개 후기 화면에도 표시', await listed.waitFor().then(() => true, () => false));
  await shot('3-공개후기');
  await page.goto(`${U}#/history`);
  await rewrite('cancel');
  ok2('취소한 주문에는 단추가 없음', !(await see(`photo-card-${no}`)));
  if (!row.file) {
    await rewrite('revision');
    await admin(`admin-status-${no}-delivered`);
    ok2('수정 요청이 있던 주문은 디자인이 다를 수 있어 뺌', (await see(`review-form-${no}`)) && !(await see('review-gift-offer')));
  }
  await context.close();
}

(async () => {
  const browser = await chromium.launch();
  await Promise.all(CASES.map((row) => run(browser, row).catch((error) => ok(`[${row.tag}] ${error}`, false))));
  await browser.close();
})();
