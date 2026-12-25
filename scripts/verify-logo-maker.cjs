// 로고 만들기 확인 — 사용: npm run build && npx vite preview --port 4175 후 node scripts/verify-logo-maker.cjs [주소] [그림 저장 폴더]
const { chromium } = require('playwright');
const path = require('path');

const BASE = process.argv[2] || 'http://127.0.0.1:4175/';
const SHOTS = process.argv[3];
const T = (id) => `[data-testid=${id}]`;
let failed = 0;

async function run(browser, tag, viewport, mobile) {
  const ok = (label, cond) => {
    if (!cond) failed += 1;
    console.log(`${cond ? 'PASS' : 'FAIL'} [${tag}] ${label}`);
  };
  const ctx = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 2 });
  await ctx.route('https://js.tosspayments.com/**', (route) => route.abort()); // 진짜 결제창이 화면을 덮지 않게
  const page = await ctx.newPage();
  const errors = [];
  const outside = [];
  const fonts = [];
  page.on('response', (response) => /\.woff2/.test(response.url()) && response.ok() && fonts.push(response.url()));
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('request', (request) => /^https?:/.test(request.url()) && !request.url().startsWith(BASE) && outside.push(request.url()));
  const shot = (name) => SHOTS && page.screenshot({ path: path.join(SHOTS, `${tag}_${name}.png`) });
  const next = async () => {
    if (!mobile) return;
    await page.click(T('step-next'));
    await page.waitForTimeout(150);
  };

  await page.goto(`${BASE}#/card`, { waitUntil: 'load' });
  // 안내 창은 컴퓨터가 바쁘면 늦게 뜹니다
  await page.waitForSelector(T('notice-close'), { timeout: 5000 }).then(() => page.click(T('notice-close')), () => undefined);
  await next();
  await page.fill(T('card-info-name'), '홍길동');
  await page.fill(T('card-info-phone'), '010-1111-2222');
  await page.fill(T('card-info-company'), '(주)달무늬 과자점');
  await page.fill(T('card-info-industry'), '베이커리');
  await next();

  ok('창을 열기 전에는 로고 글꼴을 받지 않음', !(await page.evaluate(() => performance.getEntriesByType('resource').some((row) => /gowun|jua|black-han/.test(row.name)))));
  outside.length = 0;
  await page.click(T('logo-maker-open'));
  await page.waitForSelector(T('logo-option-1'));
  const options = page.locator('[data-testid^=logo-option-]');
  const sources = () => page.locator('[data-testid^=logo-option-] img').evaluateAll((rows) => rows.map((row) => row.src));
  ok('적은 상호가 채워짐((주) 빠짐)', (await page.inputValue(T('logo-maker-name'))) === '달무늬 과자점');
  ok('업종 칸에서 업종을 찾음', (await page.inputValue(T('logo-maker-trade'))) === 'bakery');
  ok('처음 3개, 두 번 남음', (await options.count()) === 3 && (await page.innerText(T('logo-maker-more'))).includes('2번 남음'));
  ok('고르기 전에는 완료 잠김', await page.isDisabled(T('logo-maker-done')));
  ok('상표 안내', (await page.innerText(T('logo-maker'))).includes('다른 가게 로고와 비슷할 수 있어요'));
  await shot('1_처음');

  const navy = await sources();
  await page.click(T('logo-color-red'));
  await page.waitForTimeout(200);
  const red = await sources();
  ok('색은 아홉 가지', (await page.locator('[data-testid^=logo-color-]').count()) === 9);
  ok('색을 바꾸면 그림이 바뀌고 횟수는 그대로', red.every((src, i) => src !== navy[i]) && (await page.innerText(T('logo-maker-more'))).includes('2번 남음'));

  await page.click(T('logo-maker-more'));
  ok('두 번째 6개, 한 번 남음, 앞의 3개도 그대로', (await options.count()) === 6 && (await page.innerText(T('logo-maker-more'))).includes('1번 남음') && (await sources()).slice(0, 3).join() === red.join());
  await page.click(T('logo-maker-more'));
  ok('세 번째 9개, 더 보기 없음', (await options.count()) === 9 && (await page.locator(T('logo-maker-more')).count()) === 0);
  ok('9개 모양이 모두 다름', new Set(await sources()).size === 9);
  const nine = await sources();
  await page.selectOption(T('logo-maker-trade'), 'hair');
  await page.waitForTimeout(700);
  const hair = await sources();
  ok('업종을 바꾸면 그림 로고만 바뀜', hair.every((src, i) => (src !== nine[i]) === (i % 3 === 2)));
  const past = page.locator('[data-testid^=logo-past-]');
  ok('업종을 바꿔도 앞의 그림 로고가 지나간 로고로 남음', (await past.count()) === 3 && (await past.locator('img').evaluateAll((rows) => rows.map((row) => row.src))).join() === nine.filter((_, i) => i % 3 === 2).join());
  await page.click(T('logo-past-1'));
  ok('지나간 로고도 고를 수 있음', (await page.isEnabled(T('logo-maker-done'))) && (await page.getAttribute(T('logo-past-1'), 'aria-checked')) === 'true');
  await shot('1b_지나간');
  await page.selectOption(T('logo-maker-trade'), 'bakery');
  await page.waitForTimeout(700);
  ok('다시 돌아오면 같은 로고가 두 번 나오지 않음', (await past.count()) === 3);
  ok('같은 상호는 늘 같은 로고', (await sources()).join() === nine.join());
  ok('가로로 넘치지 않음', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

  // 영어·한자 이름은 거기에 맞는 글꼴 파일을 받아 씁니다
  const fontsFor = async (name, wanted) => {
    fonts.length = 0;
    await page.fill(T('logo-maker-name'), name);
    await page.waitForTimeout(1500);
    await shot(`1c_${name}`);
    return (await options.count()) === 9 && new Set(await sources()).size === 9 && wanted.every((font) => fonts.some((url) => url.includes(font)));
  };
  ok('영어 이름은 영어 글꼴로', await fontsFor('Moon Bakery', ['playfair-display', 'cinzel', 'bebas-neue', 'pacifico']));
  ok('한자 이름은 한자 글꼴로', await fontsFor('月光堂', ['noto-sans-kr', 'noto-serif-kr', 'yuji-syuku']));
  ok('한글과 한자를 섞어도 됨', await fontsFor('달무늬 菓子店', ['noto-sans-kr', 'noto-serif-kr']));

  await page.fill(T('logo-maker-name'), '!!');
  await page.waitForSelector('text=이름을 적으면 로고가 나와요');
  ok('글자가 없으면 만들지 않음', await page.isDisabled(T('logo-maker-done')));
  await page.fill(T('logo-maker-name'), '달무늬');
  await page.waitForSelector(T('logo-option-2'));
  await page.waitForTimeout(500);

  if (mobile) {
    await page.goBack();
    await page.waitForTimeout(400);
    ok('뒤로가기는 창만 닫음', (await page.locator(T('logo-maker')).count()) === 0 && (await page.isVisible(T('card-ai-logo'))));
    await page.click(T('logo-maker-open'));
    await page.waitForSelector(T('logo-option-2'));
    ok('다시 열어도 9개와 고친 이름이 남음', (await options.count()) === 9 && (await page.inputValue(T('logo-maker-name'))) === '달무늬');
  }
  // 앞에서 본 로고도 다시 고를 수 있음
  await page.click(T('logo-option-1'));
  await page.waitForTimeout(400);
  await shot('2_고름');
  await page.click(T('logo-maker-done'));
  await page.waitForSelector(`${T('card-ai-logo-preview')} img`);
  await page.waitForTimeout(400);
  const file = await page.locator(`${T('card-ai-logo-preview')} img`).evaluate(async (img) => {
    const blob = await (await fetch(img.src)).blob();
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const g = canvas.getContext('2d');
    g.drawImage(img, 0, 0);
    const { data } = g.getImageData(0, 0, canvas.width, canvas.height);
    let main = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i] === 184 && data[i + 1] === 38 && data[i + 2] === 44 && data[i + 3] === 255) main += 1;
    return { w: canvas.width, h: canvas.height, type: blob.type, size: blob.size, corner: g.getImageData(0, 0, 1, 1).data[3], main };
  });
  ok(`시안 PC가 받는 PNG, 5MB 이하, 긴 변 2000px (${file.w}×${file.h}, ${Math.round(file.size / 1024)}KB)`, file.type === 'image/png' && file.size < 5 * 1024 * 1024 && Math.max(file.w, file.h) >= 1998);
  ok('배경 투명, 고른 빨강', file.corner === 0 && file.main > 1000);
  ok('올린 파일처럼 미리보기·[바꾸기]·[빼기]', (await page.innerText(T('card-ai-logo-preview'))).includes('만든로고_달무늬.png') && (await page.isVisible(T('card-ai-logo-remove'))));
  ok('흐릴 수 있다는 안내 없음', (await page.locator(T('card-ai-logo-small')).count()) === 0);
  ok('로고를 만드는 동안 바깥으로 보낸 요청 없음', outside.length === 0);
  await page.locator(T('card-ai-logo')).scrollIntoViewIfNeeded();
  await shot('3_넣음');

  await page.click(T('card-ai-logo-change'));
  await page.click(T('logo-maker-open'));
  await page.click(T('logo-option-2'));
  await page.click(T('logo-maker-done'));
  await page.waitForTimeout(500);
  ok('[바꾸기]로 다시 만들어도 미리보기로 돌아옴', await page.isVisible(T('card-ai-logo-change')));

  // 주문까지
  await page.check(T('copyright-agree'));
  await next();
  await next();
  await page.fill(T('order-name'), '홍길동');
  await page.fill(T('order-phone'), '01012345678');
  await page.fill(T('order-email'), 'hong@example.com');
  await page.fill(T('order-address'), '경기도 고양시 일산동구 중앙로 1');
  await page.click(T('order-agree'));
  await page.click(T('order-refund-agree'));
  await page.click(T('submit-order'));
  await page.waitForSelector(T('payment-step'));
  await page.click(T('confirm-payment'));
  await page.waitForSelector(T('receipt'));
  const saved = await page.evaluate(() => Object.values(localStorage).join(''));
  ok('주문에 로고 파일로 들어감', /만든로고_달무늬\.png/.test(saved));
  const no = (await page.innerText(T('receipt-order-no'))).trim();
  await page.goto(`${BASE}#/history?order=${no}`);
  await page.waitForSelector(T(`ai-credits-${no}`));
  ok('시안 횟수는 줄지 않음(1/3)', (await page.innerText(T(`ai-credits-${no}`))).includes('1/3'));
  ok('화면 오류 없음', errors.length === 0);
  if (errors.length) console.log(errors);
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch();
  const results = await Promise.allSettled([
    run(browser, '휴대폰', { width: 360, height: 740 }, true),
    run(browser, 'PC', { width: 1280, height: 900 }, false),
  ]);
  for (const row of results) if (row.status === 'rejected') { failed += 1; console.log('FAIL', row.reason); }
  await browser.close();
  console.log(failed ? `실패 ${failed}` : '모두 통과');
  process.exit(failed ? 1 : 0);
})();
