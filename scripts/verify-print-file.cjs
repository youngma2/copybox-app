// 인쇄용 파일: 고른 쪽만 흑백으로 바꾸기 + 일부러 망가뜨린 파일을 모두 잡아내는지
// 사용: node scripts/verify-print-file.cjs  (시험 화면을 임시 폴더에 직접 빌드합니다)
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { degrees, PDFDocument, PDFName, PDFString, StandardFonts, rgb } = require('../node_modules/pdf-lib');

const ROOT = path.join(__dirname, '..');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'print-file-'));
const PDFS = path.join(DIR, 'pdf');
fs.mkdirSync(PDFS);
const ok = (name, pass, extra = '') => { console.log(pass ? 'PASS' : 'FAIL', name, pass ? '' : extra); if (!pass) process.exitCode = 1; };
const write = (name, bytes) => fs.writeFileSync(path.join(PDFS, name), bytes);
const load = (name) => PDFDocument.load(fs.readFileSync(path.join(PDFS, name)));
const CSS = '<style>@page{size:A4;margin:0}body{margin:0;font:11pt sans-serif}section{width:210mm;height:296.5mm;padding:18mm;box-sizing:border-box;page-break-after:always;overflow:hidden;position:relative}p{margin:0 0 5pt}</style>';

(async () => {
  execFileSync('npx', ['vite', 'build', 'scripts/print-file', '--config', 'vite.config.ts', '--outDir', path.join(DIR, 'app')], { cwd: ROOT, stdio: 'ignore' });
  const types = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.wasm': 'application/wasm' };
  const server = http.createServer((request, response) => {
    const name = request.url === '/' ? 'index.html' : request.url.slice(1);
    const file = [path.join(DIR, 'app', name), path.join(PDFS, name)].find((item) => fs.existsSync(item));
    if (!file) { response.statusCode = 404; response.end(); return; }
    response.setHeader('content-type', types[path.extname(file)] || 'application/octet-stream');
    response.end(fs.readFileSync(file));
  }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const browser = await chromium.launch();
  const maker = await browser.newPage();
  const page = await browser.newPage();
  page.on('pageerror', (error) => ok(`화면 오류 ${error}`, false));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => document.title === 'ready');

  const make = async (names, gray, out) => {
    const result = await page.evaluate(([a, b]) => window.make(a, b), [names, gray]);
    if (out && result.base64) write(out, Buffer.from(result.base64, 'base64'));
    delete result.base64;
    return result;
  };
  const check = (names, changed, gray) => page.evaluate(([a, b, c]) => window.check(a, b, c), [names, changed, gray]);
  const caught = async (name, names, changed, gray, want) => {
    const found = await check(names, changed, gray);
    ok(`잡아냄: ${name}`, found.some((row) => row.page === want.page && row.kind === want.kind), JSON.stringify(found));
  };
  const print = async (name, html) => {
    await maker.setContent(CSS + html, { waitUntil: 'load' });
    await maker.evaluate(() => Promise.all([...document.images].map((image) => image.decode())));
    write(name, await maker.pdf({ preferCSSPageSize: true, printBackground: true }));
  };
  const photo = (seed, width = 900, height = 600) => maker.evaluate(([s, w, h]) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
    const context = canvas.getContext('2d');
    for (let i = 0; i < 80; i += 1) {
      context.fillStyle = `hsl(${(i * 47 + s * 31) % 360} 75% ${35 + (i % 5) * 10}%)`;
      context.fillRect((i * 97 + s * 13) % w, (i * 61) % h, 260, 180);
    }
    const image = context.getImageData(0, 0, w, h);
    for (let i = 0; i < image.data.length; i += 1) if (i % 4 < 3) image.data[i] += (Math.random() - 0.5) * 24;
    context.putImageData(image, 0, 0);
    return canvas.toDataURL('image/jpeg', 0.9);
  }, [seed, width, height]);

  // ── 글·사진·투명·얇은 선이 섞인 6쪽
  const picture = await photo(1);
  const text = (number) => Array.from({ length: 16 }, (_, i) => `<p style="font-size:${i % 4 === 3 ? 7 : 11}pt">${number}-${i} 카피박스 인쇄 시험 문장입니다. 글자가 하나라도 바뀌면 안 됩니다. The quick brown fox 12,345원</p>`).join('');
  const book = (change = (html) => html, at = 2) => Array.from({ length: 6 }, (_, i) => {
    const number = i + 1;
    const html = `<section><h1 style="color:${number % 2 ? '#111' : '#c02020'}">${number}장 제목</h1><div class="t">${text(number)}</div>
      <table style="border-collapse:collapse"><tr><td style="border:.2pt solid #345;padding:4pt">표</td><td style="border:.2pt solid #345;padding:4pt;color:#06c">1,000원</td></tr></table>
      <img src="${picture}" style="width:55mm;opacity:.7;border-radius:8mm;position:absolute;right:15mm;bottom:15mm">
      <div style="position:absolute;left:20mm;bottom:20mm;width:50mm;height:20mm;background:linear-gradient(90deg,#28f,#fd0);mix-blend-mode:multiply"></div></section>`;
    return number === at ? change(html) : html;
  }).join('');
  const GRAY = [2, 4, 6];
  await print('book.pdf', book());
  const good = await make(['book.pdf'], GRAY, 'good.pdf');
  ok('글·사진·투명이 섞인 파일: 네 가지 비교 통과', good.ok, JSON.stringify(good));
  {
    const [before, after] = [await load('book.pdf'), await load('good.pdf')];
    const content = (doc, index) => Buffer.from(doc.getPage(index).node.Contents().contents ?? doc.getPage(index).node.Contents().asUint8Array?.() ?? []);
    ok('컬러 쪽은 원본 내용이 한 바이트도 안 바뀜', [0, 2, 4].every((index) => content(before, index).equals(content(after, index)) && content(after, index).length > 0));
    ok('흑백 쪽에는 흑백 그림 한 장만', GRAY.every((number) => {
      const resources = after.getPage(number - 1).node.Resources();
      const image = resources.lookup(PDFName.of('XObject')).lookup(PDFName.of('Gray'));
      return resources.keys().length === 1 && image.dict.get(PDFName.of('ColorSpace')) === PDFName.of('DeviceGray');
    }));
  }

  // ── 일부러 망가뜨린 파일 — 흑백 쪽
  const swap = (from, to) => (html) => html.replace(from, to);
  const broken = [
    ['한글 한 글자', swap('바뀌면', '바꾸면')],
    ['숫자 하나', swap('12,345', '12,346')],
    ['작은 글자(7pt)의 숫자 하나', (html) => html.replace(/(2-3 .*?)12,345/, '$112,846')],
    ['글자 한 줄 빠짐', (html) => html.replace(/<p[^>]*>2-5 .*?<\/p>/, '<p>&nbsp;</p>')],
    ['그림 빠짐', (html) => html.replace(/<img[^>]*>/, '')],
    ['글이 0.3mm 밀림', swap('class="t"', 'style="transform:translateY(.3mm)"')],
    ['표 선 빠짐', (html) => html.replace(/border:\.2pt solid #345;/g, '')],
  ];
  for (const [name, change] of broken) {
    await print('b.pdf', book(change));
    await make(['b.pdf'], GRAY, 'broken.pdf');
    await caught(`흑백 쪽 ${name}`, ['book.pdf'], 'broken.pdf', GRAY, { page: 2, kind: 'picture' });
  }
  // ── 컬러 쪽
  await print('b.pdf', book(swap('12,345', '12,346'), 3));
  await make(['b.pdf'], GRAY, 'broken.pdf');
  await caught('컬러 쪽 숫자 하나(글자)', ['book.pdf'], 'broken.pdf', GRAY, { page: 3, kind: 'text' });
  await caught('컬러 쪽 숫자 하나(그림)', ['book.pdf'], 'broken.pdf', GRAY, { page: 3, kind: 'picture' });
  await print('b.pdf', book((html) => html.replace('#06c', '#05c'), 3));
  await make(['b.pdf'], GRAY, 'broken.pdf');
  await caught('컬러 쪽 색이 조금 바뀜', ['book.pdf'], 'broken.pdf', GRAY, { page: 3, kind: 'picture' });
  // ── 파일 전체
  const edit = async (name, change) => { const doc = await load(name); await change(doc); write('broken.pdf', await doc.save()); };
  await edit('good.pdf', (doc) => doc.removePage(3));
  await caught('쪽 빠짐', ['book.pdf'], 'broken.pdf', GRAY, { page: null, kind: 'pages' });
  await edit('good.pdf', async (doc) => { const [copy] = await doc.copyPages(doc, [4]); doc.removePage(4); doc.insertPage(2, copy); });
  await caught('컬러 쪽 순서 바뀜', ['book.pdf'], 'broken.pdf', GRAY, { page: 3, kind: 'text' });
  await edit('good.pdf', async (doc) => { const [copy] = await doc.copyPages(doc, [5]); doc.removePage(5); doc.insertPage(3, copy); });
  await caught('흑백 쪽 순서 바뀜', ['book.pdf'], 'broken.pdf', [2, 4, 5, 6], { page: 4, kind: 'picture' });
  await edit('good.pdf', (doc) => doc.getPage(0).setSize(612, 792));
  await caught('종이 크기 바뀜', ['book.pdf'], 'broken.pdf', GRAY, { page: 1, kind: 'pages' });
  await edit('good.pdf', (doc) => doc.getPage(1).setRotation(degrees(180)));
  await caught('쪽이 돌아감', ['book.pdf'], 'broken.pdf', GRAY, { page: 2, kind: 'pages' });
  await edit('good.pdf', (doc) => doc.getPage(3).drawCircle({ x: 300, y: 830, size: 1.2, color: rgb(1, 0, 0) }));
  await caught('흑백 쪽에 빨간 점 하나', ['book.pdf'], 'broken.pdf', GRAY, { page: 4, kind: 'color' });
  await caught('흑백으로 안 바뀐 쪽', ['book.pdf'], 'book.pdf', GRAY, { page: 2, kind: 'color' });

  // ── 돌린 쪽 · 잘라 낸 쪽 · 메모 · 여러 파일 합치기
  const odd = await load('book.pdf');
  [90, 180, 270].forEach((angle, index) => odd.getPage(index).setRotation(degrees(angle)));
  odd.getPage(3).setCropBox(60, 90, 400, 600);
  odd.getPage(4).setMediaBox(-20, -30, 640, 900);
  const note = odd.context.register(odd.context.obj({ Type: 'Annot', Subtype: 'Square', Rect: [100, 100, 200, 160], F: 4, AP: { N: odd.context.register(odd.context.stream('1 1 0 rg 1 0 0 RG 4 w 2 2 96 56 re B', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 100, 60] })) } }));
  odd.getPage(5).node.set(PDFName.of('Annots'), odd.context.obj([note]));
  write('odd.pdf', await odd.save());
  for (const [name, gray] of [['모두 흑백', [1, 2, 3, 4, 5, 6]], ['반만 흑백', [2, 4]]]) {
    const result = await make(['odd.pdf'], gray);
    ok(`돌린 쪽·잘라 낸 쪽·메모가 있는 파일 (${name})`, result.ok, JSON.stringify(result));
  }
  const merged = await make(['book.pdf', 'odd.pdf', 'book.pdf'], [4, 8, 14], 'merged.pdf');
  ok('파일 세 개를 순서대로 합치고 가운데 쪽을 흑백으로', merged.ok && (await load('merged.pdf')).getPageCount() === 18, JSON.stringify(merged));
  await caught('합친 순서가 바뀜', ['odd.pdf', 'book.pdf', 'book.pdf'], 'merged.pdf', [4, 8, 14], { page: 1, kind: 'pages' });

  // ── 스캔한 책 (그림만)
  const scan = await PDFDocument.create();
  const scanPage = await scan.embedJpg(await photo(5, 1654, 2339));
  for (let i = 0; i < 3; i += 1) scan.addPage([595.28, 841.89]).drawImage(scanPage, { x: 0, y: 0, width: 595.28, height: 841.89 });
  write('scan.pdf', await scan.save());
  const scanResult = await make(['scan.pdf'], [2]);
  ok('스캔한 책', scanResult.ok, JSON.stringify(scanResult));

  // ── 바꾸면 안 되는 파일은 까닭을 말하고 멈춤
  const plain = await PDFDocument.create();
  plain.addPage([595, 842]).drawText('Hello 100', { x: 50, y: 700, size: 20, color: rgb(1, 0, 0), font: await plain.embedFont(StandardFonts.Helvetica) });
  write('plain.pdf', await plain.save());
  const plainResult = await make(['plain.pdf'], [1]);
  ok('영문 글꼴이 안 들어 있어도 멈춤', !plainResult.ok && /Helvetica/.test(plainResult.error || ''), JSON.stringify(plainResult));
  const fontless = await load('plain.pdf');
  const korean = fontless.context.obj({
    Type: 'Font', Subtype: 'Type0', BaseFont: 'HYSMyeongJo-Medium', Encoding: 'KSCms-UHC-H',
    DescendantFonts: [{ Type: 'Font', Subtype: 'CIDFontType0', BaseFont: 'HYSMyeongJo-Medium', CIDSystemInfo: { Registry: PDFString.of('Adobe'), Ordering: PDFString.of('Korea1'), Supplement: 1 }, FontDescriptor: { Type: 'FontDescriptor', FontName: 'HYSMyeongJo-Medium', Flags: 6, FontBBox: [0, -148, 1001, 880], ItalicAngle: 0, Ascent: 880, Descent: -148, CapHeight: 880, StemV: 93 } }],
  });
  fontless.getPage(0).node.set(PDFName.of('Resources'), fontless.context.obj({ Font: { K: korean } }));
  fontless.getPage(0).node.set(PDFName.of('Contents'), fontless.context.register(fontless.context.stream('BT /K 24 Tf 1 0 0 rg 60 700 Td <B0A1B3AA> Tj ET')));
  write('fontless.pdf', await fontless.save());
  const fontlessResult = await make(['fontless.pdf'], [1]);
  ok('한글 글꼴이 안 들어 있으면 멈추고 글꼴 이름을 말함', !fontlessResult.ok && /HYSMyeongJo-Medium/.test(fontlessResult.error || ''), JSON.stringify(fontlessResult));
  const locked = await load('plain.pdf');
  locked.context.trailerInfo.Encrypt = locked.context.register(locked.context.obj({ Filter: 'Standard', V: 1, R: 2, P: -4, O: PDFString.of('x'.repeat(32)), U: PDFString.of('x'.repeat(32)) }));
  write('locked.pdf', await locked.save({ useObjectStreams: false }));
  const lockedResult = await make(['locked.pdf'], [1]);
  ok('암호 걸린 파일은 멈춤', !lockedResult.ok && /암호/.test(lockedResult.error || ''), JSON.stringify(lockedResult));
  const outside = await make(['scan.pdf'], [4]);
  ok('없는 쪽 번호면 멈춤', !outside.ok && /쪽 번호/.test(outside.error || ''), JSON.stringify(outside));

  await browser.close();
  server.close();
  fs.rmSync(DIR, { recursive: true, force: true });
})();
