// 명함 주문 화면: 규격 그림 비율, 용지 표기, 주소 찾기, 로고·사진 넣기 — 사용: npm run build && npx vite preview --port 4175 후 node scripts/verify-card-form.cjs [BASE]
const { chromium } = require('playwright');
(async () => {
  const U = process.argv[2] || 'http://127.0.0.1:4175/';
  const T = (id) => `[data-testid=${id}]`;
  const ok = (name, pass, extra = '') => { console.log(pass ? 'PASS' : 'FAIL', name, extra); if (!pass) process.exitCode = 1; };
  const browser = await chromium.launch();
  for (const [width, height] of [[360, 740], [1280, 900]]) {
    const context = await browser.newContext({ viewport: { width, height }, isMobile: width < 700, hasTouch: width < 700 });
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
    for (const id of ['standard', 'mini']) {
      const [cell, card] = [await page.locator(T(`card-size-${id}`)).boundingBox(), await shape(id)];
      ok(`${tag} 명함 그림이 칸 안에 여백을 두고 들어감 (${id})`, card.x - cell.x >= 6 && card.y - cell.y >= 6 && cell.x + cell.width - card.x - card.width >= 6 && cell.y + cell.height - card.y - card.height >= 6);
    }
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
    // 로고·명함 사진 넣기
    while (!(await page.isVisible(T('card-ai-logo')))) await page.click(T('step-next'));
    const draw = (w, h, type, clear) => page.evaluate(async ([w, h, type, clear]) => {
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      const context = canvas.getContext('2d');
      const pixels = context.createImageData(w, h);
      for (let i = 0; i < pixels.data.length; i += 4) { pixels.data[i] = Math.random() * 255; pixels.data[i + 1] = Math.random() * 255; pixels.data[i + 2] = Math.random() * 255; pixels.data[i + 3] = clear && i % 8 ? 0 : 255; }
      context.putImageData(pixels, 0, 0);
      const bytes = new Uint8Array(await new Promise((done) => canvas.toBlob((blob) => blob.arrayBuffer().then(done), type, 1)));
      let text = ''; for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
      return btoa(text);
    }, [w, h, type, clear]).then((data) => Buffer.from(data, 'base64'));
    const put = async (id, name, mimeType, buffer) => { await page.setInputFiles(T(id), { name, mimeType, buffer }); };
    const accept = (id) => page.getAttribute(T(id), 'accept');
    ok(`${tag} 사진첩은 그림만`, (await accept('card-ai-logo-album')) === 'image/*');
    const buttons = await page.locator(`${T('card-ai-logo')} [data-testid^=card-ai-logo-open-]`).allInnerTexts();
    ok(`${tag} ${width < 700 ? '휴대폰은 사진첩과 파일' : 'PC는 내 컴퓨터에서 고르기 하나'}`,
      width < 700 ? buttons.includes('사진첩에서 고르기') : buttons.length === 1 && buttons[0].startsWith('내 컴퓨터에서'), buttons.join());
    const photo = page.locator(T('card-ai-sample'));
    // 설정 AI_PROOF.cardPhoto 를 켠 빌드에서도 돌릴 수 있습니다.
    if (await photo.count()) {
      ok(`${tag} 명함 사진 칸 설명과 카메라`, (await photo.innerText()).includes('최대한 비슷하게') && (await page.getAttribute(T('card-ai-sample-camera'), 'capture')) === 'environment');
    } else ok(`${tag} 명함 사진 칸은 꺼 둠`, !(await page.innerText(T('card-ai-proof'))).includes('명함 사진'));
    await page.click(T('card-ai-logo-skip'));
    ok(`${tag} 로고 없이 하기`, (await page.innerText(T('card-ai-logo'))).includes('로고 없이 만들어요'));
    await page.click(T('card-ai-logo-unskip'));
    const big = await draw(2000, 1500, 'image/png', true);
    await put('card-ai-logo-album', '큰로고.png', 'image/png', big);
    await page.waitForSelector(T('card-ai-logo-preview'), { timeout: 20000 });
    const shown = await page.innerText(T('card-ai-logo-preview'));
    ok(`${tag} 5MB 넘는 투명 PNG는 PNG로 줄임`, big.length > 5 * 1024 * 1024 && shown.includes('큰로고.png') && parseFloat(shown.match(/([\d.]+)MB/)?.[1] ?? '0') <= 5, `${big.length} → ${shown.replace(/\n/g, ' ')}`);
    ok(`${tag} 큰 그림은 흐림 안내 없음`, (await page.locator(T('card-ai-logo-small')).count()) === 0);
    await page.click(T('card-ai-logo-change'));
    await put('card-ai-logo-album', '작은로고.webp', 'image/webp', await draw(200, 100, 'image/webp'));
    await page.waitForSelector(T('card-ai-logo-small'));
    ok(`${tag} 작은 그림은 안내만 하고 받음 · WebP는 JPG로`, (await page.innerText(T('card-ai-logo-preview'))).includes('작은로고.jpg'));
    await page.click(T('card-ai-logo-remove'));
    await put('card-ai-logo-files', '로고.ai', 'application/octet-stream', Buffer.from('%PDF-1.5'));
    await page.waitForSelector(T('card-ai-logo-preview'));
    ok(`${tag} AI 파일은 JPG·PNG로 올려 달라고 안내`, (await page.innerText(T('card-ai-logo-unreadable'))).includes('JPG·PNG'));
    ok(`${tag} '매장에서 확인' 같은 말 없음`, !(await page.innerText(T('card-ai-proof'))).includes('매장에서'));
    ok(`${tag} AI 파일은 그대로`, (await page.innerText(T('card-ai-logo-preview'))).includes('로고.ai'));
    await put('card-ai-logo-album', 'IMG_1.HEIC', 'image/heic', Buffer.from('heic'));
    await page.waitForSelector(T('card-ai-logo-error'));
    ok(`${tag} HEIC는 이유를 알려 줌`, (await page.innerText(T('card-ai-logo-error'))).includes('HEIC'));
    ok(`${tag} 로고 칸도 옆으로 넘치지 않음`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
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
