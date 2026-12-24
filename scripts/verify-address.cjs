// 우편번호 찾기·내 주소 저장 확인(데모) — 사용: npm run build && npx vite preview 후 node scripts/verify-address.cjs [주소] [그림 폴더]
// 카카오 서버 대신 가짜 검색 화면을 끼웁니다. 진짜 검색 화면은 브라우저에서 직접 확인하세요.
const { chromium } = require('playwright');
(async () => {
  const U = process.argv[2] || 'http://127.0.0.1:4175/';
  const SHOTS = process.argv[3];
  const T = (id) => `[data-testid=${id}]`;
  const ok = (label, cond, detail = '') => {
    console.log(cond ? 'PASS' : 'FAIL', label, cond ? '' : detail);
    if (!cond) process.exitCode = 1;
  };
  const browser = await chromium.launch();
  const APT = { zonecode: '10364', address: '경기 고양시 일산동구 중앙로 1234', roadAddress: '경기 고양시 일산동구 중앙로 1234', jibunAddress: '경기 고양시 일산동구 마두동 1', apartment: 'Y' };

  async function open(width, blocked = false) {
    const ctx = await browser.newContext({ viewport: { width, height: 800 }, isMobile: width < 700, hasTouch: width < 700 });
    await ctx.addInitScript(() => localStorage.setItem('copybox.notice.dismissUntil', String(Date.now() + 9e9)));
    const calls = [];
    await ctx.route(/kakaocdn\.net/, (route) => {
      calls.push(route.request().url());
      return blocked
        ? route.abort()
        : route.fulfill({
            contentType: 'text/javascript',
            body: `window.kakao = { Postcode: function (o) { this.embed = (el) => {
              const b = document.createElement('button'); b.type = 'button'; b.id = 'fake-pick'; b.textContent = '검색 결과 고르기';
              b.style.cssText = 'position:absolute;inset:0;background:#fff';
              b.onclick = () => o.oncomplete(${JSON.stringify(APT)}); el.appendChild(b); }; } };`,
          });
    });
    const p = await ctx.newPage();
    p.calls = calls;
    p.setDefaultTimeout(8000);
    p.on('pageerror', (e) => ok(String(e), false));
    await p.goto(U + '#/a4', { waitUntil: 'networkidle' });
    await toForm(p);
    return p;
  }
  async function toForm(p) {
    await p.setInputFiles(T('body-file-input'), `${__dirname}/sample-6p.pdf`);
    await p.check('[data-testid=copyright-agree]');
    await p.waitForSelector(T('body-file-row'));
    if (await p.isVisible(T('order-step-4'))) await p.click(T('order-step-4'));
    await p.waitForSelector(T('order-name'));
  }
  /** 받는 방법은 금액 단계에서만 고릅니다 */
  async function pickup(p, method) {
    const phone = await p.isVisible(T('order-step-3'));
    if (phone) await p.click(T('order-step-3'));
    await p.click(T(`summary-pickup-${method}`));
    if (phone) await p.click(T('order-step-4'));
  }
  const wide = (p) => p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  const shot = async (p, name) => {
    if (!SHOTS) return;
    await p.locator(T('find-postcode')).scrollIntoViewIfNeeded();
    await p.screenshot({ path: `${SHOTS}/${name}.png` });
  };

  for (const width of [360, 1280]) {
    const p = await open(width);
    ok(`[${width}] 누르기 전에는 카카오를 부르지 않음`, p.calls.length === 0);
    ok(`[${width}] 저장한 주소가 없으면 목록 없음`, !(await p.locator(T('address-book')).count()));
    await p.click(T('find-postcode'));
    await p.waitForSelector('#fake-pick');
    ok(`[${width}] 새 카카오 주소만 씀`, p.calls.length === 1 && p.calls[0].startsWith('https://t1.kakaocdn.net/'), p.calls.join());
    await p.goBack();
    await p.waitForSelector(T('postcode-search'), { state: 'detached' });
    ok(`[${width}] 뒤로가기는 검색만 닫음`, await p.isVisible(T('order-name')));
    await p.click(T('find-postcode'));
    await p.click('#fake-pick');
    await p.waitForSelector(T('postcode-search'), { state: 'detached' });
    ok(`[${width}] 우편번호·도로명 채움`, (await p.inputValue(T('order-zonecode'))) === '10364' && (await p.inputValue(T('order-address'))) === APT.roadAddress);
    await p.waitForTimeout(400);
    ok(`[${width}] 상세 주소로 커서 이동`, await p.locator(T('order-address-detail')).evaluate((el) => el === document.activeElement));

    ok(`[${width}] 주문 정보 칸에 수령 방법이 또 나오지 않음`, !(await p.locator(T('pickup-store')).count()) && (await p.locator(T('summary-pickup-store')).count()) === 1);
    await p.click(T('submit-order'));
    await p.waitForTimeout(700);
    const hidden = (id) => p.locator(T(id)).evaluate((el) => {
      const r = el.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + 12);
      return !el.contains(top) && !top?.contains(el);
    });
    ok(`[${width}] 버튼 바로 밑에 빠진 곳 안내, 고정 막대에 안 가림`, (await p.innerText(T('order-missing'))).includes('빠진 곳을 확인해 주세요') && !(await hidden('order-missing')) && (await p.locator('[data-testid^=missing-]').count()) === 6);
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/missing-${width}.png` });
    await p.click(T('missing-phone'));
    ok(`[${width}] 누르면 그 칸으로, 칸 밑에도 안내`, (await p.locator(T('order-phone')).evaluate((el) => el === document.activeElement)) && (await p.innerText(T('phone-error'))).includes('연락처를 적어'));
    ok(`[${width}] 동의는 하나도 미리 체크하지 않음`, (await p.locator('#order input[type=checkbox]:checked').count()) === 0);
    await p.fill(T('order-name'), '홍길동');
    await p.fill(T('order-phone'), '01012345678');
    ok(`[${width}] 파일 보관은 정보 보관에 동의해야 고름`, await p.isDisabled(T('order-retain-consent')));
    await p.fill(T('order-name'), '홍길동');
    await p.fill(T('order-phone'), '010123456');
    await p.click(T('submit-order'));
    ok(`[${width}] 번호가 짧으면 안 넘어감`, (await p.innerText(T('phone-error'))).includes('번호가 맞는지') && !(await p.isVisible(T('payment-step'))));
    await p.fill(T('order-phone'), '01012345678');
    if (await p.locator(T('order-email')).count()) await p.fill(T('order-email'), 'hong@example.com');
    await p.click(T('order-agree'));
    await p.click(T('order-refund-agree'));
    await p.click(T('submit-order'));
    ok(`[${width}] 아파트인데 동·호수가 없으면 막음`, (await p.getByText('상세 주소에 동·호수를 적어 주세요.').count()) === 1 && !(await p.isVisible(T('payment-step'))));
    ok(`[${width}] 동·호수가 없으면 저장 단추 없음`, !(await p.locator(T('save-address')).count()));
    await p.fill(T('order-address-detail'), '101동 101호');
    ok(`[${width}] 다 채우면 안내 사라짐`, !(await p.locator(T('order-missing')).count()));
    await p.uncheck(T('order-agree'));
    await p.click(T('submit-order'));
    ok(`[${width}] 동의만 빠지면 "필수 항목에 동의해 주세요"`, (await p.innerText(T('order-missing'))).includes('필수 항목에 동의해 주세요') && (await p.locator('[data-testid^=missing-]').count()) === 1);
    await p.waitForTimeout(700);
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/consent-missing-${width}.png` });
    await p.click(T('missing-agree'));
    await p.check(T('order-agree'));
    await shot(p, `address-filled-${width}`);
    await p.click(T('save-address'));
    ok(`[${width}] 내 주소에 저장`, (await p.locator(T('saved-address')).innerText()).trim() === `(10364) ${APT.roadAddress} 101동 101호`);
    ok(`[${width}] 어디에 저장되는지 안내`, (await p.innerText(T('address-book-note'))).includes('이 기기의 브라우저에만'));
    await shot(p, `address-saved-${width}`);
    ok(`[${width}] 옆으로 넘치지 않음`, !(await wide(p)));

    await pickup(p, 'gs_half');
    ok(`[${width}] 반값택배에 집 주소가 안 들어감`, (await p.inputValue(T('order-address'))) === '' && !(await p.locator(T('find-postcode')).count()) && !(await p.locator(T('saved-address')).count()));
    const total = async () => { await p.waitForTimeout(150); return Number(await p.locator(T('total-amount')).getAttribute('data-total')); };
    await p.fill(T('order-address'), 'GS25 일산중산점');
    const land = await total();
    await p.check(T('gs-far'));
    ok(`[${width}] 제주·섬 점포로 체크하면 1,700원 더함`, (await total()) === land + 1700, await total());
    await p.uncheck(T('gs-far'));
    ok(`[${width}] 풀면 육지 요금`, (await total()) === land);
    await p.fill(T('order-address'), 'GS25 서귀포점');
    ok(`[${width}] 이름에 제주·섬이 있으면 저절로 더함`, (await total()) === land + 1700 && (await p.isChecked(T('gs-far'))) && (await p.isDisabled(T('gs-far'))));
    if (SHOTS) { await p.locator(T('gs-far')).scrollIntoViewIfNeeded(); await p.screenshot({ path: `${SHOTS}/gs-far-${width}.png` }); }
    await p.fill(T('order-address'), 'GS25 일산중산점');
    ok(`[${width}] 육지 점포로 고치면 다시 뺌`, (await total()) === land);
    await p.click(T('save-address'));
    await pickup(p, 'store');
    ok(`[${width}] 방문 수령은 주소 칸 없음`, !(await p.locator(T('order-address')).count()));
    await pickup(p, 'delivery');
    ok(`[${width}] 택배로 돌아오면 집 주소 그대로`, (await p.inputValue(T('order-address-detail'))) === '101동 101호');

    const consent = p.locator(T('order-info-consent-box'));
    const words = await consent.innerText();
    ok(`[${width}] 보관 동의는 선택이고 미리 체크하지 않음`, words.includes('선택') && !(await p.isChecked(T('order-info-consent'))));
    ok(`[${width}] 동의했을 때·안 했을 때 기간 안내`, words.includes('1년') && words.includes('14일 뒤') && (await p.innerText(T('order-agree-box'))).includes('5년'), words);
    if (SHOTS) { await consent.scrollIntoViewIfNeeded(); await p.screenshot({ path: `${SHOTS}/consent-${width}.png` }); }
    if (width < 700) await p.check(T('order-info-consent'));
    await p.click(T('submit-order'));
    await p.waitForSelector(T('payment-step'));
    await p.route('https://js.tosspayments.com/**', (route) => route.abort());
    await p.click(T('confirm-payment'));
    await p.waitForSelector(T('receipt'));
    const order = await p.evaluate(() => JSON.parse(localStorage.getItem('copybox.v3.db')).orders[0]);
    ok(`[${width}] 고른 대로 보관 동의 저장`, order.infoRetentionConsent === width < 700);
    ok(`[${width}] 주문에 우편번호까지 저장`, order.address === `(10364) ${APT.roadAddress} 101동 101호`, order.address);

    await p.goto(U + '?again=1#/a4', { waitUntil: 'networkidle' });
    await toForm(p);
    ok(`[${width}] 다음 주문에 자동으로 채움`, (await p.inputValue(T('order-zonecode'))) === '10364' && (await p.inputValue(T('order-address-detail'))) === '101동 101호');
    await p.fill(T('order-address'), '서울 마포구 월드컵북로 100');
    ok(`[${width}] 직접 고치면 우편번호 비움`, (await p.inputValue(T('order-zonecode'))) === '');
    await p.click(T('saved-address'));
    ok(`[${width}] 내 주소를 누르면 다시 채움`, (await p.inputValue(T('order-zonecode'))) === '10364');
    await p.click(T('remove-address'));
    const left = () => p.evaluate(() => JSON.parse(localStorage.getItem('copybox.addresses.v1') ?? '[]').map((row) => row.kind).join());
    ok(`[${width}] ✕로 지우면 브라우저에서도 사라짐`, (await left()) === 'gs_half', await left());
    await p.goto(U + '#/history', { waitUntil: 'networkidle' });
    const until = p.locator(T('history-keep-until'));
    if (width < 700) {
      const date = await p.evaluate(() => { const d = new Date(); d.setFullYear(d.getFullYear() + 1); return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`; });
      ok(`[${width}] 동의했으면 내 주문에 지워지는 날짜`, (await until.innerText()).includes(date), await until.innerText());
      if (SHOTS) { await until.scrollIntoViewIfNeeded(); await p.screenshot({ path: `${SHOTS}/keep-until.png` }); }
    } else ok(`[${width}] 동의 안 했으면 1년 날짜 없음`, !(await until.count()));
    await p.getByRole('button', { name: '로그아웃' }).first().click();
    await p.waitForTimeout(300);
    ok(`[${width}] 로그아웃하면 모두 지움`, (await p.evaluate(() => localStorage.getItem('copybox.addresses.v1'))) === null);
    await p.context().close();
  }

  const p = await open(360, true);
  await p.click(T('find-postcode'));
  await p.waitForSelector(T('address-notice'));
  ok('카카오가 막히면 직접 적게 안내', (await p.innerText(T('address-notice'))).includes('직접 적어') && !(await p.locator(T('postcode-search')).count()));
  await p.fill(T('order-address'), '서울 마포구 월드컵북로 100');
  ok('직접 적어도 저장 가능', await p.isVisible(T('save-address')));
  await p.goto(U + '#/privacy', { waitUntil: 'networkidle' });
  const policy = await p.innerText(T('page-privacy'));
  ok('처리방침에 보관 기간', policy.includes('마지막 주문일부터 1년') && policy.includes('출고·배송 완료 14일 뒤까지'));
  if (SHOTS) { await p.getByText('3. 보관 기간').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${SHOTS}/policy.png` }); }
  ok('처리방침에 카카오 우편번호', (await p.innerText(T('privacy-postcode'))).includes('카카오'));
  await browser.close();
})();
