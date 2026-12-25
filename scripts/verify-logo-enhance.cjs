// 작은 로고 보정하고 고르기 — 사용: npm run build && npx vite preview --port 4175 후 node scripts/verify-logo-enhance.cjs [BASE] (그림 저장: SHOT=폴더)
const { chromium } = require('playwright');

const T = (id) => `[data-testid=${id}]`;

/** 시험 로고 (브라우저 안에서 그림): 큰 종이 한쪽에 가로 size 픽셀 로고 */
const draw = async ({ size, type, ring }) => {
  await document.fonts.load('800 40px "Pretendard Variable"', '달무늬');
  const canvas = document.createElement('canvas');
  canvas.width = size * 2; canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (type === 'image/jpeg' || ring) { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  ctx.translate(size / 2, size * 0.3);
  ctx.scale(size / 300, size / 300);
  ctx.strokeStyle = ctx.fillStyle = '#7a4526';
  if (ring) { ctx.lineWidth = 16; ctx.beginPath(); ctx.arc(48, 50, 40, 0, 7); ctx.stroke(); } else { ctx.beginPath(); ctx.arc(48, 50, 48, 0, 7); ctx.fill(); }
  ctx.font = '800 64px "Pretendard Variable"';
  ctx.fillText('달무늬', 112, 74, 188);
  return canvas.toDataURL(type, 0.8).split(',')[1];
};

async function open(browser, U, [width, height], mode, ok) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 });
  await context.addInitScript((value) => {
    localStorage.setItem('copybox.notice.dismissUntil', String(Date.now() + 9e9));
    if (value) localStorage.setItem('copybox.demo.logo-ai', value);
  }, mode);
  await context.route('https://js.tosspayments.com/**', (route) => route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (error) => ok(`[${mode ?? width}] 화면 오류 ${error}`, false));
  await page.goto(`${U}#/card`);
  await page.waitForSelector(T('card-info-name'), { state: 'attached' });
  const next = async (id) => { while (!(await page.isVisible(T(id)))) { await page.click(T('step-next')); await page.waitForTimeout(150); } };
  await next('card-info-name');
  await page.fill(T('card-info-name'), '홍길동');
  await page.fill(T('card-info-phone'), '010-1111-2222');
  await next('card-ai-logo');
  const put = async (options, name = '로고.png') => {
    if (await page.isVisible(T('card-ai-logo-remove'))) await page.click(T('card-ai-logo-remove'));
    const buffer = Buffer.from(await page.evaluate(draw, { type: 'image/png', ...options }), 'base64');
    await page.setInputFiles(T('card-ai-logo-files'), { name, mimeType: options.type ?? 'image/png', buffer });
    await page.waitForSelector(T('card-ai-logo-preview'));
  };
  const seen = (id) => page.isVisible(T(id));
  const size = () => page.locator(`${T('card-ai-logo-preview')} img`).evaluate(async (image) => { await image.decode(); return image.naturalWidth; });
  return { context, page, put, seen, size, next };
}

async function flow(browser, U, view, ok) {
  const tag = `[${view[0]}]`;
  const { context, page, put, seen, size, next } = await open(browser, U, view, null, ok);
  await put({ size: 800 });
  ok(`${tag} 큰 로고는 묻지 않음`, !(await seen('card-ai-logo-enhance')) && !(await seen('card-ai-logo-small')));
  await put({ size: 150 });
  ok(`${tag} 작은 로고는 더 큰 파일 먼저, 없으면 보정할지 물음`, (await seen('card-ai-logo-small')) && (await page.innerText(T('card-ai-logo-enhance'))).includes('더 큰 파일이 없으면 보정을 할까요?'));
  ok(`${tag} 묻기만 하고 저절로 보정하지 않음`, !(await seen('card-ai-logo-enhance-waiting')) && (await size()) === 300);
  await page.click(T('card-ai-logo-enhance-bigger'));
  ok(`${tag} [더 큰 파일 넣기]는 파일 고르는 단추로`, await page.locator('[data-testid^=card-ai-logo-open-]').first().isVisible());
  await put({ size: 150 });
  await page.click(T('card-ai-logo-enhance-ask'));
  ok(`${tag} 기다리는 화면, 그만둘 수 있음`, (await seen('card-ai-logo-enhance-waiting')) && (await seen('card-ai-logo-enhance-stop')));
  await page.click(T('card-ai-logo-enhance-stop'));
  await page.waitForTimeout(4500);
  ok(`${tag} 그만두면 늦게 온 답은 버림`, (await seen('card-ai-logo-enhance')) && !(await seen('card-ai-logo-compare')));
  await page.click(T('card-ai-logo-enhance-ask'));
  await page.waitForSelector(T('card-ai-logo-compare'));
  const checked = async () => [await page.getAttribute(T('card-ai-logo-compare-before'), 'aria-checked'), await page.getAttribute(T('card-ai-logo-compare-after'), 'aria-checked')].join();
  ok(`${tag} 나란히 보여 주고 미리 골라 두지 않음, 아직 원래 로고`, (await checked()) === 'false,false' && (await size()) === 300);
  ok(`${tag} 견본이라고 알림`, (await page.innerText(T('card-ai-logo-compare-sample'))).includes('AI가 보정한 그림이 아니에요'));
  const [a, b] = [await page.locator(T('card-ai-logo-compare-before')).boundingBox(), await page.locator(T('card-ai-logo-compare-after')).boundingBox()];
  ok(`${tag} 두 칸 크기 같고 나란히`, Math.abs(a.width - b.width) < 2 && Math.abs(a.height - b.height) < 2 && Math.abs(a.y - b.y) < 2);
  ok(`${tag} 옆으로 넘치지 않음`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  if (process.env.SHOT) {
    await page.setViewportSize({ width: view[0], height: 1700 });
    await page.locator(T('card-ai-logo')).screenshot({ path: `${process.env.SHOT}/enhance2-${view[0]}.png` });
    await page.setViewportSize({ width: view[0], height: view[1] });
  }
  await page.click(T('card-ai-logo-compare-after'));
  await page.waitForTimeout(200);
  ok(`${tag} [보정한 로고]를 고르면 4배 그림으로, 흐림 안내 사라짐`, (await size()) > 600 && !(await seen('card-ai-logo-small')), String(await size()));
  await page.click(T('card-ai-logo-compare-before'));
  await page.waitForTimeout(200);
  ok(`${tag} [원래 로고]로 되돌릴 수 있음`, (await size()) === 300 && (await seen('card-ai-logo-small')) && (await checked()) === 'true,false');
  await page.click(T('card-ai-logo-compare-after'));

  // 주문하면 보정한 그림이 먼저, 처음 올린 로고가 다음
  await page.check(T('copyright-agree'));
  await next('order-name');
  for (const [id, value] of [['order-name', '홍길동'], ['order-phone', '01012345678'], ['order-email', 'hong@example.com'], ['order-address', '경기도 고양시 일산동구 중앙로 1']]) await page.fill(T(id), value);
  await page.click(T('order-agree'));
  await page.click(T('order-refund-agree'));
  await page.click(T('submit-order'));
  await page.waitForSelector(T('payment-step'));
  await page.click(T('confirm-payment'));
  await page.waitForSelector(T('receipt'));
  const files = await page.evaluate(() => Object.values(localStorage).flatMap((text) => { try { return JSON.parse(text).orders ?? []; } catch { return []; } }).flatMap((order) => order.files).filter((file) => file.role === 'logo').map((file) => `${file.sortOrder}:${file.fileName}`));
  ok(`${tag} 주문에 보정한 로고와 처음 로고가 순서대로`, files.join() === '1:로고_보정.png,2:로고.png', files.join());
  await context.close();
}

/** 안쪽 흰색 고르기와 같이 나올 때 */
async function both(browser, U, ok) {
  const { context, page, put, seen, size } = await open(browser, U, [361, 740], null, ok);
  await put({ size: 150, type: 'image/jpeg', ring: true }, '로고.jpg');
  ok('[흰색+보정] 둘 다 물음', (await seen('card-ai-logo-enhance')) && (await seen('card-ai-logo-white')));
  if (process.env.SHOT) {
    await page.setViewportSize({ width: 361, height: 1700 });
    await page.locator(T('card-ai-logo')).screenshot({ path: `${process.env.SHOT}/enhance1.png` });
  }
  await page.click(T('card-ai-logo-white-clear'));
  await page.click(T('card-ai-logo-enhance-ask'));
  await page.waitForSelector(T('card-ai-logo-compare'));
  await page.click(T('card-ai-logo-compare-after'));
  await page.waitForTimeout(300);
  const corner = await page.locator(`${T('card-ai-logo-preview')} img`).evaluate(async (image) => {
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let white = 0;
    for (let at = 0; at < data.length; at += 4) if (data[at + 3] > 200 && Math.min(data[at], data[at + 1], data[at + 2]) > 240) white += 1;
    return { alpha: data[3], white };
  });
  ok('[흰색+보정] 고른 [흰색 비우기]가 보정한 로고에도 이어짐', (await size()) > 600 && corner.alpha === 0 && corner.white === 0 && (await page.getAttribute(T('card-ai-logo-white-clear'), 'aria-checked')) === 'true', JSON.stringify(corner));
  await context.close();
}

async function trouble(browser, U, mode, words, ok) {
  const { context, page, put, seen, size } = await open(browser, U, [360, 740], mode, ok);
  await put({ size: 150 });
  await page.click(T('card-ai-logo-enhance-ask'));
  await page.waitForSelector(T('card-ai-logo-enhance-notice'));
  const text = await page.innerText(T('card-ai-logo-enhance-notice'));
  ok(`[${mode}] 이유를 알리고 원래 로고로 계속하게`, text.includes(words) && text.includes('원래 로고로 계속') && (await size()) === 300, text);
  ok(`[${mode}] 다시 해 볼 수 있고 비교 화면은 없음`, (await page.innerText(T('card-ai-logo-enhance-ask'))).includes('다시') && !(await seen('card-ai-logo-compare')));
  await page.check(T('copyright-agree'));
  await page.click(T('step-next'));
  await page.waitForTimeout(300);
  ok(`[${mode}] 다음으로 넘어갈 수 있음`, !(await seen('card-ai-logo')));
  await context.close();
}

(async () => {
  const ok = (name, pass, extra = '') => { console.log(pass ? 'PASS' : 'FAIL', name, pass ? '' : extra); if (!pass) process.exitCode = 1; };
  const U = process.argv[2] || 'http://127.0.0.1:4175/';
  const browser = await chromium.launch();
  const guard = (name, work) => work.catch((error) => ok(`[${name}] 멈춤`, false, String(error).slice(0, 400)));
  await Promise.all([
    guard('360', flow(browser, U, [360, 740], ok)),
    guard('1280', flow(browser, U, [1280, 900], ok)),
    guard('흰색+보정', both(browser, U, ok)),
    guard('off', trouble(browser, U, 'off', '쉬고 있어요', ok)),
    guard('failed', trouble(browser, U, 'failed', '받지 못했어요', ok)),
    guard('changed', trouble(browser, U, 'changed', '모양이 달라져', ok)),
  ]);
  await browser.close();
})();
