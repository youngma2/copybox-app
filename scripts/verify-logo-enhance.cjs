// 작은 로고 보정하고 고르기 — 사용: npm run build && npx vite preview --port 4175 후 node scripts/verify-logo-enhance.cjs [BASE] (그림 저장: SHOT=폴더)
const { buildSync } = require('esbuild');
const path = require('node:path');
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

/** 결과를 보고 셋 중 하나 — 보정한 로고 / 원래 로고 / 새 파일. 횟수나 [다시]는 없습니다 */
async function decide(browser, U, ok) {
  const { context, page, put, seen } = await open(browser, U, [360, 740], null, ok);
  await put({ size: 150 }, '하나.png');
  await page.click(T('card-ai-logo-enhance-ask'));
  await page.waitForSelector(T('card-ai-logo-compare'));
  const words = await page.innerText(T('card-ai-logo'));
  ok('[결정] 보정한 로고·원래 로고·새 파일 올리기만, 횟수와 다시 보정은 없음', words.includes('보정한 로고') && words.includes('원래 로고') && words.includes('새 파일 올리기') && !/남음|다시/.test(words) && !(await seen('card-ai-logo-enhance-ask')) && !(await seen('card-ai-logo-change')), words);
  await page.click(T('card-ai-logo-compare-new'));
  const buffer = Buffer.from(await page.evaluate(draw, { type: 'image/png', size: 160 }), 'base64');
  await page.setInputFiles(T('card-ai-logo-files'), { name: '둘.png', mimeType: 'image/png', buffer });
  await page.waitForSelector(T('card-ai-logo-enhance-ask'));
  ok('[결정] 새 파일도 작으면 그 파일도 보정할 수 있음', !(await seen('card-ai-logo-compare')));
  await context.close();
}

/** 세 줄 로고를 그리고, 매장 PC가 찾은 글줄도 같이 만듭니다. 상호는 잘 보이고, 둘째 줄은 AI가 망가뜨렸고, 셋째 줄은 못 읽었습니다 */
const drawLines = async (paper) => {
  await Promise.all(['400', '600', '800'].map((weight) => document.fonts.load(`${weight} 40px "Pretendard Variable"`, '달무늬수제쌀과자전문점')));
  const [k, width, height] = [6, 200, 100];
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [width * k, height * k];
  const ctx = canvas.getContext('2d');
  if (paper) { ctx.fillStyle = paper; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  ctx.fillStyle = '#7a4526';
  ctx.beginPath(); ctx.arc(200, 220, 150, 0, 7); ctx.fill();
  const lines = [['달무늬', '800 210px', 300, true, true], ['수제 쌀과자 전문점', '400 66px', 410, false, true], ['SINCE 1998 GOYANG', '600 50px', 500, false, false]].map(([text, font, y, clear, read]) => {
    ctx.font = `${font} "Pretendard Variable"`;
    ctx.fillText(text, 430, y);
    const box = ctx.measureText(text);
    return { left: 430 - box.actualBoundingBoxLeft, top: y - box.actualBoundingBoxAscent, right: 430 + box.actualBoundingBoxRight, bottom: y + box.actualBoundingBoxDescent, text: read ? text : '', clear, canType: true, broken: !clear, color: '#7a4526' };
  });
  const small = document.createElement('canvas');
  [small.width, small.height] = [width, height];
  const low = small.getContext('2d');
  low.imageSmoothingQuality = 'high';
  low.drawImage(canvas, 0, 0, width, height);
  // 앱이 여백을 자른 자리(cropLogo, PAD 8)에 대한 비율로
  const { data } = low.getImageData(0, 0, width, height);
  let [left, top, right, bottom] = [width, height, 0, 0];
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const at = (y * width + x) * 4;
    if (paper ? Math.min(data[at], data[at + 1], data[at + 2]) > 244 : data[at + 3] < 8) continue;
    [left, right, top, bottom] = [Math.min(left, x), Math.max(right, x), Math.min(top, y), Math.max(bottom, y)];
  }
  [left, top, right, bottom] = [Math.max(0, left - 8), Math.max(0, top - 8), Math.min(width, right + 9), Math.min(height, bottom + 9)];
  localStorage.setItem('copybox.demo.logo-ai', JSON.stringify(lines.map(({ left: l, top: t, right: r, bottom: b, ...line }, no) => ({ ...line,
    // 오려 넣을 자리: 첫 줄은 틀린 값(앱이 스스로 잡음), 나머지는 글씨 둘레 1px
    area: no === 0 ? [0, 0, 0, 0] : [(l / k - left - 1) / (right - left), (t / k - top - 1) / (bottom - top), ((r - l) / k + 2) / (right - left), ((b - t) / k + 2) / (bottom - top)],
    x: (l / k - left) / (right - left), y: (t / k - top) / (bottom - top), w: (r - l) / k / (right - left), h: (b - t) / k / (bottom - top) }))));
  return small.toDataURL('image/png').split(',')[1];
};

/** 안 보이는 글만 글꼴로 다시 넣고, 틀리면 눌러서 입력 (영민님 2026-12-25) */
async function retype(browser, U, view, paper, ok) {
  const tag = `[글 ${view[0]} ${paper ? '흰 종이' : '투명'}]`;
  const { context, page, seen } = await open(browser, U, view, null, ok);
  const I = (id) => T(`card-ai-logo-${id}`);
  await page.setInputFiles(I('files'), { name: '로고.png', mimeType: 'image/png', buffer: Buffer.from(await page.evaluate(drawLines, paper), 'base64') });
  await page.click(I('enhance-ask'));
  await page.waitForSelector(I('letters'));
  ok(`${tag} 잘 보이는 글은 그대로, 안 보이는 두 줄만 따로 알림`, !(await seen('card-ai-logo-letters-row-0')) && (await seen('card-ai-logo-letters-row-1')) && (await seen('card-ai-logo-letters-row-2')));
  ok(`${tag} 읽은 글은 새로 넣고, 못 읽은 글은 지어내지 않음`, (await page.innerText(I('letters-row-1'))).includes('수제 쌀과자 전문점') && (await page.innerText(I('letters-row-2'))).includes('읽지 못해'));
  await page.click(I('letters-row-2'));
  ok(`${tag} 빈칸이면 넣을 수 없음`, await page.isDisabled(I('letters-save')));
  await page.fill(I('letters-text'), 'SINCE 1998 GOYANG');
  await page.waitForSelector(I('letters-draft'));
  const weight = await page.locator(`${I('letters-face')}[aria-checked=true]`).evaluate((element) => getComputedStyle(element).fontWeight + getComputedStyle(element).fontFamily.split(',')[0]);
  ok(`${tag} 가장 닮은 글꼴을 먼저 골라 둠`, weight.startsWith('600') && weight.includes('Pretendard'), weight);
  ok(`${tag} 옆으로 넘치지 않음`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('[data-testid=card-ai-logo] *')].every((element) => element.getBoundingClientRect().right <= innerWidth + 1)));
  if (process.env.SHOT) {
    await page.setViewportSize({ width: view[0], height: 2400 });
    await page.locator(T('card-ai-logo')).screenshot({ path: `${process.env.SHOT}/letters-${view[0]}-${paper ? 'paper' : 'clear'}-1.png` });
  }
  await page.click(I('letters-save'));
  await page.waitForSelector(I('letters-editor'), { state: 'detached' });
  ok(`${tag} 입력한 글이 들어가고, 아직 고르지는 않음`, (await page.innerText(I('letters-row-2'))).includes('SINCE 1998 GOYANG') && (await page.getAttribute(I('compare-after'), 'aria-checked')) === 'false');
  await page.click(I('compare-after'));
  const shown = () => page.locator(`${I('preview')} img`).evaluate(async (image) => {
    await image.decode();
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [image.naturalWidth, image.naturalHeight];
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let sum = 0;
    for (let at = 0; at < data.length; at += 4) sum += data[at + 3] ? 255 - data[at] : 0;
    return { width: image.naturalWidth, corner: data[3], sum };
  });
  await page.waitForTimeout(300);
  const typed = await shown();
  ok(`${tag} 고르면 글을 넣은 큰 그림으로, 투명한 바탕은 그대로`, typed.width >= 1500 && (paper ? true : typed.corner === 0), JSON.stringify(typed));
  // 잘 보이던 상호도 눌러서 고칠 수 있음
  await page.click(I('letters-spot-0'));
  ok(`${tag} 잘 보이는 글도 누르면 읽은 글이 적혀 있음`, (await page.inputValue(I('letters-text'))) === '달무늬');
  await page.fill(I('letters-text'), '달무리');
  await page.waitForTimeout(700);
  await page.click(I('letters-save'));
  await page.waitForSelector(I('letters-editor'), { state: 'detached' });
  await page.waitForTimeout(300);
  const changed = await shown();
  ok(`${tag} 이미 고른 뒤에 고쳐도 명함에 넣을 로고가 바뀜`, changed.sum !== typed.sum && (await page.getAttribute(I('compare-after'), 'aria-checked')) === 'true');
  await page.click(I('letters-spot-0'));
  await page.click(I('letters-undo'));
  await page.waitForSelector(I('letters-row-0'), { state: 'detached' });
  await page.waitForTimeout(300);
  ok(`${tag} [원래 글자로 두기]로 되돌림`, (await shown()).sum === typed.sum);
  if (process.env.SHOT) await page.locator(T('card-ai-logo')).screenshot({ path: `${process.env.SHOT}/letters-${view[0]}-${paper ? 'paper' : 'clear'}-2.png` });
  await page.click(I('compare-before'));
  ok(`${tag} 원래 로고로도 돌아갈 수 있음`, (await page.getAttribute(I('compare-before'), 'aria-checked')) === 'true');
  await context.close();
}

async function trouble(browser, U, mode, words, ok) {
  const { context, page, put, seen, size } = await open(browser, U, [360, 740], mode, ok);
  await put({ size: 150 });
  await page.click(T('card-ai-logo-enhance-ask'));
  await page.waitForSelector(T('card-ai-logo-enhance-notice'));
  ok(`[${mode}] ${mode === 'changed' ? '결과가 나왔으면 다시 보정은 없음' : '결과를 못 받았으면 다시 해 볼 수 있음'}`, (await seen('card-ai-logo-enhance-ask')) === (mode !== 'changed') && (await seen('card-ai-logo-enhance-bigger')));
  const text = await page.innerText(T('card-ai-logo-enhance-notice'));
  ok(`[${mode}] 이유를 알리고 원래 로고로 계속하게`, text.includes(words) && text.includes('원래 로고로 계속') && (await size()) === 300, text);
  await page.check(T('copyright-agree'));
  await page.click(T('step-next'));
  await page.waitForTimeout(300);
  ok(`[${mode}] 다음으로 넘어갈 수 있음`, !(await seen('card-ai-logo')));
  await context.close();
}

/** 글자·숫자 하나만 바뀐 보정도 막는지 — 앱의 sameShape 를 그대로 돌립니다 */
async function letters(browser, U, ok) {
  const { outputFiles } = buildSync({ entryPoints: [path.join(__dirname, '../src/lib/logo-pixels.ts')], bundle: true, write: false, format: 'iife', globalName: 'enhance' });
  const page = await (await browser.newContext()).newPage();
  await page.route('https://js.tosspayments.com/**', (route) => route.abort());
  await page.goto(U);
  await page.addScriptTag({ content: outputFiles[0].text });
  const rows = await page.evaluate(async () => {
    await document.fonts.load('800 40px "Pretendard Variable"', '카피박스수0COPYBQX');
    const sheet = (width, height) => {
      const canvas = document.createElement('canvas');
      [canvas.width, canvas.height] = [width, height];
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.imageSmoothingQuality = 'high';
      return { canvas, ctx };
    };
    /** 자리를 고정해 쓰므로 바꾼 글자만 달라집니다 */
    const write = (text, scale, { size, fill = '#1b2b5e', paper = '#ffffff' }) => {
      const step = size * (/[가-힣]/.test(text) ? 1 : 0.68);
      const { canvas, ctx } = sheet(Math.round(step * text.length + size) * scale, Math.round(size * 1.7) * scale);
      if (paper) { ctx.fillStyle = paper; ctx.fillRect(0, 0, canvas.width, canvas.height); }
      ctx.scale(scale, scale);
      ctx.fillStyle = fill;
      ctx.font = `800 ${size}px "Pretendard Variable"`;
      [ctx.textAlign, ctx.textBaseline] = ['center', 'middle'];
      [...text].forEach((letter, at) => ctx.fillText(letter, size / 2 + step * (at + 0.5), size * 0.85));
      return canvas;
    };
    const resize = (source, width, height) => { const { canvas, ctx } = sheet(width, height); ctx.drawImage(source, 0, 0, width, height); return canvas; };
    const jpg = async (source) => { const image = new Image(); image.src = source.toDataURL('image/jpeg', 0.6); await image.decode(); return resize(image, source.width, source.height); };
    const test = window.enhance.sameShape;
    const found = [];
    for (const size of [16, 20, 28, 36]) {
      for (const [kind, look] of [['흰 바탕', {}], ['투명', { paper: '' }], ['노란 글자', { fill: '#e8a51c' }], ['짙은 바탕', { fill: '#ffffff', paper: '#1b2b5e' }]]) {
        const style = { size, ...look };
        const tag = `${size}px ${kind}`;
        const low = write('COPYBOX 2781', 1, style);
        found.push([`${tag} 그대로 4배`, true, test(low, resize(low, low.width * 4, low.height * 4))]);
        found.push([`${tag} 또렷하게`, true, test(low, write('COPYBOX 2781', 4, style))]);
        if (style.paper !== '') {
          const soft = await jpg(resize(resize(low, Math.round(low.width * 0.7), Math.round(low.height * 0.7)), low.width, low.height));
          found.push([`${tag} 흐린 JPG를 또렷하게`, true, test(soft, write('COPYBOX 2781', 4, style))]);
        }
        for (const [from, to] of [['COPYBOX 2781', 'COPYBOX 2701'], ['COPYBOX 2781', 'COPYBQX 2781'], ['카피박스', '카피박수'], ['TEL 031-975-2781', 'TEL 031-975-2787']]) {
          found.push([`${tag} ${from} → ${to}`, false, test(write(from, 1, style), write(to, 4, style))]);
        }
      }
    }
    return found;
  });
  for (const [label, want] of [['그대로 키우거나 또렷하게만 한 보정은 통과', true], ['숫자·글자·받침 하나만 바뀌어도 막음', false]]) {
    const some = rows.filter((row) => row[1] === want);
    const wrong = some.filter((row) => row[2] !== want);
    ok(`[글자] ${label} (${some.length}가지)`, some.length > 0 && !wrong.length, wrong.map((row) => row[0]).join(' / '));
  }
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
    guard('결정', decide(browser, U, ok)),
    guard('글 투명', retype(browser, U, [360, 740], '', ok)),
    guard('글 흰 종이', retype(browser, U, [1280, 900], '#ffffff', ok)),
    guard('글자', letters(browser, U, ok)),
    guard('off', trouble(browser, U, 'off', '쉬고 있어요', ok)),
    guard('failed', trouble(browser, U, 'failed', '받지 못했어요', ok)),
    guard('changed', trouble(browser, U, 'changed', '모양이 달라져', ok)),
  ]);
  await browser.close();
})();
