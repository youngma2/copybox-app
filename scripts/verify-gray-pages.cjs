// 컬러 쪽 보기 · [흑백으로 뽑기] · 관리 화면 인쇄용 파일 (데모 흐름) — 사용: npm run build && npx vite preview --port 4175 후 node scripts/verify-gray-pages.cjs [BASE]
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { PDFDocument, PDFName } = require('../node_modules/pdf-lib');
const T = (id) => `[data-testid=${id}]`;
let failed = 0;
const ok = (name, pass, extra = '') => { console.log(pass ? 'PASS' : 'FAIL', name, pass ? '' : extra); if (!pass) failed += 1; };

(async () => {
  const BASE = process.argv[2] || 'http://127.0.0.1:4175/';
  const SHOTS = process.env.SHOTS;
  const browser = await chromium.launch({ env: { ...process.env, LC_ALL: 'C.UTF-8' } }); // 한글 파일 이름을 그대로 보려고
  const maker = await browser.newPage();
  // 1 흑백 · 2 빨간 제목 · 3 흑백 · 4 연한 노란 글자 · 5 파란 점 · 6 흑백
  const body = (i) => Array.from({ length: 14 }, (_, k) => `<p>${i}-${k} 안료 잉크로 뽑는 시험 문장입니다. 12,345원</p>`).join('');
  const extra = { 2: '<h1 style="color:#d22">빨간 제목</h1>', 4: '<h2 style="color:#ffee00">노란 글자 한 줄</h2>', 5: '<i style="display:block;width:3mm;height:3mm;border-radius:9mm;background:#06f"></i>' };
  await maker.setContent(`<style>@page{size:A4;margin:0}body{margin:0;font:12pt sans-serif}section{height:296mm;padding:20mm;box-sizing:border-box;page-break-after:always}</style>${[1, 2, 3, 4, 5, 6].map((i) => `<section>${extra[i] || ''}${body(i)}</section>`).join('')}`);
  const pdf = await maker.pdf({ preferCSSPageSize: true, printBackground: true });
  const file = (name, buffer = pdf) => ({ name, mimeType: 'application/pdf', buffer });

  const start = async (width, height, touch, files) => {
    const context = await browser.newContext({ viewport: { width, height }, isMobile: touch, hasTouch: touch, acceptDownloads: true, deviceScaleFactor: SHOTS ? 2 : 1 });
    await context.addInitScript(() => localStorage.setItem('copybox.notice.dismissUntil', String(Date.now() + 9e9)));
    await context.route('https://js.tosspayments.com/**', (route) => route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    page.on('pageerror', (error) => ok(`화면 오류 ${error}`, false));
    await page.goto(`${BASE}#/ink`);
    await page.locator('input[type=file]').first().setInputFiles(files);
    await page.check(T('copyright-agree'));
    if (await page.isVisible(T('step-next'))) await page.click(T('step-next'));
    await page.click(T('ink-color-mixed'));
    return page;
  };
  const cost = async (page, id) => Number((await page.locator(T(id)).first().textContent()).match(/([\d,]+)원?$/)[1].replace(/,/g, ''));

  // ── 손님 (휴대폰)
  const phone = await start(390, 844, true, file('시험.pdf'));
  await phone.waitForSelector(T('ink-color-pages'));
  const summary = () => phone.innerText(T('ink-page-summary'));
  ok('컬러 쪽 번호가 보임', (await summary()) === '컬러 3쪽 (2, 4~5쪽) · 흑백 3쪽', await summary());
  await phone.click(T('ink-page-2'));
  await phone.waitForSelector(T('ink-page-picture'));
  ok('색이 있는 곳에 표시', (await phone.locator(T('ink-page-mark')).count()) === 1);
  if (SHOTS) { await phone.locator(T('ink-color-pages')).evaluate((element) => element.scrollIntoView()); await phone.locator(T('ink-color-pages')).screenshot({ path: `${SHOTS}/a.png` }); }
  await phone.click(T('ink-page-toggle'));
  await phone.waitForSelector(T('ink-gray-confirm-box'));
  ok('한 쪽을 흑백으로', (await summary()) === '컬러 2쪽 (4~5쪽) · 흑백 4쪽', await summary());
  ok('그림도 흑백으로 바뀌고 표시는 사라짐', (await phone.getAttribute(T('ink-page-picture'), 'alt')).includes('흑백으로') && (await phone.locator(T('ink-page-mark')).count()) === 0);
  ok('자동 판별 칸도 같은 쪽수', (await phone.inputValue(T('ink-color-pages-input'))) === '2' && (await phone.inputValue(T('ink-mono-pages-input'))) === '4');
  await phone.click(T('step-next'));
  await phone.waitForTimeout(500);
  ok('확인 체크 없이는 다음으로 못 감', await phone.isVisible(T('ink-gray-agree')));
  await phone.click(T('ink-page-4'));
  await phone.click(T('ink-page-toggle'));
  await phone.waitForSelector(T('ink-gray-faint'));
  ok('연한 노란 글자는 안 보일 수 있다고 안내', (await phone.locator(T('ink-gray-faint')).last().innerText()).startsWith('4쪽'));
  if (SHOTS) { await phone.waitForTimeout(1500); await phone.locator(T('ink-color-pages')).screenshot({ path: `${SHOTS}/b.png` }); }
  await phone.click(T('ink-gray-all'));
  await phone.waitForSelector(T('ink-all-mono'));
  ok('모두 흑백이면 A4 흑백으로 안내', (await phone.innerText(T('ink-all-mono'))).includes('모든 쪽을 흑백으로'));
  await phone.click(T('ink-gray-none'));
  ok('되돌리면 처음 쪽수', (await summary()) === '컬러 3쪽 (2, 4~5쪽) · 흑백 3쪽');
  await phone.click(T('ink-page-toggle'));
  await phone.waitForSelector(T('ink-gray-agree'));
  await phone.check(T('ink-gray-agree'));
  await phone.click(T('ink-page-2'));
  await phone.click(T('ink-page-toggle'));
  await phone.waitForFunction(() => document.querySelector('[data-testid=ink-page-summary]').textContent.startsWith('컬러 1쪽'));
  ok('쪽을 바꾸면 확인을 다시 받음', !(await phone.isChecked(T('ink-gray-agree'))));
  await phone.check(T('ink-gray-agree'));
  await phone.click(T('step-next'));
  await phone.waitForTimeout(400);
  ok('확인하면 다음으로', !(await phone.isVisible(T('ink-gray-agree'))));
  ok('쪽당 60원씩 두 쪽 줄어듦', (await cost(phone, 'ink-color-cost')) === 100 && (await cost(phone, 'ink-mono-cost')) === 200);
  await phone.click(T('step-next'));
  await phone.fill(T('order-name'), '홍길동');
  await phone.fill(T('order-phone'), '01012345678');
  await phone.fill(T('order-email'), 'hong@example.com');
  await phone.fill(T('order-address'), '서울');
  await phone.click(T('order-agree'));
  await phone.click(T('order-refund-agree'));
  await phone.click(T('submit-order'));
  await phone.waitForSelector(T('payment-step'));
  ok('결제 전에 바꾼 쪽과 못 되돌린다는 안내', /2, 4쪽/.test(await phone.innerText('main')) && (await phone.innerText('main')).includes('컬러로 바꿔 드릴 수 없어요'));

  // ── 바꿀 수 없는 파일은 고를 때 바로 알려 줌
  const fontless = await PDFDocument.create();
  const { StandardFonts, rgb } = require('../node_modules/pdf-lib');
  const font = await fontless.embedFont(StandardFonts.Helvetica);
  for (const color of [rgb(1, 0, 0), rgb(0, 0, 0)]) fontless.addPage([595, 842]).drawText('Hello 123', { x: 60, y: 700, size: 30, font, color });
  const no = await start(390, 844, true, file('글꼴없음.pdf', Buffer.from(await fontless.save())));
  await no.waitForSelector(T('ink-gray-all'));
  await no.click(T('ink-page-1'));
  await no.click(T('ink-page-toggle'));
  ok('글꼴이 안 들어 있으면 까닭을 말하고 안 바꿈', (await no.innerText(T('ink-gray-problem'))).includes('Helvetica') && (await no.innerText(T('ink-page-summary'))).startsWith('컬러 1쪽'));

  // ── PC에서 두 파일로 주문하고 관리 화면에서 받기
  const pc = await start(1280, 900, false, [file('앞.pdf'), file('뒤.pdf')]);
  await pc.waitForFunction(() => document.querySelector('[data-testid=ink-page-summary]')?.textContent.includes('8, 10~11'));
  ok('파일 두 개는 이어진 쪽 번호', (await pc.innerText(T('ink-page-summary'))) === '컬러 6쪽 (2, 4~5, 8, 10~11쪽) · 흑백 6쪽');
  for (const page of [2, 8, 11]) {
    await pc.click(T(`ink-page-${page}`));
    await pc.click(T('ink-page-toggle'));
    await pc.waitForFunction((n) => document.querySelector(`[data-testid=ink-page-${n}]`).textContent.includes('흑백으로'), page);
  }
  await pc.click(T('summary-pickup-store'));
  await pc.fill(T('order-name'), '홍길동');
  await pc.fill(T('order-phone'), '01012345678');
  await pc.fill(T('order-email'), 'hong@example.com');
  await pc.click(T('order-agree'));
  await pc.click(T('order-refund-agree'));
  await pc.click(T('submit-order'));
  await pc.waitForTimeout(500);
  ok('확인 체크 없이는 주문이 안 됨', !(await pc.isVisible(T('payment-step'))));
  await pc.check(T('ink-gray-agree'));
  await pc.click(T('submit-order'));
  await pc.waitForSelector(T('payment-step'));
  await pc.click(T('confirm-payment'));
  await pc.waitForSelector(T('receipt'));
  ok('접수증에 쪽 번호', (await pc.innerText(T('receipt'))).includes('컬러 3쪽(4~5, 10) · 흑백 9쪽') && (await pc.innerText(T('receipt'))).includes('흑백으로 바꾼 쪽 2, 8, 11'), (await pc.innerText(T('receipt'))).slice(0, 400));
  const number = (await pc.innerText(T('receipt-order-no'))).trim();
  await pc.click(T('tab-admin'));
  const card = pc.locator(`${T('admin-order')}[data-order-number="${number}"]`);
  ok('관리: 몇 쪽을 어떻게 뽑는지 크게', (await card.locator(T('print-file-summary')).innerText()) === '컬러 3쪽(4~5, 10) · 흑백 9쪽 · 단면 · 1부', await card.locator(T('print-file-summary')).innerText());
  await card.locator(T('print-file-ok')).waitFor({ timeout: 120000 });
  ok('관리: 접수 전에는 파일을 주지 않음', (await card.locator(T('print-file-locked')).isVisible()) && !(await card.locator(T('print-file-save')).count()) && !(await card.locator(T('print-file-original')).count()));
  await card.locator(T(`admin-accept-${number}`)).click();
  await card.locator(T(`admin-accept-yes-${number}`)).click();
  await card.locator(T('print-file-save')).waitFor();
  ok('관리: 누르지 않아도 미리 만들어 둠', (await card.locator(T('print-file-save')).innerText()) === '인쇄용 파일 받기');
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'gray-'));
  const [download] = await Promise.all([pc.waitForEvent('download'), card.locator(T('print-file-save')).click()]);
  const saved = path.join(folder, 'print.pdf');
  await download.saveAs(saved);
  const made = await PDFDocument.load(fs.readFileSync(saved));
  const gray = made.getPages().flatMap((page, index) => (page.node.Resources()?.lookup(PDFName.of('XObject'))?.has?.(PDFName.of('Gray')) ? [index + 1] : []));
  ok('받은 파일: 12쪽 한 개, 고른 쪽만 흑백', download.suggestedFilename() === `${number}_인쇄용.pdf` && made.getPageCount() === 12 && gray.join() === '2,8,11', `${download.suggestedFilename()} ${made.getPageCount()} ${gray}`);
  try {
    // 화면과 다른 세 번째 프로그램(poppler)으로 한 번 더 봅니다.
    execFileSync('pdftoppm', ['-r', '60', saved, path.join(folder, 'p')]);
    const colorful = fs.readdirSync(folder).filter((name) => name.endsWith('.ppm')).sort().flatMap((name, index) => {
      const data = fs.readFileSync(path.join(folder, name));
      const from = data.length - (data.length - data.indexOf('255\n') - 4);
      for (let at = from; at < data.length; at += 3) if (Math.abs(data[at] - data[at + 1]) > 20 || Math.abs(data[at] - data[at + 2]) > 20) return [index + 1];
      return [];
    });
    ok('다른 프로그램(poppler)으로 봐도 색은 컬러 쪽에만', colorful.join() === '4,5,10', colorful.join());
  } catch (error) {
    console.log('건너뜀: poppler 없음', error.code || '');
  }
  const originals = [];
  pc.on('download', (item) => originals.push(item));
  await card.locator(T('print-file-original')).click();
  await pc.waitForTimeout(1500);
  ok('원본 받기: 올린 파일 그대로 두 개', originals.length === 2 && fs.readFileSync(await originals[0].path()).equals(pdf), String(originals.length));
  await card.locator(T('print-file-compare')).click();
  await card.locator(`${T('print-file-pair')} img`).nth(1).waitFor();
  ok('원본과 나란히 보기', (await card.locator(T('print-file-pair')).innerText()).includes('2쪽 (1/3)'));
  if (SHOTS) await card.locator(T('print-file')).screenshot({ path: `${SHOTS}/c.png` });

  // ── 쪽 번호를 줄여 적은 가짜 주문: 주문을 저장하는 순간 값을 바꿔 넣고 관리 화면이 잡는지 봅니다.
  const order = async (name, files, forge, manual) => {
    const page = await start(1280, 900, false, files);
    await page.waitForFunction((n) => document.querySelector('[data-testid=ink-page-summary]')?.textContent.startsWith(`컬러 ${n}쪽`), files.length * 3);
    if (manual) await manual(page);
    await page.click(T('summary-pickup-store'));
    await page.fill(T('order-name'), '홍길동');
    await page.fill(T('order-phone'), '01012345678');
    await page.fill(T('order-email'), 'hong@example.com');
    await page.click(T('order-agree'));
    await page.click(T('order-refund-agree'));
    if (await page.isVisible(T('ink-gray-agree'))) await page.check(T('ink-gray-agree'));
    if (forge) {
      await page.evaluate((patch) => {
        const push = Array.prototype.unshift;
        const add = Array.prototype.push;
        const change = (rows) => rows.forEach((row) => row && row.orderNumber && row.product === 'ink' && 'colorPageList' in row && Object.assign(row, patch));
        Array.prototype.unshift = function (...rows) { change(rows); return push.apply(this, rows); };
        Array.prototype.push = function (...rows) { change(rows); return add.apply(this, rows); };
      }, forge);
    }
    await page.click(T('submit-order'));
    await page.waitForSelector(T('payment-step'));
    await page.click(T('confirm-payment'));
    await page.waitForSelector(T('receipt'));
    const no = (await page.innerText(T('receipt-order-no'))).trim();
    await page.click(T('tab-admin'));
    const box = page.locator(`${T('admin-order')}[data-order-number="${no}"] ${T('print-file')}`);
    await box.locator(`${T('print-file-gap')}, ${T('print-file-ok')}, ${T('print-file-stop')}`).first().waitFor({ timeout: 60000 });
    await page.click(T(`admin-accept-${no}`));
    await page.click(T(`admin-accept-yes-${no}`));
    await box.locator(T('print-file-original')).waitFor();
    return { name, page, box, text: await box.innerText(), gap: (await box.locator(T('print-file-gap')).count()) > 0, save: (await box.locator(T('print-file-save')).count()) > 0 };
  };
  const one = [file('하나.pdf')];
  const two = [file('앞.pdf'), file('뒤.pdf')];
  const pick = async (page) => {
    await page.click(T('ink-page-2'));
    await page.click(T('ink-page-toggle'));
    await page.waitForSelector(T('ink-gray-agree'));
  };
  const cases = [
    () => order('정상', one),
    () => order('컬러만 줄임', one, { colorPageList: [2], colorPages: 1, monoPages: 5 }),
    () => order('흑백 목록도 있음', one, { colorPageList: [5], colorPages: 1, monoPages: 5, grayPageList: [2] }, pick),
    () => order('파일 두 개', two, { colorPageList: [2, 4, 5, 8], colorPages: 4, monoPages: 8 }),
    () => order('번호를 뺌', one, { colorPageList: null, grayPageList: null, colorPages: 1, monoPages: 5 }),
    () => order('전체 쪽수를 줄임', one, { colorPageList: [2], colorPages: 1, monoPages: 2, pages: 3 }),
  ];
  const [normal, less, mixed, pair, bare, short] = await Promise.all(cases.map((run) => run()));
  ok('정상 주문은 원본을 다시 세어 맞다고 알림', !normal.gap && normal.text.includes('주문서와 맞아요') && normal.text.includes('그대로 인쇄하세요'), normal.text);
  ok('가짜: 파일 하나에 컬러를 줄여 적음', less.gap && !less.save && less.text.includes('주문서보다 컬러 쪽이 많아요 (4~5쪽)'), less.text);
  ok('가짜: 흑백 목록이 있어도 빠진 쪽을 잡고 파일을 안 줌', mixed.gap && !mixed.save && mixed.text.includes('많아요 (4쪽)'), mixed.text);
  ok('가짜: 두 번째 파일의 쪽도 이어진 번호로 잡음', pair.gap && !pair.save && pair.text.includes('많아요 (10~11쪽)'), pair.text);
  ok('가짜: 쪽 번호를 빼고 쪽수만 적음', bare.gap && bare.text.includes('색 있는 쪽: 2, 4~5쪽'), bare.text);
  ok('가짜: 전체 쪽수를 줄여 적음', short.gap && short.text.includes('원본 6쪽, 주문서 3쪽'), short.text);
  await less.box.locator(T('print-file-compare')).click();
  await less.box.locator(`${T('print-file-pair')} img`).waitFor();
  ok('빠진 컬러 쪽의 원본을 보여 줌', (await less.box.locator(T('print-file-pair')).innerText()).includes('4쪽 (1/2)'));
  if (SHOTS) await less.box.screenshot({ path: `${SHOTS}/d.png` });
  fs.rmSync(folder, { recursive: true, force: true });
  await browser.close();
  console.log(failed ? `실패 ${failed}` : '모두 통과');
  process.exitCode = failed ? 1 : 0;
})().catch((error) => { console.log('FAIL', error.message); process.exit(1); });
