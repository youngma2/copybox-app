// 명함 주문 화면: 규격 그림 비율, 용지 표기, 주소 찾기 — 사용: npm run build && npx vite preview --port 4175 후 node scripts/verify-card-form.cjs [BASE]
const { chromium } = require('playwright');
(async () => {
  const U = process.argv[2] || 'http://127.0.0.1:4175/';
  const T = (id) => `[data-testid=${id}]`;
  const ok = (name, pass, extra = '') => { console.log(pass ? 'PASS' : 'FAIL', name, extra); if (!pass) process.exitCode = 1; };
  const browser = await chromium.launch();
  for (const [width, height] of [[360, 740], [1280, 900]]) {
    const context = await browser.newContext({ viewport: { width, height } });
    await context.addInitScript(() => localStorage.setItem('copybox.notice.dismissUntil', String(Date.now() + 9e9)));
    await context.route('https://js.tosspayments.com/**', (route) => route.abort());
    let blocked = false;
    await context.route('https://t1.kakaocdn.net/**', (route) => blocked ? route.abort() : route.fulfill({
      contentType: 'text/javascript',
      body: `window.kakao={Postcode:class{constructor(o){this.o=o}embed(el){const b=document.createElement('button');b.dataset.testid='pick';b.textContent='고르기';b.style.cssText='position:relative;width:100%;height:60px';b.onclick=()=>this.o.oncomplete({zonecode:'10321',roadAddress:'경기 고양시 일산동구 탄중로 346',jibunAddress:'',address:'',apartment:'N'});el.append(b)}}}`,
    }));
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    page.on('pageerror', (error) => ok(`화면 오류 ${error}`, false));
    await page.goto(`${U}#/card`);
    await page.waitForSelector(T('card-size-standard'), { state: 'attached' });
    const tag = `[${width}]`;
    const shape = (id) => page.locator(T(`card-shape-${id}`)).boundingBox();
    if (!(await page.isVisible(T('card-size-standard')))) await page.click(T('step-next'));
    const [a, b] = [await shape('standard'), await shape('mini')];
    ok(`${tag} 명함 그림이 실제 비율`, Math.abs(a.width / a.height - 90 / 50) < 0.03 && Math.abs(b.width / b.height - 86 / 52) < 0.03);
    ok(`${tag} 두 그림이 같은 배율`, Math.abs(a.width / b.width - 90 / 86) < 0.02);
    const text = await page.locator('main').innerText();
    ok(`${tag} 지류·도수·임시 단가·계산 안내 문구 없음`, !/지류|도수|임시 단가|바로 계산|즉시 견적|대표 2종|표준 규격/.test(text));
    ok(`${tag} 오픈 특가는 그대로`, text.includes('오픈 특가'));
    if (!(await page.isVisible(T('card-info-address')))) await page.click(T('step-next'));
    await page.fill(T('card-info-address'), '손으로 적은 주소');
    ok(`${tag} 직접 적기`, (await page.inputValue(T('card-info-address'))) === '손으로 적은 주소');
    await page.click(T('card-find-address'));
    await page.click(T('pick'));
    await page.waitForTimeout(400);
    await page.keyboard.type('2층');
    ok(`${tag} 찾은 주소에 층을 이어 적음`, (await page.inputValue(T('card-info-address'))) === '경기 고양시 일산동구 탄중로 346 2층', await page.inputValue(T('card-info-address')));
    ok(`${tag} 배송지는 그대로 빈칸`, (await page.locator(T('order-address')).inputValue()) === '');
    await page.click(T('card-find-address'));
    await page.waitForSelector(T('postcode-search'));
    ok(`${tag} 검색 화면은 하나만`, (await page.locator(T('postcode-search')).count()) === 1);
    await page.goBack();
    await page.waitForTimeout(300);
    ok(`${tag} 뒤로가기는 검색만 닫음`, !(await page.locator(T('postcode-search')).count()) && (await page.isVisible(T('card-info-address'))));
    ok(`${tag} 옆으로 넘치지 않음`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    blocked = true;
    await page.reload();
    if (!(await page.isVisible(T('card-info-address')))) { await page.waitForTimeout(500); while (!(await page.isVisible(T('card-info-address')))) await page.click(T('step-next')); }
    await page.click(T('card-find-address'));
    await page.locator(T('card-address-note'), { hasText: '직접 적어 주세요' }).waitFor();
    ok(`${tag} 막히면 직접 적게 안내`, true);
    await context.close();
  }
  await browser.close();
})();
