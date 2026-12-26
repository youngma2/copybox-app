// 명함 인쇄 PDF의 잉크 총량(C+M+Y+K) — 모든 틀·템플릿 × 색 × 앞뒤, 어두운 로고·사진, 모든 색. 한도는 src/config/ai-proof.ts 의 maxInkPercent
// 사용: node scripts/verify-card-ink.cjs [PDF를 남길 폴더]  (개발 서버를 스스로 띄웁니다)
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { chromium } = require('playwright');
const { PDFDocument, PDFName, PDFRawStream } = require('pdf-lib');

const out = process.argv[2];
let failed = 0;
const ok = (name, pass, extra = '') => { console.log(pass ? 'PASS' : 'FAIL', name, extra); if (!pass) failed += 1; };

/** PDF 안의 가장 진한 자리(%) — 색 명령과 CMYK 그림의 모든 점. 겹치는 면은 덮어 찍고 반투명은 섞이므로 이보다 진해지지 않습니다. */
async function inkOf(bytes) {
  const pdf = await PDFDocument.load(bytes);
  const found = { fill: 0, image: 0, other: [], fills: new Set() };
  for (const [, object] of pdf.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream)) continue;
    const data = object.dict.get(PDFName.of('Filter')) ? zlib.inflateSync(Buffer.from(object.contents)) : Buffer.from(object.contents);
    if (object.dict.get(PDFName.of('Subtype'))?.toString() === '/Image') {
      const space = object.dict.get(PDFName.of('ColorSpace')).toString();
      if (space === '/DeviceCMYK') for (let at = 0; at < data.length; at += 4) found.image = Math.max(found.image, (data[at] + data[at + 1] + data[at + 2] + data[at + 3]) / 2.55);
      else if (space !== '/DeviceGray') found.other.push(space);
      continue;
    }
    const text = data.toString('latin1');
    if (/ (rg|RG|g|G)\b/.test(text)) found.other.push('RGB·회색 명령');
    for (const [, ink] of text.matchAll(/((?:[\d.e-]+\s+){4})[kK]\b/g)) {
      found.fills.add(ink.trim());
      found.fill = Math.max(found.fill, ink.trim().split(/\s+/).reduce((sum, value) => sum + Number(value) * 100, 0));
    }
  }
  return found;
}

(async () => {
  const { createServer } = await import('vite');
  const server = await createServer({ server: { port: 5199, strictPort: true }, logLevel: 'error' });
  await server.listen();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    page.on('pageerror', (error) => ok(`화면 오류 ${error}`, false));
    // 모듈만 불러 쓰므로 앱 화면은 띄우지 않습니다.
    await page.route('**/ink-test', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
    await page.goto('http://127.0.0.1:5199/ink-test');
    await page.evaluate(async () => {
      const [pdf, design, templates, gallery, config, card] = await Promise.all(
        ['lib/card-pdf', 'lib/card-design', 'lib/card-templates', 'lib/card-gallery', 'config/card-design', 'config/business-card'].map((name) => import(`/src/${name}.ts`)),
      );
      window.kit = { ...pdf, ...design, ...templates, ...gallery, ...config, ...card };
      window.base64 = async (blob) => { const b = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let at = 0; at < b.length; at += 8192) s += String.fromCharCode(...b.subarray(at, at + 8192)); return btoa(s); };
      window.fields = Object.entries({ name: '김하늘', title: '대표', company: '하늘헤어', phone: '010-1234-5678', email: 'sky@example.com', address: '경기도 고양시 일산동구 중앙로 1234' }).map(([key, text]) => ({ key, label: key, text }));
      window.picture = (draw, type = 'image/png') => { const c = document.createElement('canvas'); c.width = 640; c.height = 400; draw(c.getContext('2d')); return { url: c.toDataURL(type, 0.6), width: 640, height: 400 }; };
    });
    const { limit, sweep } = await page.evaluate(async () => {
      const { PROOF_PRINT_SPEC } = await import('/src/config/ai-proof.ts');
      let max = 0; let at = ''; let shift = 0;
      for (let r = 0; r < 256; r += 3) for (let g = 0; g < 256; g += 3) for (let b = 0; b < 256; b += 3) {
        const [c, m, y, k] = kit.rgbToCmyk(r / 255, g / 255, b / 255);
        const sum = (c + m + y + k) * 100;
        if (sum > max) { max = sum; at = [r, g, b].join(); }
        if (Math.min(c, m, y, k) < 0 || Math.max(c, m, y, k) > 1) at = '범위 밖';
        // 먹 하나로 바꾸는 검정 말고는 화면 색에서 벗어난 정도
        if (c + m + y > 0) [[c, r], [m, g], [y, b]].forEach(([ink, value]) => { shift = Math.max(shift, Math.abs((1 - ink) * (1 - k) * 255 - value)); });
      }
      return { limit: PROOF_PRINT_SPEC.maxInkPercent, sweep: { max, at, shift } };
    });
    ok(`모든 색에서 ${limit}% 이하`, sweep.max <= limit + 0.01, `가장 진한 색 ${sweep.max.toFixed(1)}% (${sweep.at})`);
    // 먹은 두고 두 색(합 200%)을 줄일 때 생길 수 있는 가장 큰 차이. 한도를 내리면 커집니다 (240%면 11.5, 235%면 13.5)
    const least = ((3 - limit / 100) ** 2 / 8) * 255;
    ok('한도에 꼭 필요한 만큼만 색을 줄임(255 가운데)', sweep.shift <= least + 0.1, `${sweep.shift.toFixed(1)} / ${least.toFixed(1)}`);

    const count = await page.evaluate(() => [...kit.TEMPLATES, ...kit.GALLERY].length);
    let solid = { fill: 0 }; const others = [];
    for (let index = 0; index < count; index += 1) {
      const made = await page.evaluate(async (index) => {
        const template = [...kit.TEMPLATES, ...kit.GALLERY][index];
        const built = kit.buildDesign({ template, size: kit.CARD_SIZE_OPTIONS[0], fields, logo: null, trade: 'hair' });
        const rows = [];
        // 고를 수 있는 색 모두와, 저장된 주문에 있을 수 있는 아주 어두운 색
        for (const accent of [...kit.ACCENT_COLORS.map((row) => row.hex), '#04061F', '#200003']) rows.push(await base64(await kit.designPdf({ ...built, accent }, ['front', 'back'], null)));
        return { id: template.id, rows };
      }, index);
      for (const row of made.rows) {
        const ink = await inkOf(Buffer.from(row, 'base64'));
        if (ink.fill > solid.fill) solid = { fill: ink.fill, id: made.id };
        others.push(...ink.other);
        if (made.id !== 'blank' && ![...ink.fills].includes('0 0 0 1') && !/dark|blueprint|sign/.test(made.id)) others.push(`${made.id} 검은 글자가 K100 이 아님`);
      }
    }
    ok(`틀·템플릿 ${count}가지 × 색 × 앞뒤`, solid.fill <= limit + 0.01, `가장 진한 면 ${solid.fill.toFixed(1)}% (${solid.id})`);
    ok('모두 CMYK, 검은 글자는 K100', others.length === 0, [...new Set(others)].join());

    // 검정: 넓은 면은 K100+C15, 글자·선·작은 그림은 K100 하나 (영민님 12-26)
    const black = await page.evaluate(async () => {
      const make = async (id, change) => {
        const design = { ...kit.buildDesign({ template: kit.templateOf(id), size: kit.CARD_SIZE_OPTIONS[0], fields, logo: null, trade: 'hair' }), accent: '#141414' };
        return base64(await kit.designPdf(change ? change(design) : design, ['front'], null));
      };
      return {
        바탕: await make('dark'),
        띠: await make('side'),
        모양: await make('slant'),
        차양: await make('awning'),
        글자와선: await make('split'),
        테두리: await make('frame'),
      };
    });
    for (const [name, file] of Object.entries(black)) {
      const { fills } = await inkOf(Buffer.from(file, 'base64'));
      const wide = [...fills].includes('0.15 0 0 1');
      const mixed = [...fills].filter((ink) => ink.endsWith(' 1') && ink !== '0 0 0 1' && ink !== '0.15 0 0 1');
      ok(`검정 ${name}`, wide === /바탕|띠|모양|차양/.test(name) && mixed.length === 0, [...fills].join(' / '));
    }

    // 내보내기 전 검사가 어긋난 파일을 잡는지 — 규칙을 하나씩 어긴 PDF
    const caught = await page.evaluate(async () => {
      const { PDFDocument, StandardFonts, cmyk, rgb } = await import('/node_modules/.vite/deps/pdf-lib.js');
      const { checkCardPrint } = await import('/src/lib/card-print-check.ts');
      const MM = 72 / 25.4;
      const check = async (draw) => { const pdf = await PDFDocument.create(); await draw(pdf.addPage([92 * MM, 52 * MM]), pdf); return (await checkCardPrint(await pdf.save())).join(); };
      const box = (w, h, color) => (page) => page.drawRectangle({ x: 0, y: 0, width: w * MM, height: h * MM, color });
      return {
        '총량 236%': await check(box(20, 20, cmyk(0.8, 0.8, 0.26, 0.5))),
        '글자에 네 색 검정': await check(box(5, 1, cmyk(0.3, 0.3, 0.3, 1))),
        '가는 선에 진한 먹': await check(box(50, 1, cmyk(0.15, 0, 0, 1))),
        '넓은 검정에 먹만': await check(box(50, 20, cmyk(0, 0, 0, 1))),
        '진한 먹 C 30%': await check(box(50, 20, cmyk(0.3, 0, 0, 1))),
        'RGB 색': await check(box(20, 20, rgb(1, 0, 0))),
        '글꼴 그대로': await check(async (page, pdf) => page.drawText('A', { font: await pdf.embedFont(StandardFonts.Helvetica), color: cmyk(0, 0, 0, 1) })),
        '맞는 파일': await check((page) => { box(92, 52, cmyk(0.15, 0, 0, 1))(page); box(50, 1, cmyk(0, 0, 0, 1))(page); box(20, 20, cmyk(0.8, 0.8, 0.25, 0.5))(page); }),
      };
    });
    for (const [name, found] of Object.entries(caught)) ok(`내보내기 전 검사: ${name}`, (found === '') === (name === '맞는 파일'), found);

    // 규격마다 검정으로 — 어긋나면 designPdf 가 멈춥니다. '■' 글자는 바탕이 아니라 글자로
    const sizes = await page.evaluate(async () => {
      const stopped = []; let made = 0; const seen = new Set();
      for (const size of kit.CARD_SIZE_OPTIONS) {
        const key = `${size.widthMm}x${size.heightMm}`;
        if (seen.has(key)) continue;
        seen.add(key);
        for (const template of [...kit.TEMPLATES, ...kit.GALLERY]) {
          const built = { ...kit.buildDesign({ template, size, fields: fields.map((row) => (row.key === 'title' ? { ...row, text: '■' } : row)), logo: null, trade: 'hair' }), accent: '#141414' };
          for (const side of [built.front, built.back]) side.items = side.items.map((item) => (item.kind === 'text' && item.text === '■' ? { ...item, sizePt: 40 } : item));
          try { await kit.designPdf(built, ['front', 'back'], null); made += 1; } catch (error) { stopped.push(`${template.id} ${key} ${error.message}`); }
        }
      }
      return { stopped, made, sizes: [...seen].join() };
    });
    ok('규격마다 검정 템플릿이 검사를 통과', sizes.stopped.length === 0 && sizes.made > 0, `${sizes.made}개 (${sizes.sizes}) ${sizes.stopped.join(' / ')}`);

    const PICTURES = {
      '남색 로고': 'x.fillStyle="#050A2E";x.fillRect(40,40,560,320)',
      '어두운 색 띠 사진': 'for(let i=0;i<640;i+=1){x.fillStyle=`hsl(${i*360/640} 100% 50%)`;x.fillRect(i,0,1,400)}const g=x.createLinearGradient(0,0,0,400);g.addColorStop(0,"rgba(0,0,0,0)");g.addColorStop(1,"#000");x.fillStyle=g;x.fillRect(0,0,640,400)',
      '검은 글자 로고(JPG)': 'x.fillStyle="#fff";x.fillRect(0,0,640,400);x.fillStyle="#141414";x.font="bold 90px sans-serif";x.fillText("COPYBOX",60,170);x.fillStyle="#B8262C";x.fillRect(60,190,300,20);x.fillStyle="#141414";x.font="24px sans-serif";x.fillText("printing & binding since 2017",60,240)',
    };
    for (const [name, code] of Object.entries(PICTURES)) {
      const bytes = Buffer.from(await page.evaluate(async ([code, jpg]) => {
        const logo = picture(new Function('x', code), jpg ? 'image/jpeg' : 'image/png');
        const design = kit.buildDesign({ template: kit.templateOf('dark'), size: kit.CARD_SIZE_OPTIONS[0], fields, logo, trade: 'hair' });
        return base64(await kit.designPdf(design, ['front', 'back'], logo));
      }, [code, /JPG/.test(name)]), 'base64');
      const ink = await inkOf(bytes);
      ok(name, ink.image > 0 && ink.image <= limit + 0.01 && ink.other.length === 0, `가장 진한 점 ${ink.image.toFixed(1)}%`);
      if (out) fs.writeFileSync(path.join(out, `ink-${name}.pdf`), bytes);
    }
  } finally {
    await browser.close();
    await server.close();
  }
  process.exitCode = failed ? 1 : 0;
})().catch((error) => { console.error('FAIL', error); process.exit(1); });
