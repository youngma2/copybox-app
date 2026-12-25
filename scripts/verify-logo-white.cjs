// 로고 안쪽에 갇힌 흰색 고르기 — 사용: npm run build && npx vite preview --port 4175 후 node scripts/verify-logo-white.cjs [BASE] (그림 저장: SHOT=폴더)
const { chromium } = require('playwright');

/** 시험 로고 (브라우저 안에서 그림). O 두 개와 M·N */
const draw = async ({ kind, type }) => {
  const canvas = document.createElement('canvas');
  canvas.width = 1200; canvas.height = 500;
  const ctx = canvas.getContext('2d');
  if (kind !== 'clear' && kind !== 'white-shape') { ctx.fillStyle = kind === 'plate' ? '#1b2b5e' : '#ffffff'; ctx.fillRect(0, 0, 1200, 500); }
  ctx.lineWidth = 50;
  if (kind === 'plate') { ctx.fillStyle = '#ffffff'; ctx.fillRect(400, 150, 400, 200); }
  else if (kind === 'solid') { ctx.fillStyle = '#7a4526'; ctx.fillRect(300, 100, 600, 300); }
  else if (kind === 'white-shape') { ctx.fillStyle = '#ffffff'; ctx.fillRect(300, 100, 600, 300); }
  else {
    ctx.strokeStyle = '#7a4526';
    for (const x of [400, 800]) { ctx.beginPath(); ctx.arc(x, 250, 140, 0, 7); if (kind === 'clear') { ctx.fillStyle = '#ffffff'; ctx.fill(); } ctx.stroke(); }
  }
  return canvas.toDataURL(type, 0.8).split(',')[1];
};

(async () => {
  const U = process.argv[2] || 'http://127.0.0.1:4175/';
  const T = (id) => `[data-testid=${id}]`;
  const ok = (name, pass, extra = '') => { console.log(pass ? 'PASS' : 'FAIL', name, pass ? '' : extra); if (!pass) process.exitCode = 1; };
  const browser = await chromium.launch();
  await Promise.all([[360, 740], [1280, 900]].map(async ([width, height]) => {
    const tag = `[${width}]`;
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 });
    await context.addInitScript(() => localStorage.setItem('copybox.notice.dismissUntil', String(Date.now() + 9e9)));
    await context.route('https://js.tosspayments.com/**', (route) => route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    page.on('pageerror', (error) => ok(`${tag} 화면 오류 ${error}`, false));
    const seen = (id) => page.isVisible(T(id));
    const start = async (manual) => {
      await page.goto(`${U}#/card`);
      await page.reload();
      await page.waitForSelector(T('card-info-name'), { state: 'attached' });
      if (manual) await page.click(T('card-ai-mode-manual'));
      const next = async (id) => { if (width >= 1024) return page.waitForSelector(T(id)); while (!(await seen(id))) { await page.click(T('step-next')); await page.waitForTimeout(150); } };
      await next('card-info-name');
      await page.fill(T('card-info-name'), '홍길동');
      await page.fill(T('card-info-phone'), '010-1111-2222');
      await next('card-ai-logo');
    };
    const put = async (kind, type = 'image/png') => {
      if (await seen('card-ai-logo-remove')) await page.click(T('card-ai-logo-remove'));
      const buffer = Buffer.from(await page.evaluate(draw, { kind, type }), 'base64');
      await page.setInputFiles(T('card-ai-logo-files'), { name: '로고.png', mimeType: type, buffer });
      await page.waitForSelector(T('card-ai-logo-preview'));
    };
    /** 지금 주문에 들어갈 파일의 바깥·글자·O 안쪽 색 */
    const read = () => page.locator(`${T('card-ai-logo-preview')} img`).evaluate(async (image) => {
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      const at = (x, y) => [...ctx.getImageData((x / 1200) * canvas.width, (y / 500) * canvas.height, 1, 1).data];
      return { outside: at(20, 20), ink: at(260, 250), hole: at(400, 250), width: canvas.width };
    });
    /** 바뀐 그림이 화면에 나올 때까지 3초까지 기다립니다 */
    const until = async (done) => { let got = await read(); for (let tries = 0; tries < 30 && !done(got); tries += 1) { await page.waitForTimeout(100); got = await read(); } return got; };
    const picked = async () => [await page.getAttribute(T('card-ai-logo-white-clear'), 'aria-checked'), await page.getAttribute(T('card-ai-logo-white-keep'), 'aria-checked')].join();

    await start(false);
    for (const [kind, label] of [['solid', '갇힌 흰색이 없는 로고'], ['plate', '꽉 찬 색 판의 흰 글자'], ['white-shape', '투명 바탕의 흰 로고']]) {
      await put(kind);
      ok(`${tag} ${label}는 묻지 않음`, !(await seen('card-ai-logo-white')));
    }
    for (const [kind, type, label] of [['ring', 'image/png', '흰 바탕 PNG'], ['ring', 'image/jpeg', '흰 바탕 JPG'], ['clear', 'image/png', '투명 바탕, 안쪽만 흰색']]) {
      await put(kind, type);
      ok(`${tag} ${label}: 묻고, 미리 골라 두지 않음`, (await seen('card-ai-logo-white')) && (await picked()) === 'false,false');
      await page.click(T('card-ai-logo-white-clear'));
      let got = await until(({ hole }) => hole[3] === 0);
      ok(`${tag} ${label}: [흰색 비우기]는 바깥·안쪽 모두 투명, 글자는 그대로`, got.outside[3] === 0 && got.hole[3] === 0 && got.ink[3] === 255 && Math.abs(got.ink[0] - 122) < 6 && got.width === 1200, JSON.stringify(got));
      await page.click(T('card-ai-logo-white-keep'));
      got = await until(({ hole }) => hole[3] === 255);
      ok(`${tag} ${label}: [그대로 두기]는 바깥만 투명, 안쪽은 흰색`, got.outside[3] === 0 && got.hole[3] === 255 && got.hole[0] > 235 && (await picked()) === 'false,true', JSON.stringify(got));
    }

    await put('ring');
    const [clear, keep] = [await page.locator(T('card-ai-logo-white-clear')).boundingBox(), await page.locator(T('card-ai-logo-white-keep')).boundingBox()];
    ok(`${tag} 두 칸 크기 같고 나란히`, Math.abs(clear.width - keep.width) < 2 && Math.abs(clear.height - keep.height) < 2 && Math.abs(clear.y - keep.y) < 2);
    ok(`${tag} 옆으로 넘치지 않음`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    if (process.env.SHOT) {
      const view = page.viewportSize();
      await page.setViewportSize({ width: view.width, height: 1500 });
      await page.locator(T('card-ai-logo')).screenshot({ path: `${process.env.SHOT}/white-${width}.png` });
      await page.setViewportSize(view);
    }
    if (await seen('step-next')) {
      await page.click(T('step-next'));
      ok(`${tag} 안 고르면 넘어가지 않고 알려 줌`, (await seen('card-ai-logo-white')) && (await page.innerText(T('card-ai-logo-white-error'))).includes('골라 주세요'));
      await page.click(T('card-ai-logo-white-clear'));
      ok(`${tag} 고르면 안내가 사라짐`, !(await seen('card-ai-logo-white-error')));
    } else {
      const asks = async () => (await page.locator('text=로고 안쪽 흰색을 비울지 골라 주세요').count()) > 0;
      await page.click(T('submit-order'));
      ok(`${tag} 안 고르면 주문할 때 알려 줌`, await asks());
      await page.click(T('card-ai-logo-white-clear'));
      ok(`${tag} 고르면 안내가 사라짐`, !(await asks()));
    }

    await start(true);
    await put('ring');
    ok(`${tag} [직접 만들기]에서도 물음`, (await seen('card-ai-logo-white')) && (await picked()) === 'false,false');
    await page.click(T('card-ai-logo-white-clear'));
    ok(`${tag} [직접 만들기]도 비운 파일로 바뀜`, (await until(({ hole }) => hole[3] === 0)).hole[3] === 0);
  }));
  await browser.close();
  console.log(process.exitCode ? '실패 있음' : '모두 통과');
})();
