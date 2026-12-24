// 명함 '지난번 확정 시안과 같게'(AI 시안 주문) 데모 흐름 확인
// 사용: npm run build && npx vite preview --port 4175 후 node scripts/verify-card-reorder.cjs [주소]
const { chromium } = require('playwright');
(async () => {
  const BASE = process.argv[2] || 'http://127.0.0.1:4175/';
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2, permissions: ['clipboard-read', 'clipboard-write'] });
  await ctx.route('https://js.tosspayments.com/**', (route) => route.abort()); // 진짜 결제창이 화면을 덮지 않게
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  let failed = 0;
  const ok = (label, cond) => {
    console.log(`${cond ? 'PASS' : 'FAIL'} ${label}`);
    if (!cond) failed += 1;
  };
  const T = (id) => `[data-testid=${id}]`;
  const db = () => page.evaluate(() => JSON.parse(localStorage.getItem('copybox.v3.db')));

  /** 주문서를 채우고 결제까지 → 접수번호 */
  async function submit() {
    await page.fill(T('order-name'), '홍길동');
    await page.fill(T('order-phone'), '01012345678');
    await page.fill(T('order-email'), 'hong@example.com');
    await page.fill(T('order-address'), '경기도 고양시 일산동구 중앙로 1');
    for (const id of ['order-agree', 'order-refund-agree', 'order-info-consent', 'order-retain-consent']) {
      if (!(await page.isChecked(T(id)))) await page.click(T(id));
    }
    await page.click(T('submit-order'));
    await page.waitForSelector(T('payment-step'));
    await page.click(T('confirm-payment'));
    await page.waitForSelector(T('receipt'));
    return (await page.locator(T('receipt-order-no')).first().innerText()).trim();
  }

  await page.goto(`${BASE}#/card`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  const close = page.locator(T('notice-close'));
  if (await close.count()) await close.first().click();
  await page.fill(T('card-info-name'), '홍길동');
  await page.fill(T('card-info-phone'), '010-1111-2222');
  const first = await submit();

  // 시안 4장 → 고객에게 보내기 → 3번으로 확정
  await page.click(T('tab-admin'));
  await page.waitForSelector(T(`admin-card-proof-${first}`));
  await page.click(T('admin-demo-pc'));
  await page.waitForSelector(`${T('admin-ai-variants')} img`);
  await page.click(T(`admin-approve-proof-${first}`));
  await page.waitForTimeout(600);
  await page.click(T('tab-history'));
  await page.click(`${T(`ai-variants-${first}`)} ${T('ai-variant-3')}`);
  await page.click(T(`card-proof-confirm-${first}`));
  await page.click(T(`card-proof-confirm-yes-${first}`));
  await page.waitForSelector(T('card-proof-confirmed'));

  // 사장님 [보관]
  await page.click(T('tab-admin'));
  await page.waitForSelector(T(`admin-card-proof-${first}`));
  const keep = page.locator(T(`proof-retain-${first}`));
  ok('AI 시안 주문에도 [보관] 체크가 있음', (await keep.count()) === 1);
  if ((await keep.count()) === 0) process.exit(1);
  await keep.click();
  await page.waitForTimeout(500);
  const kept = (await db()).cardProofLogs.filter((log) => log.retain);
  ok('손님이 고른 3번 한 장만 보관', kept.length === 1 && kept[0].kind === 'proof' && kept[0].variant === 3);

  // 다시 주문 1: 그대로 체크
  const again = async (use) => {
    await page.click(T('tab-history'));
    await page.click(T(`reorder-${first}`));
    await page.waitForSelector(T('card-use-last-proof'));
    if (!use) await page.uncheck(T('card-use-last-proof'));
    return submit();
  };
  const second = await again(true);
  await page.click(T('tab-admin'));
  const scope = T(`admin-card-proof-${second}`);
  await page.waitForSelector(scope);
  const box = page.locator(`${scope} ${T('admin-last-proof')}`);
  ok("새 방식 주문의 관리 화면에 '지난번 확정 시안과 같게' 표시", (await box.count()) === 1);
  if (await box.count()) {
    const text = await box.innerText();
    ok('원 주문번호와 고른 번호(3번)', text.includes(first) && text.includes('v1 · 3번'));
    const image = page.locator(`${scope} ${T('admin-last-proof-image')}`);
    ok('지난 시안 그림 = 손님이 고른 그림', (await image.getAttribute('src')) === kept[0].proofUrl);
    await page.locator(scope).screenshot({ path: '/tmp/admin-reorder.png' });
  }

  // 다시 주문 2: 체크를 풀면 표시 없음
  const third = await again(false);
  await page.click(T('tab-admin'));
  await page.waitForSelector(T(`admin-card-proof-${third}`));
  ok('고르지 않은 주문에는 표시 없음', (await page.locator(`${T(`admin-card-proof-${third}`)} ${T('admin-last-proof')}`).count()) === 0);

  // 보관을 풀면 안내만 남음
  await page.click(T(`proof-retain-${first}`));
  await page.waitForTimeout(500);
  ok('보관을 풀면 불러올 수 없다고 안내', (await box.innerText()).includes('보관이 풀려'));
  ok('화면 오류 없음', errors.length === 0);
  if (errors.length) console.log(errors);
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
