// 쪽수 잠금·용지·표지 단가·알뜰 출고 확인(데모) — 사용: npm run build && npx vite preview 후 node scripts/verify-print-options.cjs [주소]

const { chromium } = require('playwright');
const PDF = `${__dirname}/sample-6p.pdf`;
const MIXED = `${__dirname}/sample-mixed.pdf`;
const DOC = { name: '문서.docx', mimeType: 'application/octet-stream', buffer: Buffer.from('x') };
/** 쪽마다 그림 명령 하나 — 색이 조금 있는 쪽을 컬러로 세는지 봅니다 */
const drawPdf = (pages) => {
  const objects = ['<</Type/Catalog/Pages 2 0 R>>', `<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, i) => `${3 + i * 2} 0 R`).join(' ')}]>>`];
  pages.forEach((draw, i) => objects.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<<>>/Contents ${4 + i * 2} 0 R>>`, `<</Length ${draw.length}>>\nstream\n${draw}\nendstream`));
  let text = '%PDF-1.4\n';
  const at = objects.map((body, i) => {
    const start = text.length;
    text += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return `${String(start).padStart(10, '0')} 00000 n \n`;
  });
  const xref = text.length;
  return Buffer.from(`${text}xref\n0 ${at.length + 1}\n0000000000 65535 f \n${at.join('')}trailer\n<</Root 1 0 R/Size ${at.length + 1}>>\nstartxref\n${xref}\n%%EOF`);
};
const T = (id) => `[data-testid=${id}]`;
const ok = (label, cond, detail = '') => {
  console.log(cond ? 'PASS' : 'FAIL', label, cond ? '' : detail);
  if (!cond) process.exitCode = 1;
};
(async () => {
  const U = process.argv[2] || 'http://127.0.0.1:4175/';
  const browser = await chromium.launch();
  async function open(route) {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });
    await ctx.route('https://js.tosspayments.com/**', (r) => r.abort());
    const p = await ctx.newPage();
    p.setDefaultTimeout(8000);
    p.on('pageerror', (e) => ok(String(e), false));
    await p.addInitScript(() => localStorage.setItem('copybox.notice.dismissUntil', String(Date.now() + 9e9)));
    await p.goto(U + route);
    return p;
  }
  const upload = async (p, file) => {
    await p.click(T('order-step-1'));
    await p.setInputFiles(T('body-file-input'), file);
    await p.waitForSelector(T('body-file-row'));
    await p.check(T('copyright-agree'));
    await p.click(T('step-next'));
  };
  const order = async (p) => {
    await p.click(T('order-step-4'));
    await p.fill(T('order-name'), '홍길동');
    await p.fill(T('order-phone'), '01012345678');
    await p.fill(T('order-email'), 'hong@example.com');
    await p.fill(T('order-address'), '서울');
    await p.click(T('order-agree'));
    await p.click(T('order-refund-agree'));
    await p.click(T('submit-order'));
    await p.locator(T('payment-step')).waitFor();
    await p.click(T('confirm-payment'));
    await p.waitForSelector(T('receipt'));
  };
  const cost = async (p, id) => Number((await p.locator(T(id)).first().textContent()).match(/([\d,]+)원?$/)[1].replace(/,/g, ''));
  /** 화면에 반영될 때까지 잠깐(2초) 기다려 값을 봅니다. 끝내 다르면 실패입니다. */
  const becomes = async (input, value) => {
    for (let i = 0; i < 40 && (await input.inputValue()) !== value; i += 1) await new Promise((done) => setTimeout(done, 50));
    return (await input.inputValue()) === value;
  };
  const summary = (p) => p.locator('#quote').textContent();

  for (const [route, x] of [['#/a4', ''], ['#/ink', 'ink-']]) {
    const p = await open(route);
    const input = p.locator(T(`${x}pages-input`));
    const manual = p.locator(T(`${x}pages-manual`));
    const plus = p.getByRole('button', { name: '페이지 수 늘리기' });
    await p.click(T('step-next'));
    ok(`${route} 파일 없음 · 잠김`, (await input.isDisabled()) && (await plus.isDisabled()));
    ok(`${route} 파일 없음 · 안내`, (await p.innerText(T(`${x}pages-hint`))).includes('[직접 입력]'));
    await manual.check();
    await input.fill('24');
    ok(`${route} 체크하면 고침`, (await input.inputValue()) === '24' && (await plus.isEnabled()));
    await manual.uncheck();
    ok(`${route} 체크를 풀면 1쪽으로`, await becomes(input, '1'));
    await upload(p, PDF);
    ok(`${route} PDF · 6쪽에 잠김`, (await input.inputValue()) === '6' && (await input.isDisabled()) && (await plus.isDisabled()));
    await manual.check();
    await input.fill('9');
    await manual.uncheck();
    ok(`${route} 체크를 풀면 파일 쪽수로`, await becomes(input, '6'));
    await p.click(T('order-step-1'));
    await p.click(T('body-remove'));
    await upload(p, DOC);
    ok(`${route} 못 세는 파일 · 잠기고 안내`, (await input.isDisabled()) && (await p.innerText(T(`${x}pages-hint`))).includes('쪽수를 세지 못한'));
  }

  const ink = await open('#/ink');
  await upload(ink, MIXED);
  await ink.click(T('ink-color-mixed'));
  const color = ink.locator(T('ink-color-pages-input'));
  const mono = ink.locator(T('ink-mono-pages-input'));
  await ink.waitForFunction(() => document.querySelector('[data-testid=ink-mixed-total]').textContent.includes('6'));
  const auto = [await color.inputValue(), await mono.inputValue()].join();
  ok('혼합 · 판별 값에 잠김', auto === '3,3' && (await color.isDisabled()) && (await mono.isDisabled()), auto);
  await ink.locator(T('ink-pages-manual')).check();
  await color.fill('5');
  await ink.locator(T('ink-pages-manual')).uncheck();
  ok('혼합 · 체크를 풀면 판별 값으로', await becomes(color, '3'));
  const dots = await open('#/ink');
  const GRAY = '0.3 g 60 700 400 12 re f 60 660 400 1 re f';
  await upload(dots, { name: '점.pdf', mimeType: 'application/pdf', buffer: drawPdf([`${GRAY} 1 0 0 rg 300 400 4 4 re f`, `${GRAY} 0 0 1 rg 60 500 120 0.8 re f`, GRAY, '0.96 0.96 0.93 rg 0 0 595 842 re f 0 g 60 700 400 12 re f']) });
  await dots.click(T('ink-color-mixed'));
  await dots.waitForFunction(() => document.querySelector('[data-testid=ink-mixed-total]').textContent.includes('4'));
  const counted = [await dots.locator(T('ink-color-pages-input')).inputValue(), await dots.locator(T('ink-mono-pages-input')).inputValue()].join();
  ok('빨간 점·파란 밑줄은 컬러, 회색·살짝 누런 바탕은 흑백', counted === '2,2', counted);
  ok('색이 조금만 있어도 컬러라고 안내', (await dots.innerText(T('ink-color-rule'))).includes('조금만 있어도 컬러 쪽'));
  // 모두 흑백인 파일 → A4 흑백으로 파일째 넘어감
  const gray = await open('#/ink');
  await upload(gray, { name: '흑백.pdf', mimeType: 'application/pdf', buffer: drawPdf([GRAY, GRAY, GRAY]) });
  await gray.waitForSelector(T('ink-all-mono'));
  ok('[컬러]로 두면 알려만 주고 넘어감', (await gray.click(T('step-next')), gray.url().includes('step=3')));
  await gray.goBack();
  await gray.click(T('ink-color-mixed'));
  await gray.click(T('step-next'));
  ok('[혼합]인데 모두 흑백이면 못 넘어감', gray.url().includes('step=2'));
  const move = await gray.innerText(T('ink-all-mono-price'));
  ok('값이 어떻게 바뀌는지 보임', move.includes('한 쪽 40원 → 50원'), move);
  await gray.click(T('ink-all-mono-move'));
  await gray.waitForSelector(T('body-file-row'));
  ok('A4 흑백에 파일이 그대로', gray.url().includes('#/a4') && (await gray.innerText(T('body-file-row'))).includes('흑백.pdf'));
  await gray.check(T('copyright-agree'));
  await gray.click(T('step-next'));
  await gray.click(T('step-next'));
  ok('A4 흑백 3쪽 150원, 안내한 총액과 같음', (await cost(gray, 'print-cost')) === 150 && move.includes((await gray.innerText(T('total-amount'))).trim()), move);

  const empty = await open('#/ink');
  await empty.click(T('step-next'));
  await empty.click(T('ink-color-mixed'));
  ok('혼합 · 파일 없음 잠김', await empty.locator(T('ink-color-pages-input')).isDisabled());

  // 두꺼운 책 나누기 — 단면 200쪽
  for (const [route, x] of [['#/a4', ''], ['#/ink', 'ink-']]) {
    const p = await open(route);
    await p.click(T('step-next'));
    await p.locator(T(`${x}pages-manual`)).check();
    const pages = p.locator(T(`${x}pages-input`));
    const note = () => p.innerText(T('binding-split-note'));
    await pages.fill('162');
    await p.click(T(`${x}binding-coil`));
    ok(`${route} 162장 · 나눔 안내 없음`, (await p.locator(T('binding-split')).count()) === 0);
    await pages.fill('200');
    ok(`${route} 200장 · 2권 안내, 체크 안 됨`, (await note()).includes('100장씩 2권') && !(await p.isChecked(T('binding-single'))), await note());
    ok(`${route} 고르게 나눈 쪽 미리 채움`, (await p.inputValue(T('volume-end-1'))) === '100' && (await p.innerText(T('volume-2'))).includes('101쪽'));
    await p.fill(T('volume-end-1'), '80');
    ok(`${route} 앞 권을 바꾸면 다음 권이 맞춰짐`, (await p.innerText(T('volume-2'))).includes('81쪽'));
    await p.fill(T('volume-end-1'), '20');
    ok(`${route} 180장 권은 두껍다고 알림`, (await p.innerText(T('volume-tip'))).includes('2권이 180장'));
    await p.fill(T('volume-end-1'), '200');
    ok(`${route} 뒤에 묶을 쪽이 없으면 알림`, (await p.innerText(T('volume-error'))).includes('199쪽보다 앞'));
    await p.click(T('step-next'));
    ok(`${route} 틀린 채로는 다음 단계로 못 감`, await p.locator(T('volume-error')).isVisible());
    await p.fill(T('volume-end-1'), '');
    ok(`${route} 빈칸이면 알림`, (await p.innerText(T('volume-error'))).includes('1쪽부터'));
    await p.click(T('volume-even'));
    ok(`${route} [고르게 나누기]`, (await p.inputValue(T('volume-end-1'))) === '100');
    await p.check(T('binding-single'));
    ok(`${route} 한 권으로 · 나눌 쪽 숨김`, (await note()).includes('한 권으로 만들어 드려요') && (await p.locator(T('volume-1')).count()) === 0);
    await pages.fill('253');
    ok(`${route} 253장 · 한 권 못 만드는 이유`, (await note()).includes('252장까지만') && (await p.locator(T('binding-single')).count()) === 0);
    await pages.fill('325');
    ok(`${route} 325장 · 3권`, (await note()).includes('약 109장씩 3권') && (await p.locator(T('volume-end-2')).count()) === 1, await note());
  }
  const thick = await open('#/a4');
  await thick.click(T('order-step-1'));
  await thick.setInputFiles(T('body-file-input'), [PDF, MIXED]);
  await thick.waitForFunction(() => document.querySelectorAll('[data-testid=body-file-row]').length === 2);
  await thick.check(T('copyright-agree'));
  await thick.click(T('step-next'));
  await thick.click(T('sides-double'));
  await thick.locator(T('pages-manual')).check();
  await thick.locator(T('pages-input')).fill('400');
  await thick.click(T('binding-wire'));
  await thick.fill(T('volume-end-1'), '151');
  ok('양면 홀수 쪽 · 뒷면이 빈다고 알림', (await thick.innerText(T('volume-tip'))).includes('152쪽에서 끝내면'));
  await thick.fill(T('volume-note'), '3장까지 1권');
  await order(thick);
  const receipt = await thick.innerText(T('receipt'));
  ok('접수증 · 나눌 쪽과 메모', receipt.includes('2권 분권(1권 1~151쪽 / 2권 152~400쪽)') && receipt.includes('나눌 곳 메모: 3장까지 1권'), receipt);
  await thick.goto(`${U}#/admin`);
  const work = await thick.locator(T('admin-order')).first().innerText();
  ok('관리 화면 · 나눌 쪽과 메모', work.includes('1권 1~151쪽 / 2권 152~400쪽') && work.includes('나눌 곳 메모: 3장까지 1권'), work);

  // 금액: 6쪽 1부
  const a4 = await open('#/a4');
  await a4.check(T('cover-toggle'));
  ok('표지 인쇄 버튼', (await a4.innerText(T('cover-color-color'))) === '컬러 300원' && (await a4.innerText(T('cover-color-mono'))) === '흑백 50원');
  await upload(a4, PDF);
  await a4.click(T('order-step-1'));
  await a4.click(T('cover-paper-art200'));
  ok('아트지 표지 컬러 500 · 흑백 300원', (await a4.innerText(T('cover-color-color'))) === '컬러 500원' && (await a4.innerText(T('cover-color-mono'))) === '흑백 300원');
  await a4.click(T('order-step-3'));
  ok('아트지 컬러 표지 500원', (await cost(a4, 'cover-cost')) === 500 && (await a4.innerText(T('cover-cost'))).includes('컬러 표지 · 단면 · 아트지 200g/㎡'));
  await a4.click(T('order-step-1'));
  await a4.click(T('cover-paper-plain80'));
  await a4.click(T('order-step-2'));
  for (const [sides, paper, want, cover] of [['single', 'white80', 300, 300], ['single', 'ivory80', 360, 300], ['double', 'ivory80', 270, 300], ['double', 'white80', 240, 300]]) {
    await a4.click(T(`sides-${sides}`));
    await a4.click(T(`paper-${paper}`));
    ok(`A4 ${sides} ${paper} ${want}원 · 표지 ${cover}원`, (await cost(a4, 'print-cost')) === want && (await cost(a4, 'cover-cost')) === cover, await cost(a4, 'print-cost'));
  }
  await a4.click(T('order-step-1'));
  await a4.click(T('cover-color-mono'));
  await a4.click(T('cover-sides-double'));
  await a4.click(T('order-step-2'));
  await a4.click(T('paper-ivory80'));
  ok('본문이 미색이어도 흑백 양면 표지는 40원', (await cost(a4, 'cover-cost')) === 40);
  const speed = await a4.innerText(T('print-speed-options'));
  ok('출고 칸 · 이름과 조건', speed.includes('알뜰 출고') && speed.includes('영업일 4일 · 10% 할인') && !speed.includes('할인 없음') && !speed.includes('여유'), speed);
  await a4.click(T('speed-eco'));
  // (미색 양면 45 × 6쪽 + 흑백 표지 40) × 10%
  ok('알뜰 출고 10% = 31원', (await cost(a4, 'discount-row')) === 31, await a4.locator(T('discount-row')).textContent());
  const panel = await a4.locator('#quote').innerText();
  ok('옵션 순서', ['인쇄 방식', '페이지 수', '용지 종류', '부수', '제본 방식', '출고\n'].map((t) => panel.indexOf(t)).every((n, i, all) => n >= 0 && (i === 0 || n > all[i - 1])), panel);
  await a4.click(T('order-step-3'));
  ok('견적에 용지 표시', (await summary(a4)).includes('미색 80g/㎡'));
  // (미색 양면 270 + 표지 40 − 31) × 1부
  ok('한 부 금액 × 부수', (await a4.innerText(T('per-copy'))).replace(/\s+/g, ' ') === '한 부 279원 × 1부 279원', await a4.innerText(T('per-copy')));
  await order(a4);
  ok('접수증에 용지·알뜰 출고', /미색 80g\/㎡/.test(await a4.innerText(T('receipt'))) && (await a4.innerText(T('receipt'))).includes('알뜰 출고'));
  await a4.click(T('mtab-history'));
  await a4.waitForTimeout(500);
  ok('내 주문에 용지', (await a4.innerText('body')).includes('미색 80g/㎡'));
  await a4.goto(`${U}#/admin`);
  await a4.locator(T('admin-order-options')).first().waitFor();
  ok('관리 화면에 용지', (await a4.locator(T('admin-order-options')).first().innerText()).includes('미색 80g/㎡'));

  ok('안료 잉크는 컬러·혼합만', (await ink.locator(T('ink-color-mono')).count()) === 0);
  await ink.click(T('ink-sides-double'));
  ok('안료 잉크는 용지를 고르지 않음', (await ink.locator(`${T('paper-field')}, ${T('cover-paper-field')}`).count()) === 0 && (await ink.innerText(T('ink-paper'))) === '용지 일반 A4 용지');
  ok('혼합 양면 컬러 3·흑백 3쪽 = 270 + 105원', (await cost(ink, 'ink-color-cost')) === 270 && (await cost(ink, 'ink-mono-cost')) === 105);
  await ink.click(T('ink-color-color'));
  ok('안료 잉크 컬러 양면 6쪽 540원', (await cost(ink, 'print-cost')) === 540);
  const noted = async (p) => (await p.locator(T('color-note')).count()) === 1;
  ok('컬러면 색 차이 안내', await noted(ink));
  const plain = await open('#/a4');
  ok('A4 흑백은 색 차이 안내 없음', !(await noted(plain)));
  await plain.check(T('cover-toggle'));
  ok('컬러 표지면 색 차이 안내', await noted(plain));
  const runs = async (p) => (await noted(p)) && (await p.innerText(T('color-note'))).includes('인쇄할 때마다 색이 5~10%');
  ok('A4·안료 잉크는 인쇄할 때마다 다르다는 말 없음', !(await runs(plain)) && !(await runs(ink)));
  for (const route of ['card', 'envelope', 'flyer']) ok(`${route} 인쇄할 때마다 5~10% 안내`, await runs(await open(`#/${route}`)));
  const total = await cost(plain, 'total-amount');
  const [supply, vat] = (await plain.innerText(T('total-vat'))).match(/[\d,]+(?=원)/g).map((text) => Number(text.replace(/,/g, '')));
  ok('공급가액 + 부가세 = 총액', supply + vat === total && supply === Math.round(total / 1.1), `${supply} + ${vat} = ${total}`);
  ok('제본마다 그림', (await plain.locator(`${T('binding-coil')} svg, ${T('binding-wire')} svg`).count()) === 2 && (await plain.locator(T('binding-drawing-note')).count()) === 1);
  const price = await open('#/price');
  await price.waitForSelector(T('price-binding'));
  for (const item of ['print', 'ink', 'card']) {
    await price.click(T(`price-tab-${item}`));
    const text = await price.innerText('body');
    ok(`가격표 ${item} · 원가·부가세 문구 없음`, !/원가|시세|임시|단가를 정한|부가세|어림/.test(text));
  }
  const first = await browser.newContext({ viewport: { width: 360, height: 640 } }).then((context) => context.newPage());
  await first.goto(`${U}#/price`);
  const popup = first.locator(T('notice-popup'));
  await popup.waitFor();
  ok('안내 팝업이 작은 폰에서 스크롤 없이 다 보임', await popup.evaluate((el) => el.scrollHeight <= el.clientHeight && el.getBoundingClientRect().top >= 0));
  await first.click(T('notice-order-cta'));
  ok('[주문하러 가기]는 주문 화면으로', (await popup.count()) === 0 && first.url().includes('#/a4'), first.url());
  await browser.close();
})();
