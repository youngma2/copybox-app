// 전화번호가 큰 업종 템플릿과 용지별 색: 업종 순서, 하는 일 고치기, 뒷면 권유, 용지를 바꾸면 색 빼기, 고친 뒤 바꾸면 묻기, 인쇄 PDF 의 바탕과 잉크 총량
// 사용: npm run build && npx vite preview --port 4175 후 node scripts/verify-card-calls.cjs [BASE] [화면을 남길 폴더]
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { buildSync } = require('esbuild');
const zlib = require('node:zlib');
const { chromium } = require('playwright');
const { PDFDocument, PDFRawStream } = require('pdf-lib');

const U = process.argv[2] || 'http://127.0.0.1:4175/';
const out = process.argv[3];
const T = (id) => `[data-testid=${id}]`;
const ok = (name, pass, extra = '') => { console.log(pass ? 'PASS' : 'FAIL', name, pass ? '' : extra); if (!pass) process.exitCode = 1; };
const MAX_INK = 2.35;
const CALLS = ['nightcity', 'cartons', 'cargo', 'numberplate', 'recycle', 'bricks', 'threelines'];

async function open(browser, width, { industry, company, extras = [], address = '' }) {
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
  const move = (id) => async () => { if (phone) { await page.click(T(id)); await page.waitForTimeout(250); } };
  await page.click(T('card-make-template'));
  await move('step-next')();
  for (const [key, value] of Object.entries({ name: '김하늘', title: '대표', company, industry, phone: '010-1234-5678' })) await page.fill(T(`card-info-${key}`), value);
  if (address) await page.fill(T('card-info-address'), address);
  for (const [index, [kind, value]] of extras.entries()) {
    await page.click(T('card-extra-contact-add'));
    await page.locator('select[aria-label="연락처 종류"]').nth(index).selectOption(kind);
    await page.fill(T(`card-extra-contact-${index}`), value);
  }
  return {
    context, page, phone, next: move('step-next'), prev: move('step-prev'),
    ids: () => page.locator('[data-testid^=card-gallery-][aria-pressed]').evaluateAll((rows) => rows.map((row) => row.dataset.testid.slice(13))),
    done: () => page.waitForSelector(T('card-design-done')).then(() => true, () => false),
    face: (index) => page.locator(`${T('card-gallery-picked')} svg[data-ready]`).nth(index),
    /** 그 색이 될 때까지 기다립니다 */
    turns: (index, hex) => page.waitForFunction(([at, color]) => document.querySelectorAll('[data-testid=card-gallery-picked] svg[data-ready]')[at]?.querySelector('rect')?.getAttribute('fill') === color, [index, hex], { timeout: 4000 }).then(() => true, () => false),
    bg: (index) => page.locator(`${T('card-gallery-picked')} svg[data-ready]`).nth(index).locator('rect').first().getAttribute('fill'),
  };
}

async function flow(browser, width) {
  const tag = `[${width}]`;
  const at = await open(browser, width, { industry: '대리운전', company: '가온', extras: [['kakao', 'gaondriver'], ['daangn', '가온대리']] });
  const { page, next, prev, ids, done, face, bg, turns, context } = at;
  const shot = async (name) => { if (out) { await page.waitForTimeout(700); await page.screenshot({ path: path.join(out, `${name}-${width}.png`), fullPage: true }); } };
  await next();
  const full = await ids();
  ok(`${tag} 대리운전은 밤 도심·세 줄 번호·번호판이 먼저`, ['nightcity', 'threelines', 'numberplate'].every((id) => full.slice(0, 3).includes(id)), full.join());
  await shot('고르기-스노우지');
  await page.click(T('card-gallery-nightcity'));
  ok(`${tag} 고르면 바로 완성`, await done());
  ok(`${tag} 스노우지는 바탕색 가득`, (await bg(0)) === '#14213D', await bg(0));

  // 단면이면 뒷면에 무엇이 들어가는지 보이고, 누르면 양면
  ok(`${tag} 단면이면 뒷면 권유와 금액`, /\+6,000원/.test(await page.innerText(T('card-calls-back'))));
  await shot('단면-권유');
  await page.click(T('card-calls-double'));
  await page.waitForSelector(T('card-works'));
  ok(`${tag} 누르면 뒷면이 생김`, (await page.locator(T('card-calls-back')).count()) === 0 && (await done()));

  // 하는 일 — 고치면 그림도 바뀌고, 비우면 빠짐
  const icons = () => face(1).locator('svg').count();
  const before = await icons();
  const band = () => face(0).locator('[data-item=words]').getAttribute('d');
  const words = await band();
  await page.fill(T('card-work-0'), '오토바이');
  ok(`${tag} 고쳐도 완성`, await done());
  ok(`${tag} 앞면 띠도 바뀜`, (await band()) !== words);
  await page.fill(T('card-work-3'), '');
  await page.waitForTimeout(200);
  ok(`${tag} 비우면 그림이 하나 빠짐`, (await icons()) === before - 1, `${before} → ${await icons()}`);
  await shot('고른뒤-스노우지');

  // 스노우지는 두 면 모두, 반누보·아르떼는 한 면만, 랑데뷰는 바탕을 채우지 않음
  ok(`${tag} 스노우지는 뒷면도 가득`, (await bg(1)) === '#14213D', await bg(1));
  for (const [paper, name, white] of [['banu250', '반누보', '#FFFDF5'], ['arte310', '아르떼', '#FFFFFF']]) {
    await prev(); await prev();
    await page.click(T(`card-paper-${paper}`));
    await next(); await next();
    await page.waitForTimeout(300);
    ok(`${tag} ${name}는 앞면만 가득`, (await turns(0, '#14213D')) && (await turns(1, white)) && (await done()), `${await bg(0)} ${await bg(1)}`);
    await page.click(T('card-gallery-browse'));
    ok(`${tag} ${name} 추천 차례는 스노우지와 같음`, (await ids()).join() === full.join(), (await ids()).join());
    await page.click(T('card-gallery-nightcity'));
  }
  await prev(); await prev();
  await page.click(T('card-paper-randevu240'));
  await next(); await next();
  ok(`${tag} 랑데뷰는 바탕이 종이 색`, (await turns(0, '#FBF7F0')) && (await turns(1, '#FBF7F0')) && (await done()), await bg(0));
  await shot('고른뒤-랑데뷰');
  await page.click(T('card-gallery-browse'));
  const quiet = await ids();
  ok(`${tag} 랑데뷰도 대리운전 것이 먼저`, ['nightcity', 'threelines', 'numberplate'].every((id) => quiet.slice(0, 3).includes(id)), quiet.join());
  ok(`${tag} 그다음은 색이 적은 디자인`, ['arch', 'poster', 'frame', 'seal'].some((id) => quiet.slice(3, 5).includes(id)) && !['arch', 'poster', 'frame', 'seal'].some((id) => full.slice(3, 5).includes(id)), `${full.join()} / ${quiet.join()}`);
  await shot('고르기-랑데뷰');
  if (!quiet.includes('cargo')) await page.click(T('card-gallery-more'));
  await page.click(T('card-gallery-cargo'));
  await done();

  // 고친 뒤 스노우지에서 랑데뷰로 — 마음대로 바꾸지 않고 물어봄
  await prev(); await prev();
  await page.click(T('card-paper-snow250'));
  await next(); await next();
  ok(`${tag} 스노우지로 돌아오면 색도 돌아옴`, (await turns(0, '#D8431A')) && (await done()), await bg(0));
  await page.click(T('card-design-open'));
  await page.waitForSelector(`${T('design-canvas')}[data-ready=true]`);
  const box = await page.locator(`${T('design-canvas')} [data-item=company]`).boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.fill(T('design-text'), '가온용달');
  await page.waitForSelector(`${T('design-canvas')}[data-ready=true]`);
  await page.click(T('design-done'));
  // 양면이면 뒷면을 보여 주고 한 번 더
  await page.waitForTimeout(400);
  if (await page.locator(T('design-done')).count()) await page.click(T('design-done'));
  await done();
  const change = async (paper) => { await prev(); await prev(); await page.click(T(`card-paper-${paper}`)); await next(); await next(); };
  await change('arte310');
  ok(`${tag} 고친 명함의 두 면이 모두 차 있으면 한 면만 권함`, (await page.waitForSelector(T('card-one-note')).then(() => true, () => false)) && (await bg(0)) === '#D8431A' && (await bg(1)) === '#FFF9EF', `${await bg(0)} ${await bg(1)}`);
  await shot('한면만-물어보기');
  await page.click(T('card-clear-back'));
  ok(`${tag} [앞면만 채우기]`, (await turns(1, '#FFFFFF')) && (await bg(0)) === '#D8431A' && (await page.locator(T('card-one-note')).count()) === 0 && (await done()));
  await prev(); await prev();
  await page.click(T('card-paper-randevu240'));
  await next(); await next();
  ok(`${tag} 고친 명함은 그대로 두고 물어봄`, (await page.waitForSelector(T('card-bare-note')).then(() => true, () => false)) && (await bg(0)) === '#D8431A', await bg(0));
  await shot('용지바꿈-물어보기');
  await page.click(T('card-bare'));
  ok(`${tag} [바탕색 빼기]`, (await turns(0, '#FBF7F0')) && (await page.locator(T('card-bare-note')).count()) === 0 && (await done()));

  // 주문 PDF — 종이 색은 인쇄하지 않음
  await page.check(T('copyright-agree'));
  while (at.phone && !(await page.isVisible(T('order-name')))) await next();
  for (const [id, value] of Object.entries({ name: '김하늘', phone: '01012345678', email: 'sky@example.com', address: '경기도 고양시 일산동구 중앙로 1234' })) await page.fill(T(`order-${id}`), value);
  for (const id of ['order-agree', 'order-refund-agree', 'submit-order', 'confirm-payment']) await page.click(T(id));
  await page.waitForSelector(T('receipt'));
  const bytes = Buffer.from(await page.evaluate(async () => { const b = new Uint8Array(await window.madeCard.arrayBuffer()); let text = ''; b.forEach((v) => { text += String.fromCharCode(v); }); return btoa(text); }), 'base64');
  const file = await PDFDocument.load(bytes);
  const pages = file.getPages().map((row) => {
    const parts = row.node.Contents();
    return (parts.asArray ? parts.asArray() : [parts]).map((part) => zlib.inflateSync(Buffer.from((part instanceof PDFRawStream ? part : file.context.lookup(part)).contents)).toString('latin1')).join('\n');
  });
  const inks = pages.join('\n').match(/[\d.]+ [\d.]+ [\d.]+ [\d.]+ k\b/g).map((row) => row.split(' ').slice(0, 4).reduce((sum, value) => sum + Number(value), 0));
  ok(`${tag} 인쇄 PDF 두 쪽, 잉크 총량 235% 안`, pages.length === 2 && Math.max(...inks) <= MAX_INK, `${pages.length}쪽 ${Math.max(...inks)}`);
  // 랑데뷰 종이 색 #FBF7F0 의 잉크는 0.1 이 안 되고, 트럭에서 가장 옅은 창문은 0.24
  ok(`${tag} 종이 색은 인쇄하지 않음`, Math.min(...inks) > 0.2, String(Math.min(...inks)));
  ok(`${tag} 옆으로 넘치지 않음`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await context.close();
}

/** 새 템플릿마다 — 용지와 크기를 달리해 긴 글자가 겹치거나 잘리지 않는지 */
async function each(browser, paper, size, info) {
  const at = await open(browser, 1280, info);
  const { page, done } = at;
  await page.click(T(`card-paper-${paper}`));
  await page.click(T(`card-size-${size}`));
  await page.click(T('card-print-double4'));
  await page.click(T('card-gallery-more'));
  const bad = [];
  for (const id of CALLS) {
    await page.click(T(`card-gallery-${id}`));
    const good = await done();
    const notes = (await page.locator(T('card-gallery-problems')).count()) ? await page.innerText(T('card-gallery-problems')) : '';
    if (!good || notes) bad.push(`${id}: ${notes || '완성 안 됨'}`);
    if (out) await page.locator(`${T('card-gallery-picked')} > div`).first().screenshot({ path: path.join(out, `${paper}-${size}-${id}.png`) });
    await page.click(T('card-gallery-browse'));
  }
  ok(`${paper} ${size} ${info.company}: 겹치거나 잘리는 글자 없음`, bad.length === 0, `\n  ${bad.join('\n  ')}`);
  await at.context.close();
}

/** 새 템플릿의 모든 색에서 잉크 총량 */
function ink() {
  const outfile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'card-calls-')), 'all.cjs');
  buildSync({ stdin: { contents: "export * from './src/lib/card-gallery'; export * from './src/lib/card-templates'; export * from './src/lib/card-design';", resolveDir: path.join(__dirname, '..') }, outfile, format: 'cjs', bundle: true, platform: 'node', define: { 'import.meta.env': '{"BASE_URL":"/"}' }, loader: { '.woff': 'empty', '.woff2': 'empty' } });
  const lib = require(outfile);
  const fields = [['company', '가온'], ['phone', '010-1234-5678'], ['extra0', '카톡 gaon']].map(([key, text]) => ({ key, label: key, text }));
  const sums = lib.GALLERY.filter((row) => row.calls).flatMap((row) => row.colors.flatMap((accent) => {
    const design = { ...lib.buildDesign({ template: row, size: { widthMm: 90, heightMm: 50 }, fields, logo: null, trade: row.trades[0] }), accent };
    return [design.front, design.back].flatMap((side) => [side.bg, ...side.items.flatMap((item) => item.color ?? [])].map((color) => lib.cmykOf(lib.colorOf(color, design, side)).reduce((a, b) => a + b, 0)));
  }));
  // 모든 틀에서 한 면만 채우는 용지는 두 면이 함께 차지 않음
  const twice = [...lib.TEMPLATES, ...lib.GALLERY].flatMap((template) => ['both', 'one', 'none'].map((fill) => {
    const design = lib.buildDesign({ template, size: { widthMm: 90, heightMm: 50 }, fields, logo: null, trade: 'driver', fill });
    return [`${template.id} ${fill}`, [design.front, design.back].filter((side) => lib.colorOf(side.bg, design, side).toUpperCase() !== '#FFFFFF').length, { both: 2, one: 1, none: 0 }[fill]];
  })).filter(([, count, most]) => count > most);
  ok('용지마다 바탕을 채우는 면 수', twice.length === 0, twice.join(' / '));
  // 글자색을 직접 적은 어두운 글자와 검정 포인트 색은 먹 하나로 — 네 색이 겹치면 작은 글자가 번집니다
  const blacks = lib.GALLERY.filter((row) => row.calls).flatMap((row) => {
    const design = lib.buildDesign({ template: row, size: { widthMm: 90, heightMm: 50 }, fields, logo: null, trade: row.trades[0] });
    return [design.front, design.back].flatMap((side) => side.items.flatMap((item) => (item.kind === 'text' ? [[row.id, lib.colorOf(item.color, design, side)]] : [])));
  }).filter(([, hex]) => {
    // 짙은 남색처럼 고른 색은 네 색이 맞습니다
    const rgb = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
    return Math.max(...rgb) < 60 && Math.max(...rgb) - Math.min(...rgb) < 25;
  });
  const mixed = blacks.filter(([, hex]) => lib.cmykOf(hex).join() !== '0,0,0,1');
  ok('검은 글자는 먹 하나로', blacks.length > 10 && mixed.length === 0, mixed.join(' / '));
  ok('새 템플릿 일곱 가지, 네 가지 색 모두 잉크 총량 235% 안', sums.length > 100 && Math.max(...sums) <= MAX_INK, String(Math.max(...sums)));
}

const LONG = { industry: '용달', company: '새벽하늘 종합운송서비스 고양지점', extras: [['kakao', 'dawnsky_moving_2026'], ['daangn', '새벽하늘 용달 고양'], ['email', 'dawnsky.moving@example.com']], address: '경기도 고양시 일산동구 중앙로 1234, 무지개빌딩 가동 1203호' };

(async () => {
  ink();
  const browser = await chromium.launch();
  await Promise.all([
    flow(browser, 360),
    flow(browser, 1280),
    each(browser, 'snow250', 'standard', LONG),
    each(browser, 'randevu240', 'mini', LONG),
    each(browser, 'randevu240', 'standard', { industry: '이사', company: '든든이사' }),
    each(browser, 'banu250', 'standard', { industry: '이사', company: '든든이사' }),
  ]);
  await browser.close();
})().catch((error) => { console.error('FAIL', error); process.exit(1); });
