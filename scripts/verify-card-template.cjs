// 명함 [템플릿 고르기]: 고르면 바로 완성, 업종 순서와 그림, 색, 빈칸 안내, 조금 고치기, 방법을 오가도 남는 것, 인쇄 PDF, 다시 주문
// 사용: npm run build && npx vite preview --port 4175 후 node scripts/verify-card-template.cjs [BASE] [PDF·화면을 남길 폴더]
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const zlib = require('node:zlib');
const { PDFDocument, PDFRawStream } = require('pdf-lib');

const U = process.argv[2] || 'http://127.0.0.1:4175/';
const out = process.argv[3];
const T = (id) => `[data-testid=${id}]`;
const ok = (name, pass, extra = '') => { console.log(pass ? 'PASS' : 'FAIL', name, pass ? '' : extra); if (!pass) process.exitCode = 1; };
const INFO = { name: '김하늘', title: '대표', company: '하늘헤어', industry: '미용실', phone: '010-1234-5678', email: 'sky@example.com' };
const HARD = [
  ['짧게', { name: '이솔', title: '', company: '', industry: '', phone: '010-1234-5678', email: '' }, ''],
  ['길게', { name: '남궁하늘바다', title: '대표이사 겸 수석연구원', company: '주식회사 푸른하늘디자인연구소', industry: '인테리어', phone: '010-1234-5678', email: 'purunhaneul.design@example.com' }, '경기도 고양시 일산동구 중앙로 1234, 무지개빌딩 가동 1203호 (장항동)'],
  ['로고', INFO, '경기도 고양시 일산동구 중앙로 1234', '<svg xmlns="http://www.w3.org/2000/svg" width="1800" height="700" viewBox="0 0 180 70"><circle cx="35" cy="35" r="30" fill="#0F5E66"/><path d="M80 20h90v12H80zM80 40h60v10H80z" fill="#141414"/></svg>'],
];

async function open(browser, width) {
  const phone = width < 1024;
  const context = await browser.newContext({ viewport: { width, height: phone ? 740 : 900 }, hasTouch: phone, isMobile: phone, deviceScaleFactor: out ? 2 : 1 });
  await context.addInitScript(() => {
    localStorage.setItem('copybox.notice.dismissUntil', String(Date.now() + 9e9));
    const Real = window.File;
    window.File = class extends Real {
      constructor(parts, name, options) { super(parts, name, options); if (/직접꾸민명함/.test(name)) window.madeCard = this; }
    };
  });
  await context.route('https://js.tosspayments.com/**', (route) => route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', (error) => ok(`[${width}] 화면 오류 ${error}`, false));
  await page.goto(`${U}#/card`);
  const next = async () => { if (phone) { await page.click(T('step-next')); await page.waitForTimeout(250); } };
  const prev = async () => { if (phone) { await page.click(T('step-prev')); await page.waitForTimeout(250); } };
  const fill = async (info, address = '') => { for (const [key, value] of Object.entries(info)) await page.fill(T(`card-info-${key}`), value); await page.fill(T('card-info-address'), address); };
  return { context, page, phone, next, prev, fill };
}

/** 고르고, 완성되고, 색 바꾸고, 고치고, 주문까지 */
async function flow(browser, width) {
  const { context, page, phone, next, prev, fill } = await open(browser, width);
  const tag = `[${width}]`;
  const count = (id) => page.locator(T(id)).count();
  const done = () => page.waitForSelector(T('card-design-done')).then(() => true, () => false);
  const shot = async (name) => { if (out) await page.screenshot({ path: path.join(out, `${name}-${width}.png`) }); };

  ok(`${tag} 만드는 방법 세 가지`, (await page.locator(`${T('card-make-choice')} [role=radio]`).allInnerTexts()).map((row) => row.split('\n')[0]).join() === '직접 제작,AI로 만들기,템플릿 고르기');
  await page.click(T('card-make-template'));
  ok(`${tag} 완성된 파일 칸은 [직접 제작]에만`, (await count('uploader')) === 0 && (await page.locator('text=분위기를 골라 주세요').count()) === 0);
  await shot('1-방법');
  await next();
  ok(`${tag} 업종 칸은 있음`, (await count('card-info-industry')) === 1);

  // 아무것도 안 적고 고르면 예시, 내용을 적으라고 안내
  await next();
  await page.click(T('card-gallery-slant'));
  await page.waitForSelector(T('card-gallery-fill'));
  ok(`${tag} 예시 글자로는 완성이 아님`, (await count('card-design-done')) === 0);
  if (phone) { await page.click(T('step-next')); ok(`${tag} 완성 전에는 못 넘어감`, await page.isVisible(T('card-design-error'))); }
  await page.click(T('card-gallery-fill'));
  await page.waitForTimeout(400);
  ok(`${tag} 내용 칸으로 감`, await page.isVisible(T('card-info-name')));
  await fill(INFO, '경기도 고양시 일산동구 중앙로 1234');
  await next();
  ok(`${tag} 적고 나면 저절로 완성`, await done());
  await shot('3-고른뒤');
  await page.click(T('card-gallery-browse'));
  const order = await page.locator('[data-testid^=card-gallery-][aria-pressed]').evaluateAll((rows) => rows.map((row) => row.dataset.testid));
  ok(`${tag} 미용실에 맞는 것이 먼저, 처음엔 여섯`, order.length === 6 && ['card-gallery-arch', 'card-gallery-sign'].every((id) => order.slice(0, 2).includes(id)), order.join());
  if (out) { await page.waitForTimeout(1200); await shot('2-고르기'); }
  await page.click(T('card-gallery-more'));
  ok(`${tag} 더 보기`, (await page.locator('[data-testid^=card-gallery-][aria-pressed]').count()) > 6);
  await page.click(T('card-gallery-arch'));
  await done();
  const icon = () => page.locator(`${T('card-gallery-picked')} svg svg path`).last().getAttribute('d');
  const hair = await icon();

  await page.click(T('card-gallery-color-1f6b45'));
  const fills = () => page.locator(`${T('card-gallery-picked')} svg path`).evaluateAll((rows) => rows.map((row) => row.getAttribute('fill')));
  ok(`${tag} 색 바꾸기, 완성 그대로`, (await fills()).includes('#1F6B45') && (await done()));

  // 업종을 바꾸면 그림도
  await prev();
  await page.fill(T('card-info-industry'), '빵집');
  await next();
  await done();
  ok(`${tag} 업종을 바꾸면 그림이 바뀌고 색은 그대로`, (await icon()) !== hair && (await fills()).includes('#1F6B45'));

  // 조금 고치기
  await page.click(T('card-design-open'));
  await page.waitForSelector(`${T('design-canvas')}[data-ready=true]`);
  ok(`${tag} 편집 화면의 틀도 템플릿`, (await count('design-template-arch')) === 1 && (await count('design-template-plain')) === 0);
  const at = await page.locator(`${T('design-canvas')} [data-item=title]`).boundingBox();
  await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
  await page.fill(T('design-text'), '원장');
  await page.waitForSelector(`${T('design-canvas')}[data-ready=true]`);
  await page.click(T('design-done'));
  if (await count('design-keep')) await page.click(T('design-keep'));
  ok(`${tag} 고친 뒤에도 완성`, await done());
  await shot('4-고친뒤');

  // 다른 방법을 보고 와도 남음
  await prev(); await prev();
  await page.click(T('card-make-draw'));
  await next(); await next();
  ok(`${tag} [직접 제작]은 따로 시작, 빈 명함도 있음`, (await count('card-template-blank')) === 1 && (await count('card-design-made')) === 0);
  await prev(); await prev();
  await page.click(T('card-make-template'));
  await next(); await next();
  ok(`${tag} 템플릿으로 돌아오면 그대로`, await done());

  // 주문
  await page.check(T('copyright-agree'));
  while (phone && !(await page.isVisible(T('order-name')))) await next();
  const values = { name: '김하늘', phone: '01012345678', email: 'sky@example.com', address: '경기도 고양시 일산동구 중앙로 1234' };
  for (const [id, value] of Object.entries(values)) await page.fill(T(`order-${id}`), value);
  for (const id of ['order-agree', 'order-refund-agree', 'submit-order', 'confirm-payment']) await page.click(T(id));
  await page.waitForSelector(T('receipt'));
  const no = (await page.locator(T('receipt-order-no')).first().innerText()).trim();
  const db = await page.evaluate(() => JSON.parse(localStorage.getItem('copybox.v3.db')));
  const { cardInfo, id } = db.orders.find((row) => row.orderNumber === no);
  ok(`${tag} 주문에 템플릿 이름과 업종이 남음`, cardInfo.design?.made === 'template' && cardInfo.design.template === 'arch' && cardInfo.design.trade === 'bakery' && !cardInfo.make);
  ok(`${tag} AI 시안을 부탁하지 않음(횟수 안 씀)`, cardInfo.fileUse === 'print' && !(db.aiJobs ?? []).some((job) => job.orderId === id));
  const bytes = Buffer.from(await page.evaluate(async () => { const b = new Uint8Array(await window.madeCard.arrayBuffer()); let s = ''; b.forEach((v) => { s += String.fromCharCode(v); }); return btoa(s); }), 'base64');
  if (out) fs.writeFileSync(path.join(out, `template-${width}.pdf`), bytes);
  const pdf = await PDFDocument.load(bytes);
  const streams = pdf.context.enumerateIndirectObjects().flatMap(([, object]) => (object instanceof PDFRawStream ? [zlib.inflateSync(Buffer.from(object.contents)).toString('latin1')] : [])).join('\n');
  ok(`${tag} 인쇄 PDF 한 쪽, 그림까지 모두 CMYK`, pdf.getPageCount() === 1 && / k\b/.test(streams) && !/ rg\b| g\b/.test(streams));

  // 관리 화면, 다시 주문
  await page.click(T(phone ? 'mtab-admin' : 'tab-admin'));
  ok(`${tag} 관리 화면에 템플릿으로 만든 명함`, (await page.locator(T(`admin-card-file-${no}`)).innerText()).includes('템플릿으로 만든 명함'));
  await page.click(T(phone ? 'mtab-history' : 'tab-history'));
  await page.click(T(`reorder-${no}`));
  await page.waitForTimeout(500);
  await next(); await next();
  ok(`${tag} 다시 주문하면 그 템플릿 그대로`, (await done()) && (await page.getAttribute(T('card-make-template'), 'aria-checked')) === 'true');
  ok(`${tag} 옆으로 넘치지 않음`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  return { context };
}

/** 어려운 글자를 모든 템플릿에 — 겹치거나 잘리지 않는지 */
async function hard(browser, [label, info, address, logo], size) {
  const { context, page, fill } = await open(browser, 1280);
  await page.click(T('card-make-template'));
  await page.click(T(`card-size-${size}`));
  await page.click(T('card-print-double4'));
  await fill(info, address);
  if (logo) {
    await page.setInputFiles(T('card-ai-logo-album'), { name: 'logo.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(logo) });
    await page.waitForSelector(T('card-ai-logo-preview'));
  }
  await page.click(T('card-gallery-more'));
  const ids = await page.locator('[data-testid^=card-gallery-][aria-pressed]').evaluateAll((rows) => rows.map((row) => row.dataset.testid));
  const bad = [];
  for (const id of ids) {
    await page.click(T(id));
    const good = await page.waitForSelector(T('card-design-done')).then(() => true, () => false);
    const notes = (await page.locator(T('card-gallery-problems')).count()) ? await page.innerText(T('card-gallery-problems')) : '';
    if (!good || notes) bad.push(`${id}: ${notes || '완성 안 됨'}`);
    if (out) await page.locator(`${T('card-gallery-picked')} > div`).first().screenshot({ path: path.join(out, `${label}-${size}-${id.slice(13)}.png`) });
    await page.click(T('card-gallery-browse'));
  }
  ok(`${label} ${size}: 템플릿 ${ids.length}가지 모두 겹치거나 잘리는 글자 없음`, bad.length === 0, `\n  ${bad.join('\n  ')}`);
  await context.close();
}

(async () => {
  const browser = await chromium.launch();
  const flows = [360, 1280].map(async (width) => {
    const { context } = await flow(browser, width);
    await context.close();
  });
  await Promise.all([...flows, ...HARD.flatMap((row) => ['standard', 'mini'].map((size) => hard(browser, row, size)))]);
  await browser.close();
})().catch((error) => { console.error('FAIL', error); process.exit(1); });
