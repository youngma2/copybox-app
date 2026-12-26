// 등록번호가 필요한 명함 — 사용: npm run build && npx vite preview --port 4175 후 node scripts/verify-card-license.cjs [BASE] (그림 저장: SHOT=폴더)
const { chromium } = require('playwright');
const { buildSync } = require('esbuild');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const T = (id) => `[data-testid=${id}]`;
let bad = 0;
const ok = (label, pass, extra = '') => { console.log(`${pass ? 'PASS' : 'FAIL'} ${label} ${pass ? '' : extra}`); if (!pass) bad += 1; };
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'license-'));
const load = (from, name) => { buildSync({ entryPoints: [path.join(__dirname, '..', from)], outfile: path.join(work, `${name}.cjs`), format: 'cjs', bundle: true, platform: 'node' }); return require(path.join(work, `${name}.cjs`)); };
const L = load('src/config/license.ts', 'license');
const { fieldsOf } = load('worker/src/pc-format.ts', 'pc');

ok('업종을 알아봄', L.licenseTrade('중고차 매매', '') === 'usedcar' && L.licenseTrade('', '푸른폐차') === 'scrap' && L.licenseTrade('상가 철거', '') === 'demolish' && L.licenseTrade('', '', 'scrap') === 'scrap');
ok('흔한 말로 적어도 알아봄', Object.entries({ usedcar: ['중고자동차', '중고 자동차 판매', '중고 화물차'], scrap: ['자동차 해체'], demolish: ['건물 해체', '해체공사', '건축물 해체'] }).every(([trade, texts]) => texts.every((text) => L.licenseTrade(text, '') === trade)));
ok('다른 업종은 그대로', ['중고 가구', '중고 유모차', '화물차', '신차 장기렌트', '자동차 정비', '세차', '이사', '건설', '미용실', ''].every((text) => L.licenseTrade(text, '') === null));
const good = ['제2026-12호', '1999-0012', '전남해남2014', '경기 고양 제12-3호', '41', '자동차매매업 제3호'];
const wrong = ['', '없음', '123-45-67890', '1234567890', '010-1234-5678', '031-000-0000', '1588-0000', '1', 'a@b.c1', '12<b>'];
ok('등록증 번호는 받음', good.every((text) => L.licenseNumberIssue(text) === null), good.filter((text) => L.licenseNumberIssue(text)).join());
ok('빈 칸·사업자번호·전화번호는 막음', wrong.every((text) => L.licenseNumberIssue(text)), wrong.filter((text) => !L.licenseNumberIssue(text)).join());
for (const license of [{ trade: 'usedcar', number: '제1호' }, { trade: 'scrap', number: '해체재활용업 제2호' }, { trade: 'demolish', number: '12-3' }])
  ok(`시안 PC에도 같은 글 (${L.licenseText(license)})`, fieldsOf({ license }).extra === L.licenseText(license));
ok('카톡·당근 아이디도 시안 PC로', fieldsOf({ extraContacts: [{ kind: 'kakao', value: 'cloud' }, { kind: 'daangn', value: '구름' }] }).extra === '카톡 cloud · 당근 구름');

async function screen(browser, U, width) {
  const phone = width < 1024;
  const context = await browser.newContext({ viewport: { width, height: phone ? 740 : 900 }, hasTouch: phone, isMobile: phone, deviceScaleFactor: 2 });
  await context.route('https://js.tosspayments.com/**', (route) => route.abort());
  await context.addInitScript(() => localStorage.setItem('copybox.notice.dismissUntil', String(Date.now() + 9e9)));
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on('pageerror', (error) => ok(`[${width}] 화면 오류 ${error}`, false));
  const say = (label, pass, extra) => ok(`[${width}] ${label}`, pass, extra);
  const shot = async (name, id) => { if (process.env.SHOT) await (id ? page.locator(T(id)) : page).screenshot({ path: `${process.env.SHOT}/license-${name}-${width}.png` }); };
  const next = async () => { if (phone) { await page.click(T('step-next')); await page.waitForTimeout(700); } };
  const gone = () => page.locator(T('card-license')).count().then((count) => count === 0);

  await page.goto(`${U}#/card`);
  await page.waitForSelector(T('card-license-pick'));
  say('처음에는 번호 칸 없음', await gone());
  await page.click(T('card-license-usedcar'));
  await page.locator(T('card-license-pick')).scrollIntoViewIfNeeded();
  await shot('pick');
  await next();
  await page.waitForSelector(T('card-license'));
  say('업종 칸도 채움', (await page.inputValue(T('card-info-industry'))) === '중고차 매매');
  say('미리 체크하지 않음', !(await page.isChecked(T('card-license-agree'))));
  await page.fill(T('card-info-industry'), '상가 철거');
  say('적은 업종을 따라감', (await page.innerText(T('card-license'))).includes('철거 등록번호'));
  await page.fill(T('card-info-industry'), '중고차 매매');
  await page.fill(T('card-info-name'), '박바름');
  await page.fill(T('card-info-company'), '바른중고차');
  await page.fill(T('card-info-phone'), '010-1234-5678');
  await page.click(T('card-extra-contact-add'));
  await page.selectOption('select[aria-label="연락처 종류"]', 'kakao');
  await page.fill(T('card-extra-contact-0'), 'barun_car');
  await page.fill(T('card-license-number'), '123-45-67890');
  if (phone) {
    await next();
    say('다른 번호면 못 넘어감', (await page.innerText(T('card-license-error'))).includes('사업자등록번호') && page.url().endsWith('step=2'));
    await shot('error', 'card-license');
    await page.fill(T('card-license-number'), '제2026-12호');
    await next();
    say('체크 없으면 못 넘어감', (await page.innerText(T('card-license-error'))).includes('체크') && page.url().endsWith('step=2'));
  } else {
    await page.fill(T('card-license-number'), '제2026-12호');
  }
  const order = async () => {
    if (phone) { await page.evaluate(() => { location.hash = '#/card?step=5'; }); }
    await page.locator(T('order-name')).waitFor();
    await page.fill(T('order-name'), '홍길동');
    await page.fill(T('order-phone'), '01012345678');
    await page.fill(T('order-email'), 'hong@example.com');
    if (await page.isVisible(T('order-address'))) await page.fill(T('order-address'), '서울');
    for (const id of ['order-agree', 'order-refund-agree']) if (!(await page.isChecked(T(id)).catch(() => false))) await page.click(T(id));
    await page.click(T('submit-order'));
  };
  await order();
  await page.waitForSelector(T('missing-file'));
  say('체크 없이는 주문도 막힘', (await page.innerText(T('missing-file'))).includes('등록 업체 확인') && !(await page.isVisible(T('payment-step'))));
  await page.click(T('missing-file'));
  await page.waitForSelector(T('card-license-error'));
  await page.waitForTimeout(700);
  await page.check(T('card-license-agree'));
  await page.locator(T('card-license')).scrollIntoViewIfNeeded();
  await shot('ok', 'card-license');
  await order();
  await page.click(T('confirm-payment'));
  await page.waitForSelector(T('receipt'));
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('copybox.v3.db') ?? '{}').orders?.[0]?.cardInfo);
  say('업종·번호·확인 시각을 주문에 저장', saved?.license?.trade === 'usedcar' && saved.license.number === '제2026-12호' && Date.now() - Date.parse(saved.license.agreedAt) < 600000 && saved.license.version === L.LICENSE_VERSION, JSON.stringify(saved?.license));
  say('접수증에도 보임', (await page.innerText(T('receipt'))).includes('자동차매매업 등록 제2026-12호'));
  say('옆으로 넘치지 않음', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

  await page.click(T(phone ? 'mtab-admin' : 'tab-admin'));
  const admin = page.locator(T('admin-card-license')).first();
  await admin.waitFor();
  say('사장님 화면에 번호와 확인 시각', /제2026-12호.*등록 업체라고 확인 .*\d/.test(await admin.innerText()));

  // 완성된 파일을 그대로 인쇄해도 같은 확인을 받음
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.waitForTimeout(400);
  await page.goto(`${U}#/card`);
  await page.reload();
  await page.click(T('card-make-draw'));
  await page.click(T('card-license-scrap'));
  await next();
  say('올린 파일로 만들 때도 번호 칸', await page.isVisible(T('card-license-number')));
  if (phone) { await page.goBack(); await page.waitForTimeout(400); }
  await page.click(T('card-license-scrap'));
  say('다시 누르면 풀림', await gone());

  // 고친 명함 — 양면(뒷면에 번호)에서 단면으로 바꿔도 번호가 남음
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.goto(`${U}#/card`);
  await page.reload();
  await page.click(T('card-make-template'));
  await page.click(T('card-print-double4'));
  await next();
  for (const [id, value] of Object.entries({ industry: '건물 해체', name: '박바름', company: '바른건설', phone: '010-1234-5678' })) await page.fill(T(`card-info-${id}`), value);
  await page.fill(T('card-license-number'), '고양-2026-01-0123');
  await page.check(T('card-license-agree'));
  await next();
  await page.waitForSelector(T('card-gallery'));
  if (!(await page.isVisible(T('card-gallery-bricks')))) await page.click(T('card-gallery-more'));
  await page.click(T('card-gallery-bricks'));
  await page.waitForSelector(T('card-design-done'));
  const open = async () => { await page.click(T('card-design-open')); await page.waitForSelector(`${T('design-canvas')}[data-ready=true]`); };
  await open();
  await page.click(`${T('design-canvas')} [data-item=company]`, { force: true });
  await page.fill(T('design-text'), '바른철거');
  await page.click(T('design-close'));
  if (phone) { await page.goBack(); await page.waitForTimeout(500); await page.goBack(); await page.waitForTimeout(500); }
  await page.click(T('card-print-single4'));
  await next(); await next();
  await page.waitForSelector(T('card-design-done'));
  await open();
  const mark = page.locator(`${T('design-canvas')} [data-item=license-front]`);
  say('고친 명함을 단면으로 바꾸면 앞면에 번호가 들어감', (await mark.count()) === 1);
  await shot('single');
  // 번호를 빼면 끝낼 수 없음
  await mark.click({ force: true });
  await page.click(T('design-remove'));
  await page.click(T('design-done'));
  say('번호를 빼면 막고 넣는 단추를 보여 줌', (await page.isVisible(T('design-editor'))) && (await page.isVisible(T('design-add-license'))));
  await page.click(T('design-close'));
  await page.waitForSelector(T('card-gallery-problems'));
  say('고른 화면에서도 완성되지 않음', (await page.innerText(T('card-gallery-problems'))).includes('등록번호') && (await page.locator(T('card-design-done')).count()) === 0);
  await open();
  await page.click(T('design-done'));
  await page.click(T('design-add-license'));
  await page.click(T('design-close'));
  say('다시 넣으면 완성', await page.waitForSelector(T('card-design-done')).then(() => true, () => false));

  await page.goto(`${U}#/terms`);
  await page.waitForFunction(() => document.body.innerText.includes('중고차 매매, 폐차, 철거 명함은 등록번호'));
  say('이용약관에도 있음', true);
  await context.close();
}

(async () => {
  const browser = await chromium.launch();
  const U = process.argv[2] ?? 'http://127.0.0.1:4175/';
  await Promise.all([360, 1280].map((width) => screen(browser, U, width)));
  await browser.close();
  fs.rmSync(work, { recursive: true, force: true });
  process.exitCode = bad ? 1 : 0;
})().catch((error) => { console.error('FAIL', error); process.exit(1); });
