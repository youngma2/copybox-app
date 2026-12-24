// 명함 로고 파일(PDF·AI·SVG) 그림으로 바꾸기, 흐림 안내 — 사용: npm run build && npx vite preview --port 4175 후 node scripts/verify-logo-file.cjs [BASE]
const { chromium } = require('playwright');

const pdf = (content, { pages = 1, width = 595, height = 842, resources = '', objects = '' } = {}) => {
  const kids = Array.from({ length: pages }, (_, index) => `${10 + index} 0 R`).join(' ');
  const page = Array.from({ length: pages }, (_, index) => `${10 + index} 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${width} ${height}]/Contents 4 0 R/Resources<<${resources}>>>>endobj\n`).join('');
  return Buffer.from(`%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[${kids}]/Count ${pages}>>endobj\n${page}4 0 obj<</Length ${content.length}>>stream\n${content}\nendstream endobj\n${objects}trailer<</Root 1 0 R>>\n%%EOF`, 'latin1');
};
const MARK = '1 0 0 rg 100 700 60 30 re f 0 0 1 rg 120 710 20 10 re f'; // A4 구석의 작은 로고 60x30pt
const FONT = '/Font<</F1<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>>>';

(async () => {
  const U = process.argv[2] || 'http://127.0.0.1:4175/';
  const T = (id) => `[data-testid=${id}]`;
  const ok = (name, pass, extra = '') => { console.log(pass ? 'PASS' : 'FAIL', name, pass ? '' : extra); if (!pass) process.exitCode = 1; };
  const browser = await chromium.launch();
  for (const [width, height] of [[360, 740], [1280, 900]]) {
    const tag = `[${width}]`;
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 });
    await context.addInitScript(() => localStorage.setItem('copybox.notice.dismissUntil', String(Date.now() + 9e9)));
    await context.route('https://js.tosspayments.com/**', (route) => route.abort());
    const outside = [];
    await context.route('**evil.example/**', (route) => { outside.push(route.request().url()); return route.abort(); });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    page.on('pageerror', (error) => ok(`${tag} 화면 오류 ${error}`, false));
    await page.goto(`${U}#/card`);
    await page.waitForSelector(T('card-info-name'), { state: 'attached' });
    const next = async (id) => { while (!(await page.isVisible(T(id)))) { await page.click(T('step-next')); await page.waitForTimeout(150); } };
    await next('card-info-name');
    await page.fill(T('card-info-name'), '홍길동');
    await page.fill(T('card-info-phone'), '010-1111-2222');
    await next('card-ai-logo');

    const clear = async () => { if (await page.isVisible(T('card-ai-logo-remove'))) await page.click(T('card-ai-logo-remove')); };
    const put = async (name, mimeType, buffer) => {
      await clear();
      await page.setInputFiles(T('card-ai-logo-files'), { name, mimeType, buffer });
      await page.waitForFunction(() => document.querySelector('[data-testid=card-ai-logo-preview] img, [data-testid=card-ai-logo-error]'));
      if (await page.isVisible(T('card-ai-logo-error'))) return { error: await page.innerText(T('card-ai-logo-error')) };
      const picture = await page.locator(`${T('card-ai-logo-preview')} img`).evaluate(async (image) => {
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
        const context = canvas.getContext('2d');
        context.drawImage(image, 0, 0);
        const at = (x, y) => [...context.getImageData(Math.floor(x * (canvas.width - 1)), Math.floor(y * (canvas.height - 1)), 1, 1).data];
        return { width: canvas.width, height: canvas.height, middle: at(0.5, 0.5), side: at(0.1, 0.5), corner: at(0, 0) };
      });
      return { ...picture, blurry: await page.isVisible(T('card-ai-logo-small')), converted: await page.isVisible(T('card-ai-logo-converted')) };
    };
    const like = (color, want) => color.every((value, index) => Math.abs(value - want[index]) < 12);

    let got = await put('로고.pdf', 'application/pdf', pdf(MARK));
    ok(`${tag} PDF: 여백을 잘라 2000px 그림으로`, got.width >= 1990 && got.width <= 2010 && Math.abs(got.width / got.height - 2) < 0.1, JSON.stringify(got));
    ok(`${tag} PDF: 색 그대로, 바탕 투명`, like(got.middle, [0, 0, 255, 255]) && like(got.side, [255, 0, 0, 255]) && got.corner[3] < 60, JSON.stringify(got));
    ok(`${tag} PDF: 바꾼 그림이라고 알리고 흐림 안내 없음`, got.converted && !got.blurry);

    got = await put('로고.ai', 'application/postscript', pdf(MARK));
    ok(`${tag} PDF로 읽히는 AI도 바꿈`, got.width >= 1990 && got.converted, JSON.stringify(got));
    if (process.env.SHOT && width === 360) await page.locator(T('card-ai-logo')).screenshot({ path: process.env.SHOT });
    ok(`${tag} 파일 이름은 손님이 고른 이름`, (await page.innerText(T('card-ai-logo-preview'))).includes('로고.ai'));

    const asks = '사진이나 PNG로 올려 주세요';
    got = await put('옛.ai', 'application/postscript', pdf('BT /F1 12 Tf 50 700 Td (This is an Adobe Illustrator File that was saved without PDF Content.) Tj ET', { resources: FONT }));
    ok(`${tag} PDF 없이 저장한 AI는 안내`, got.error?.includes(asks), JSON.stringify(got));
    got = await put('로고.eps', 'application/postscript', Buffer.from('%!PS-Adobe-3.0 EPSF-3.0\n'));
    ok(`${tag} EPS는 안내`, got.error?.includes(asks), JSON.stringify(got));
    got = await put('깨짐.pdf', 'application/pdf', Buffer.from('%PDF-1.5'));
    ok(`${tag} 깨진 PDF는 안내`, got.error?.includes(asks), JSON.stringify(got));
    got = await put('빈.pdf', 'application/pdf', pdf('1 1 1 rg 0 0 595 842 re f'));
    ok(`${tag} 빈 종이는 안내`, got.error?.includes(asks), JSON.stringify(got));
    got = await put('책.pdf', 'application/pdf', pdf(MARK, { pages: 3 }));
    ok(`${tag} 여러 쪽 PDF는 안내`, got.error?.startsWith('3쪽'), JSON.stringify(got));

    const photo = (edge) => pdf('q 300 0 0 300 50 400 cm /I Do Q', {
      resources: '/XObject<</I 5 0 R>>',
      objects: `5 0 obj<</Type/XObject/Subtype/Image/Width ${edge}/Height ${edge}/ColorSpace/DeviceGray/BitsPerComponent 1/Filter/ASCIIHexDecode/Length ${Math.ceil(edge / 8) * 2 * edge + 1}>>stream\n${'00'.repeat(Math.ceil(edge / 8) * edge)}>\nendstream endobj\n`,
    });
    ok(`${tag} 작은 사진만 든 PDF는 흐림 안내`, (await put('사진.pdf', 'application/pdf', photo(80))).blurry === true);
    ok(`${tag} 큰 사진이 든 PDF는 안내 없음`, (await put('큰사진.pdf', 'application/pdf', photo(800))).blurry === false);

    const svg = `<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY c "#00aa00">]><svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 400 400" width="100%" onload="top.hacked=1">
      <style>@import url(https://evil.example/a.css); .b{fill:url(https://evil.example/b.svg#x)}</style>
      <script>top.hacked=1;fetch('https://evil.example/s')</script>
      <foreignObject width="9" height="9"><iframe xmlns="http://www.w3.org/1999/xhtml" src="https://evil.example/f"/></foreignObject>
      <image href="https://evil.example/i.png" width="9" height="9"/><image xlink:href="//evil.example/x.png" width="9" height="9"/><use href="https://evil.example/u.svg#a"/>
      <a href="javascript:top.hacked=1"><rect x="100" y="150" width="200" height="100" fill="&c;" style="stroke:url('https://evil.example/c')"/></a></svg>`;
    got = await put('로고.svg', 'image/svg+xml', Buffer.from(svg));
    ok(`${tag} SVG: 여백을 잘라 2000px 투명 그림으로`, got.width >= 1990 && Math.abs(got.width / got.height - 2) < 0.1 && like(got.middle, [0, 170, 0, 255]) && got.corner[3] < 60, JSON.stringify(got));
    ok(`${tag} SVG 안의 스크립트 안 돌고 바깥 주소 안 부름`, !outside.length && !(await page.evaluate(() => window.hacked)), outside.join());
    got = await put('html.svg', 'image/svg+xml', Buffer.from('<html><script>top.hacked=1</script></html>'));
    ok(`${tag} SVG가 아닌 것은 안내`, got.error?.includes(asks) && !(await page.evaluate(() => window.hacked)), JSON.stringify(got));

    // 흐림 안내 — 여백을 뺀 로고만 잽니다
    const image = (size, logo, type) => page.evaluate(async ([size, logo, type]) => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const context = canvas.getContext('2d');
      if (type === 'image/jpeg') { context.fillStyle = '#fff'; context.fillRect(0, 0, size, size); }
      context.fillStyle = '#123456';
      context.fillRect((size - logo) / 2, (size - logo) / 2, logo, logo / 2);
      return canvas.toDataURL(type).split(',')[1];
    }, [size, logo, type]).then((data) => Buffer.from(data, 'base64'));
    ok(`${tag} 큰 흰 종이 속 작은 로고(300px)는 흐림 안내`, (await put('a.jpg', 'image/jpeg', await image(2000, 300, 'image/jpeg'))).blurry === true);
    ok(`${tag} 투명 여백 속 작은 로고도`, (await put('a.png', 'image/png', await image(2000, 300, 'image/png'))).blurry === true);
    got = await put('b.jpg', 'image/jpeg', await image(800, 560, 'image/jpeg'));
    ok(`${tag} 560px 로고는 안내 없음`, got.blurry === false && !got.converted, JSON.stringify(got));
    ok(`${tag} 옆으로 넘치지 않음`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

    // 주문하면 바꾼 그림이 먼저, 원본이 다음 (시안 PC는 첫 PNG·JPG를 씀)
    await put('우리 로고.ai', 'application/postscript', pdf(MARK));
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
    ok(`${tag} 주문에 그림과 원본이 순서대로`, files.join() === '1:우리 로고.png,2:우리 로고.ai', files.join());
    await context.close();
  }
  await browser.close();
})();
