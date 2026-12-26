// 봉투·전단지 주문 — 사용: npm run build && npx vite preview --port 4175 후 node scripts/verify-goods.cjs [BASE] (그림 저장: SHOT=폴더)
const { chromium } = require('playwright');

const T = (id) => `[data-testid=${id}]`;
const LOGO = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 200"><circle cx="80" cy="100" r="60" fill="#c8452e"/><rect x="160" y="70" width="120" height="60" fill="#1f6f78"/></svg>');
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 430 604]>>endobj\ntrailer<</Root 1 0 R>>');

async function run(browser, U, [width, height], ok) {
  const tag = `[${width}]`;
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 });
  await context.addInitScript(() => localStorage.setItem('copybox.notice.dismissUntil', String(Date.now() + 9e9)));
  await context.route('https://js.tosspayments.com/**', (route) => route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', (error) => ok(`${tag} 화면 오류 ${error}`, false));
  const seen = (id) => page.isVisible(T(id));
  const text = (id) => page.innerText(T(id));
  const phone = width < 1024;
  const next = async () => { if (phone) { await page.click(T('step-next')); await page.waitForTimeout(250); } };
  const shot = async (name) => { if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/${name}-${width}.png` }); };
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  const fill = async (rows) => { for (const [id, value] of Object.entries(rows)) await page.fill(T(id), value); };
  const pay = async () => {
    await fill({ 'order-name': '홍길동', 'order-phone': '01012345678', 'order-email': 'hong@example.com', 'order-address': '경기도 고양시 일산동구 중앙로 1' });
    await page.click(T('order-agree'));
    await page.click(T('order-refund-agree'));
    await page.click(T('submit-order'));
    await page.waitForSelector(T('payment-step'));
    await page.click(T('confirm-payment'));
    await page.waitForSelector(T('receipt'));
    return page.evaluate(() => Object.values(localStorage).flatMap((raw) => { try { return JSON.parse(raw).orders ?? []; } catch { return []; } }).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0]);
  };

  // 봉투
  await page.goto(`${U}#/envelope`);
  await page.waitForSelector(T('envelope-size-small'));
  ok(`${tag} 봉투 세 가지 크기와 종이 세 가지`, (await page.locator('[data-testid^=envelope-size-]').count()) === 3 && (await page.locator('[data-testid^=envelope-paper-]').count()) === 3);
  await shot('envelope-1');
  await page.click(T('envelope-size-large'));
  await page.click(T('envelope-paper-kraft100'));
  await page.click(T('goods-qty-1000'));
  ok(`${tag} 대봉투 크라프트 한 색 1,000장 90,000원`, (await text('goods-qty-1000')).includes('90,000원'));
  ok(`${tag} 갈색 봉투는 한 색이 추천`, (await page.getAttribute(T('envelope-ink-one'), 'aria-pressed')) === 'true');
  await page.click(T('envelope-ink-full'));
  ok(`${tag} 컬러로 바꾸면 120,000원`, (await text('goods-qty-1000')).includes('120,000원'));
  ok(`${tag} 갈색 봉투는 바탕 채우기가 없음`, !(await seen('envelope-ink-fill')));
  ok(`${tag} 봉투 1단계 넘치지 않음`, await fits());
  await next();
  if (phone) {
    await page.click(T('step-next'));
    ok(`${tag} 회사 이름이 없으면 못 넘어감`, await seen('goods-company-error'));
    await fill({ 'goods-company': '한결대부' });
    ok(`${tag} 안 받는 업종은 적자마자 알림`, (await text('goods-refused-error')).includes('대부'));
    await page.click(T('step-next'));
    ok(`${tag} 안 받는 업종은 못 넘어감`, !(await seen('goods-preview')));
    await fill({ 'goods-company': '대부도 제일수산' });
    ok(`${tag} 비슷한 이름은 안 막음`, !(await seen('goods-refused-error')));
  }
  await fill({ 'goods-company': '한결디자인', 'goods-phone': '031-000-0000', 'goods-address': '경기도 고양시 일산동구 중앙로 1, 3층' });
  await shot('envelope-2');
  await next();
  ok(`${tag} 적은 글자가 미리보기에`, (await page.textContent(T('goods-preview'))).includes('한결디자인'));
  ok(`${tag} 갈색 봉투는 글자만·먹색이 추천`, (await page.locator('[data-testid^=goods-layout-]').first().getAttribute('data-testid')) === 'goods-layout-plain' && (await page.getAttribute(T('goods-layout-plain'), 'aria-pressed')) === 'true' && (await page.getAttribute(T('goods-color-black'), 'aria-pressed')) === 'true');
  ok(`${tag} 갈색 봉투에 색 띠는 없음`, !(await seen('goods-layout-side')));
  await page.click(T('goods-layout-flap'));
  await page.click(T('goods-color-green'));
  await page.setInputFiles(T('goods-picture-files'), { name: '로고.svg', mimeType: 'image/svg+xml', buffer: LOGO });
  await page.waitForSelector(`${T('goods-preview')} image`);
  await page.evaluate(() => scrollTo(0, 0));
  await shot('envelope-3');
  ok(`${tag} 디자인 단계 넘치지 않음`, await fits());
  await page.check(T('copyright-agree'));
  await next();
  await shot('envelope-4');
  ok(`${tag} 합계는 봉투 120,000 + 배송 9,000`, (await page.innerText('#quote')).includes('129,000원'));
  await next();
  let order = await pay();
  ok(`${tag} 봉투 주문 기록`, order?.product === 'envelope' && order.goods?.size === 'large' && order.goods.qty === 1000 && order.goodsText?.company === '한결디자인' && order.goodsText.layout === 'flap' && order.goods.ink === 'full' && order.totalPrice === 129000, JSON.stringify(order));
  ok(`${tag} 로고 파일이 같이 올라감`, order?.files.some((file) => file.role === 'logo'), JSON.stringify(order?.files));
  ok(`${tag} 접수증에 봉투 내용`, /대봉투/.test(await text('receipt')) && /한결디자인/.test(await text('receipt')));

  // 전단지
  await page.goto(`${U}#/flyer`);
  await page.waitForSelector(T('flyer-size-a5'));
  await shot('flyer-1');
  await page.click(T('goods-qty-8000'));
  await page.click(T('flyer-size-a4'));
  ok(`${tag} A4로 바꾸면 8,000장이 4,000장으로`, (await page.getAttribute(T('goods-qty-4000'), 'aria-pressed')) === 'true');
  await page.click(T('goods-qty-2000'));
  await page.click(T('flyer-sides-double'));
  await next();
  await fill({ 'goods-industry': '피부과 의원' });
  ok(`${tag} 병원 전단지는 막음`, await seen('goods-refused-error'));
  await fill({ 'goods-industry': '빵집', 'goods-headline': '1월 5일 문 엽니다', 'goods-body': '문 여는 주 내내 소금빵 3개 사면 1개 더 드려요.\n아침 8시부터 갓 구운 빵이 나와요.', 'goods-company': '오늘빵집', 'goods-phone': '031-000-0000', 'goods-address': '일산동구 중앙로 1' });
  if (phone) {
    await page.click(T('step-next'));
    ok(`${tag} 신고 확인에 체크해야 넘어감`, await seen('goods-report-error'));
  }
  await page.check(T('goods-report-ack'));
  await page.evaluate(() => scrollTo(0, 0));
  await shot('flyer-2');
  await next();
  for (const layout of ['warm', 'clean', 'bold']) await page.click(T(`goods-layout-${layout}`));
  await page.evaluate(() => scrollTo(0, 0));
  await shot('flyer-3');
  if (phone) await page.click(T('step-prev'));
  await page.click(T('goods-make-file'));
  await page.setInputFiles('#goods-file input[type=file]', { name: '전단.pdf', mimeType: 'application/pdf', buffer: PDF });
  await page.waitForSelector(T('copyright-agree'));
  ok(`${tag} 완성된 파일은 작업 크기를 알려 줌`, (await page.innerText('#goods-file')).includes('212×299mm'));
  await page.check(T('copyright-agree'));
  await next();
  ok(`${tag} 완성된 파일이면 디자인 단계를 건너뜀`, !(await seen('goods-preview')));
  await next();
  order = await pay();
  ok(`${tag} 전단지 주문 기록`, order?.product === 'flyer' && order.goods?.reportAck === true && order.goodsText?.make === 'file' && order.goodsText.industry === '빵집' && order.goodsText.headline === '' && order.totalPrice === 68000 && order.files.some((file) => file.role === 'body'), JSON.stringify(order));

  // 가격표
  for (const [route, id] of [['envelope', 'price-envelope-large'], ['flyer', 'price-flyer-double']]) {
    await page.goto(`${U}#/${route}`);
    await page.goto(`${U}#/price?item=${route}`);
    await page.waitForTimeout(500);
    ok(`${tag} ${route} 가격표`, (await seen(id)) && (await fits()));
    await shot(`price-${route}`);
  }
  await context.close();
}

(async () => {
  const ok = (name, pass, extra = '') => { console.log(pass ? 'PASS' : 'FAIL', name, pass ? '' : extra); if (!pass) process.exitCode = 1; };
  const browser = await chromium.launch();
  await Promise.all([[390, 844], [1280, 900]].map((view) => run(browser, process.argv[2] || 'http://127.0.0.1:4175/', view, ok).catch((error) => ok(`[${view[0]}] 멈춤`, false, String(error).slice(0, 500)))));
  await browser.close();
})();
