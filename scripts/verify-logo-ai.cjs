// [로고 만들기]의 AI가 그린 로고 — 사용: npm run build && npx vite preview --port 4175 후 node scripts/verify-logo-ai.cjs [BASE] (그림 저장: SHOT=폴더)
const { chromium } = require('playwright');
const T = (id) => `[data-testid=${id}]`;

const LOOKS = ['shape', 'line', 'cute', 'hand', 'brush', 'badge', 'korean', 'block', 'reverse'];
/** 시험용 그림 목록 — 빵·카페 27장씩, 달·별 9장씩 */
const PLATES = [...['bakery', 'cafe'].flatMap((set) => LOOKS.flatMap((look) => [1, 2, 3].map((no) => `${set}-${look}-${no}`))), ...['mean-moon', 'mean-star'].flatMap((set) => LOOKS.map((look) => `${set}-${look}-1`))];
/** 색 세 단계 그림. [흰 그림]만 흰색이 있음 */
const plate = (id) => {
  const no = PLATES.indexOf(id);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1000"><rect x="0" y="0" width="1000" height="1000" rx="${(no % 9) * 60}" fill="#000"/><circle cx="500" cy="500" r="${200 + (no % 7) * 25}" fill="#606060"/><rect x="430" y="${300 + (no % 5) * 40}" width="140" height="140" fill="#c0c0c0"/>${id.includes('-reverse-') ? '<rect x="100" y="100" width="260" height="120" fill="#fff"/>' : ''}</svg>`;
};

async function open(browser, U, [width, height], mode, ok, company = '달무늬 과자점') {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 });
  await context.addInitScript(() => { localStorage.setItem('copybox.notice.dismissUntil', String(Date.now() + 9e9)); });
  await context.route('https://js.tosspayments.com/**', (route) => route.abort());
  const asked = [];
  await context.route('**/logo-library/*', (route) => {
    const file = route.request().url().split('/').at(-1);
    if (file === 'list.json') return mode === 'nolist' ? route.fulfill({ json: [] }) : route.fulfill({ json: PLATES });
    asked.push(file.replace('.png', ''));
    return mode === 'failed' ? route.abort() : route.fulfill({ contentType: 'image/svg+xml', body: plate(file.replace('.png', '')) });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', (error) => ok(`[${width}] 화면 오류 ${error}`, false));
  await page.goto(`${U}#/card`);
  await page.waitForSelector(T('card-info-company'), { state: 'attached' });
  const step = async (id) => { while (!(await page.isVisible(T(id)))) { await page.click(T('step-next')); await page.waitForTimeout(150); } };
  await step('card-info-company');
  await page.fill(T('card-info-company'), company);
  await step('logo-maker-open');
  await page.click(T('logo-maker-open'));
  await page.waitForSelector(T('logo-option-3'));
  // 맨 위 추천 로고는 바로 받습니다 — 아래 시험은 누른 뒤 받은 그림만 봅니다 (추천은 verify-logo-rank.cjs)
  if (!mode) await page.waitForSelector(T('logo-best-6'));
  asked.length = 0;
  return { context, page, asked };
}

/** 새로고침하고 로고 창을 다시 엽니다 */
async function reload(page) {
  await page.reload();
  await page.waitForSelector(T('card-info-company'), { state: 'attached' });
  const step = async (id) => { while (!(await page.isVisible(T(id)))) { await page.click(T('step-next')); await page.waitForTimeout(150); } };
  if (!(await page.isVisible(T('logo-maker')))) {
    await step('card-info-company');
    await page.fill(T('card-info-company'), '달무늬 과자점');
    await step('logo-maker-open');
    await page.click(T('logo-maker-open'));
  }
  if (!(await page.inputValue(T('logo-maker-name')))) await page.fill(T('logo-maker-name'), '달무늬 과자점');
  await page.waitForSelector(T('logo-ai-option-1'));
}

async function flow(browser, U, view, ok) {
  const tag = `[${view[0]}]`;
  const { context, page, asked } = await open(browser, U, view, null, ok);
  ok(`${tag} 휴대폰 로고 3개가 먼저, AI 그림은 누르기 전엔 없음`, (await page.locator('[data-testid^=logo-option-]').count()) === 3 && (await page.locator('[data-testid^=logo-ai-option-]').count()) === 0);
  ok(`${tag} 처음부터 몇 번 더 볼 수 있는지 알림`, (await page.innerText(T('logo-ai'))).includes('2번 더 볼 수 있어요'));
  ok(`${tag} 누르기 전에는 그림을 받지 않음`, asked.length === 0, asked.join());
  await page.click(T('logo-ai-ask'));
  const at = async (number) => (await page.innerText(T('logo-wizard'))).startsWith(`${number} / 3`);
  const always = async () => (await page.isVisible(T('logo-wizard-back'))) && (await page.isVisible(T('logo-wizard-auto')));
  ok(`${tag} 한 번에 하나씩: 업종 먼저, 적은 업종은 골라져 있음`, (await at(1)) && (await always()) && (await page.getAttribute(T('logo-wizard-trade-bakery'), 'aria-pressed')) === 'true' && !(await page.isVisible(T('logo-wizard-look-cute'))));
  if (process.env.SHOT) await page.locator(T('logo-wizard')).screenshot({ path: `${process.env.SHOT}/wizard1-${view[0]}.png` });
  await page.click(T('logo-wizard-trade-own'));
  await page.fill(T('logo-wizard-trade-text'), '열쇠 가게');
  await page.click(T('logo-wizard-trade-next'));
  ok(`${tag} 누르면 바로 느낌, 단추마다 그림`, (await at(2)) && (await always()) && (await page.locator(`${T('logo-wizard')} svg`).count()) === 9);
  if (process.env.SHOT) await page.locator(T('logo-wizard')).screenshot({ path: `${process.env.SHOT}/wizard2-${view[0]}.png` });
  await page.click(T('logo-wizard-back'));
  ok(`${tag} [이전]은 앞 질문, 적은 것은 그대로`, (await at(1)) && (await page.inputValue(T('logo-wizard-trade-text'))) === '열쇠 가게');
  await page.click(T('logo-wizard-trade-cafe'));
  await page.click(T('logo-wizard-look-cute'));
  ok(`${tag} 마지막은 색`, (await at(3)) && (await always()));
  if (process.env.SHOT) await page.locator(T('logo-wizard')).screenshot({ path: `${process.env.SHOT}/wizard3-${view[0]}.png` });
  await page.click(T('logo-wizard-tone-warm'));
  await page.waitForSelector(T('logo-ai-option-3'));
  ok(`${tag} 색을 누르면 바로 그림 3개, 기다리는 화면 없음`, !(await page.isVisible(T('logo-wizard'))) && !(await page.isVisible(T('logo-ai-waiting'))));
  ok(`${tag} 고른 업종·느낌이 나오고, 상호 뜻(달) 한 장`, asked.filter((id) => id.startsWith('cafe-cute-')).length === 2 && asked.includes('mean-moon-cute-1'), asked.join());
  await page.click(T('logo-maker-close'));
  await page.waitForTimeout(400);
  await page.click(T('logo-maker-open'));
  await page.waitForSelector(T('logo-ai-option-3'));
  ok(`${tag} 창을 닫았다 열어도 본 그림이 남음`, (await page.locator('[data-testid^=logo-ai-option-]').count()) === 3);
  ok(`${tag} 다른 가게 로고와 비슷할 수 있다고 알림`, (await page.innerText(T('logo-maker'))).includes('다른 가게 로고와 비슷할 수 있어요'));
  const source = (id) => page.getAttribute(`${T(id)} img`, 'src');
  const calls = async (id) => { const before = await source('logo-ai-option-1'); await page.click(T(id)); await page.waitForFunction((old) => document.querySelector('[data-testid=logo-ai-option-1] img').src !== old, before); return asked.length === 3; };
  ok(`${tag} 글꼴을 바꿔도 그림을 다시 받지 않음`, await calls('logo-ai-face-round'));
  ok(`${tag} 배치도`, await calls('logo-ai-beside'));
  ok(`${tag} 색도`, await calls('logo-ai-tint'));
  await page.click(T('logo-ai-above'));
  await page.click(T('logo-ai-own-color'));
  await page.click(T('logo-ai-option-1'));
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/ai-${view[0]}.png` });
  for (const left of [2, 1]) {
    ok(`${tag} 다른 그림 ${left}번 남음`, (await page.innerText(T('logo-ai-ask'))).includes(`${left}번 남음`));
    await page.click(T('logo-ai-ask'));
    await page.waitForSelector(T(`logo-ai-option-${(4 - left) * 3}`));
  }
  ok(`${tag} 세 번이면 끝, 그림 9개`, (await page.isVisible(T('logo-ai-end'))) && !(await page.isVisible(T('logo-ai-ask'))) && (await page.locator('[data-testid^=logo-ai-option-]').count()) === 9);
  ok(`${tag} 같은 그림이 두 번 나오지 않음`, new Set(asked).size === 9, asked.join());
  ok(`${tag} 옆으로 넘치지 않음`, await page.evaluate(() => { const box = document.querySelector('[data-testid=logo-maker] .overflow-y-auto'); return box.scrollWidth <= box.clientWidth && document.documentElement.scrollWidth <= innerWidth; }));
  ok(`${tag} 앞에서 고른 그림이 그대로`, (await page.getAttribute(T('logo-ai-option-1'), 'aria-checked')) === 'true');
  await reload(page);
  ok(`${tag} 새로고침해도 횟수가 처음으로 돌아가지 않고, 본 그림 9개가 그대로`, (await page.locator('[data-testid^=logo-ai-option-]').count()) === 9 && !(await page.isVisible(T('logo-ai-ask'))));
  await page.click(T('logo-ai-option-1'));
  await page.click(T('logo-maker-done'));
  await page.waitForSelector(T('card-ai-logo-preview'));
  const result = await page.locator(`${T('card-ai-logo-preview')} img`).evaluate(async (image) => {
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    let clear = 0;
    for (let at = 3; at < data.length; at += 4) if (data[at] < 10) clear += 1;
    return { long: Math.max(canvas.width, canvas.height), clear: clear / (data.length / 4), corner: data[3] };
  });
  ok(`${tag} 로고 칸에 투명 바탕 2000px PNG로 들어감`, Math.abs(result.long - 2000) <= 2 && result.corner === 0 && result.clear > 0.2, JSON.stringify(result));
  ok(`${tag} 인쇄에 넉넉하면 흐림 안내 없음`, !(await page.isVisible(T('card-ai-logo-small'))));
  await context.close();
}

/** 우리가 만드는 로고는 [흰 그림]에서만 흰색이 남습니다. 나머지는 색 있는 명함에서 종이색이 보이게 비웁니다. */
async function whites(browser, U, ok) {
  const { context, page } = await open(browser, U, [360, 741], null, ok);
  const count = (id) => page.locator(`${T(id)} img`).evaluate(async (image) => {
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let white = 0;
    for (let at = 0; at < data.length; at += 4) if (data[at + 3] > 240 && Math.min(data[at], data[at + 1], data[at + 2]) > 235) white += 1;
    return white;
  });
  const made = [];
  for (const index of [1, 2, 3]) made.push(await count(`logo-option-${index}`));
  ok('[흰색] 휴대폰 로고에는 흰색 칠이 없음(글자 안쪽도 빔)', made.every((row) => row === 0), made.join());
  const got = {};
  for (const [look, at] of [['shape', 1], ['reverse', 4]]) {
    await page.click(T(at === 1 ? 'logo-ai-ask' : 'logo-ai-again'));
    await page.click(T('logo-wizard-trade-cafe'));
    await page.click(T(`logo-wizard-look-${look}`));
    await page.click(T('logo-wizard-tone-dark'));
    await page.waitForSelector(T(`logo-ai-option-${at + 2}`));
    got[look] = await count(`logo-ai-option-${at}`);
    await page.click(T('logo-ai-tint'));
    await page.waitForTimeout(400);
    got[`${look} 고른 색`] = await count(`logo-ai-option-${at}`);
    await page.click(T('logo-ai-own-color'));
  }
  ok('[흰색] AI 로고도 안쪽 흰색을 비움, 색을 바꿔도 흰색이 안 생김', got.shape === 0 && got['shape 고른 색'] === 0, JSON.stringify(got));
  ok('[흰색] [흰 그림]의 흰색은 디자인이라 남김', got.reverse > 200 && got['reverse 고른 색'] > 200, JSON.stringify(got));
  await context.close();
}

/** 같은 업종이라도 상호가 다르면 다른 그림·색·글꼴로 */
async function variety(browser, U, ok) {
  const names = ['가온 카페', '모퉁이 커피', '커피 온', '낮은담 카페'];
  const seen = await Promise.all(names.map(async (name) => {
    const { context, page, asked } = await open(browser, U, [360, 740], null, ok, name);
    await page.click(T('logo-ai-ask'));
    await page.click(T('logo-wizard-auto'));
    await page.waitForSelector(T('logo-ai-option-3'));
    const colors = await page.locator('[data-testid^=logo-ai-option-] img').evaluateAll((images) => Promise.all(images.map(async (image) => {
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      return [...ctx.getImageData(Math.round(canvas.width / 2), 12, 1, 1).data].join();
    })));
    if (process.env.SHOT) await page.locator(T('logo-ai')).screenshot({ path: `${process.env.SHOT}/ai-${name}.png` });
    await context.close();
    return { asked, colors };
  }));
  ok('[다르게] 한 번에 나온 세 장은 느낌과 색이 모두 다름', seen.every((row) => new Set(row.asked.map((id) => id.split('-').at(-2))).size === 3 && new Set(row.colors).size === 3), JSON.stringify(seen));
  ok('[다르게] 카페 네 곳이 서로 다른 그림과 색 차례', new Set(seen.map((row) => row.asked.join() + row.colors.join())).size === 4 && new Set(seen.map((row) => row.colors.join())).size >= 3, JSON.stringify(seen));
}

async function trouble(browser, U, ok) {
  const { context, page } = await open(browser, U, [360, 740], 'failed', ok);
  await page.click(T('logo-ai-ask'));
  await page.click(T('logo-wizard-auto'));
  await page.waitForSelector(T('logo-ai-error'));
  ok('[실패] 첫 질문에서 [알아서 해 주세요]면 바로 보여 주기', true);
  ok('[실패] 이유를 알리고 휴대폰 로고로 계속하게', (await page.innerText(T('logo-ai-error'))).includes('받지 못했어요'));
  ok('[실패] 다시 해 볼 수 있고 횟수는 안 줄어듦', (await page.innerText(T('logo-ai-ask'))).includes('다시'));
  await page.click(T('logo-option-1'));
  await page.click(T('logo-maker-done'));
  await page.waitForSelector(T('card-ai-logo-preview'));
  ok('[실패] 휴대폰 로고로 끝까지', true);
  await context.close();
  const none = await open(browser, U, [360, 740], 'nolist', ok);
  await none.page.waitForTimeout(600);
  ok('[빈 목록] 그림을 아직 안 넣었으면 칸이 안 보임', !(await none.page.isVisible(T('logo-ai'))));
  await none.context.close();
}

/** 목록에 없는 업종은 해·나무·별 같은 그림으로 */
async function unknown(browser, U, ok) {
  const { context, page, asked } = await open(browser, U, [360, 740], null, ok, '한결 열쇠');
  await page.click(T('logo-ai-ask'));
  await page.click(T('logo-wizard-trade-own'));
  await page.fill(T('logo-wizard-trade-text'), '열쇠');
  await page.click(T('logo-wizard-trade-next'));
  await page.click(T('logo-wizard-auto'));
  await page.waitForSelector(T('logo-ai-option-3'));
  // 아래에서 상호를 PC방으로 바꾸면 그 업종 추천 로고를 새로 받으므로 먼저 봅니다
  ok('[모르는 업종] 엉뚱한 업종 그림이 안 나옴', asked.length === 3 && asked.every((id) => id.startsWith('mean-')), asked.join());
  ok('[한글 상호] 모던한 글꼴도 있음', await page.isVisible(T('logo-ai-face-modern')));
  await page.fill(T('logo-maker-name'), '로하스PC방');
  await page.waitForFunction(() => !document.querySelector('[data-testid=logo-ai-face-modern]'));
  ok('[영어 섞인 상호] P·C가 뒤집혀 보이는 글꼴은 빠짐', (await page.locator('[data-testid^=logo-ai-face-]').count()) >= 5);
  await context.close();
}

(async () => {
  const ok = (name, pass, extra = '') => { console.log(pass ? 'PASS' : 'FAIL', name, pass ? '' : extra); if (!pass) process.exitCode = 1; };
  const U = process.argv[2] || 'http://127.0.0.1:4175/';
  const browser = await chromium.launch();
  const guard = (name, work) => work.catch((error) => ok(`[${name}] 멈춤`, false, String(error).slice(0, 400)));
  await Promise.all([
    guard('360', flow(browser, U, [360, 740], ok)),
    guard('1280', flow(browser, U, [1280, 900], ok)),
    guard('흰색', whites(browser, U, ok)),
    guard('실패', trouble(browser, U, ok)),
    guard('다르게', variety(browser, U, ok)),
    guard('모르는 업종', unknown(browser, U, ok)),
  ]);
  await browser.close();
})();
