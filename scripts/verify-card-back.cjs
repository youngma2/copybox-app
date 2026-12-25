// 단면 손님의 추천 뒷면 — 사용: npm run build && npx vite preview --port 4175 후 node scripts/verify-card-back.cjs [BASE] (그림 저장: SHOT=폴더)
const { chromium } = require('playwright');

const LOGO = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 200"><circle cx="80" cy="100" r="60" fill="#e4572e"/><rect x="160" y="70" width="120" height="60" fill="#17bebb"/></svg>');
const T = (id) => `[data-testid=${id}]`;

async function run(browser, U, [width, height], ok) {
  const tag = `[${width}]`;
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 });
  await context.addInitScript(() => localStorage.setItem('copybox.notice.dismissUntil', String(Date.now() + 9e9)));
  await context.route('https://js.tosspayments.com/**', (route) => route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', (error) => ok(`${tag} 화면 오류 ${error}`, false));
  await page.goto(`${U}#/card`);
  await page.waitForSelector(T('card-info-name'), { state: 'attached' });
  const seen = (id) => page.isVisible(T(id));
  const step = async (id, button = 'step-next') => { while (!(await seen(id))) { await page.click(T(button)); await page.waitForTimeout(150); } };
  const print = () => page.evaluate(() => ['single4', 'double4'].find((id) => document.querySelector(`[data-testid=card-print-${id}]`)?.getAttribute('aria-checked') === 'true' || document.querySelector(`[data-testid=card-print-${id}]`)?.getAttribute('aria-pressed') === 'true'));

  await step('card-info-name');
  await page.fill(T('card-info-name'), '홍길동');
  await page.fill(T('card-info-phone'), '010-1111-2222');
  await step('card-ai-logo');
  await page.waitForTimeout(900);
  ok(`${tag} 로고도 상호도 없으면 안 보임`, !(await seen('card-back-pattern')));

  if (width < 1024) await page.click(T('step-prev'));
  await page.fill(T('card-info-company'), '달빛베이커리');
  await step('card-ai-logo');
  await page.locator(T('card-ai-logo')).scrollIntoViewIfNeeded();
  await page.waitForSelector(T('card-back-pattern'));
  ok(`${tag} 로고가 없으면 상호로 채움`, (await page.innerText(T('card-back'))).includes('상호로'));
  const letters = await page.getAttribute(`${T('card-back-center')} img`, 'src');

  await page.setInputFiles(T('card-ai-logo-files'), { name: '로고.svg', mimeType: 'image/svg+xml', buffer: LOGO });
  await page.waitForFunction((before) => { const now = document.querySelector('[data-testid=card-back-center] img')?.src; return now && now !== before; }, letters);
  ok(`${tag} 로고를 넣으면 그 로고로 바뀜`, (await page.innerText(T('card-back'))).includes('로고로 채우면'));
  ok(`${tag} 뒷면 3개, 미리 골라 둔 것 없음`, (await page.locator(`${T('card-back')} [role=radio]`).count()) === 3 && (await page.locator(`${T('card-back')} [aria-checked=true]`).count()) === 0);
  ok(`${tag} 고르기 전에는 못 넣음, 여전히 단면`, (await page.isDisabled(T('card-back-add'))) && (await print()) === 'single4');
  const [add, keep] = [await page.locator(T('card-back-add')).boundingBox(), await page.locator(T('card-back-keep')).boundingBox()];
  ok(`${tag} 두 단추 크기가 같음`, Math.abs(add.width - keep.width) < 2 && Math.abs(add.height - keep.height) < 2, JSON.stringify([add, keep]));
  ok(`${tag} 단추에는 금액 대신 양면 출력으로 변경, 금액은 단추 밖에`, /이 뒷면 넣기\s+양면 출력으로 변경/.test(await page.innerText(T('card-back-add'))) && !(await page.innerText(T('card-back-add'))).includes('원') && (await page.innerText(T('card-back-price'))).includes('6,000원'));

  await page.click(T('card-back-pattern'));
  ok(`${tag} 고르기만 하면 아직 단면`, (await print()) === 'single4');
  if (process.env.SHOT) {
    // 아래 붙은 막대가 단추를 가리지 않게 잠깐 긴 화면으로 찍습니다.
    const view = page.viewportSize();
    await page.setViewportSize({ width: view.width, height: 1400 });
    await page.locator(T('card-back')).screenshot({ path: `${process.env.SHOT}/back-${width}.png` });
    await page.setViewportSize(view);
  }
  await page.click(T('card-back-keep'));
  ok(`${tag} [단면 그대로]는 접고 단면`, (await seen('card-back-closed')) && (await print()) === 'single4');
  await page.click(T('card-back-reopen'));
  await page.click(T('card-back-solid'));
  await page.click(T('card-back-add'));
  await page.waitForSelector(T('card-back-added'));
  ok(`${tag} 넣으면 양면`, (await print()) === 'double4' && (await page.innerText(T('card-back-added'))).includes('6,000원'));
  await page.click(T('card-back-undo'));
  ok(`${tag} 바로 되돌리면 단면`, (await print()) === 'single4' && (await seen('card-back-pattern')));
  ok(`${tag} 옆으로 넘치지 않음`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

  await page.click(T('card-back-pattern'));
  await page.click(T('card-back-add'));
  await step('card-print-single4', 'step-prev');
  await page.click(T('card-print-single4'));
  await step('card-ai-logo');
  ok(`${tag} 인쇄 면을 단면으로 바꾸면 뒷면도 빠짐`, !(await seen('card-back-added')) && (await seen('card-back-add')));
  await page.click(T('card-back-pattern'));
  await page.click(T('card-back-add'));
  await step('card-ai-mode-manual', 'step-prev');
  await page.click(T('card-ai-mode-manual'));
  ok(`${tag} [직접 만들기]로 바꾸면 뒷면과 더한 금액도 빠짐`, (await print()) === 'single4' && !(await seen('card-back-add')));
  await page.click(T('card-ai-mode-auto'));
  await step('card-ai-logo');
  await page.locator(T('card-ai-logo')).scrollIntoViewIfNeeded();
  await page.click(T('card-back-pattern'));
  await page.click(T('card-back-add'));

  // 올리는 그림을 살펴보려고 Blob 을 가로챕니다
  await page.evaluate(() => {
    const NativeFile = window.File;
    window.File = class extends NativeFile { constructor(parts, name, options) { super(parts, name, options); if (name.startsWith('추천뒷면')) createImageBitmap(this).then((bitmap) => { window.backSize = [bitmap.width, bitmap.height, this.size]; }); } };
  });
  await page.check(T('copyright-agree'));
  await step('order-name');
  for (const [id, value] of [['order-name', '홍길동'], ['order-phone', '01012345678'], ['order-email', 'hong@example.com'], ['order-address', '경기도 고양시 일산동구 중앙로 1']]) await page.fill(T(id), value);
  await page.click(T('order-agree'));
  await page.click(T('order-refund-agree'));
  await page.click(T('submit-order'));
  await page.waitForSelector(T('payment-step'));
  await page.click(T('confirm-payment'));
  await page.waitForSelector(T('receipt'));
  const order = await page.evaluate(() => Object.values(localStorage).flatMap((text) => { try { return JSON.parse(text).orders ?? []; } catch { return []; } }).find((row) => row.files.some((file) => file.role === 'back')));
  ok(`${tag} 주문에 양면·뒷면 그림·고른 모양`, order?.cardPrint === 'double4' && order.cardInfo.backDesign === 'pattern' && order.files.filter((file) => file.role === 'back').length === 1, JSON.stringify(order?.files));
  ok(`${tag} 금액은 양면 값 그대로 24,000원`, order?.totalPrice === 24000, String(order?.totalPrice));
  ok(`${tag} 시안 횟수는 그대로 1번`, (order?.aiCreditsUsed ?? 1) === 1, String(order?.aiCreditsUsed));
  const size = await (await page.waitForFunction(() => window.backSize)).jsonValue();
  ok(`${tag} 뒷면 그림은 작업 크기 92×52mm 600dpi`, size?.[0] === 2173 && Math.abs(size[1] - 1228) <= 1 && size[2] < 5 * 1024 * 1024, JSON.stringify(size));
  ok(`${tag} 접수증에 추천 뒷면`, (await page.innerText(T('receipt'))).includes('추천 뒷면 로고 무늬'));
  await context.close();
}

(async () => {
  const ok = (name, pass, extra = '') => { console.log(pass ? 'PASS' : 'FAIL', name, pass ? '' : extra); if (!pass) process.exitCode = 1; };
  const browser = await chromium.launch();
  await Promise.all([[360, 740], [1280, 900]].map((view) => run(browser, process.argv[2] || 'http://127.0.0.1:4175/', view, ok).catch((error) => ok(`[${view[0]}] 멈춤`, false, String(error).slice(0, 400)))));
  await browser.close();
})();
