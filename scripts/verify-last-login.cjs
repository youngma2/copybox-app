// 간편 로그인 안내 확인(데모) — 사용: npm run build && npx vite preview 후 node scripts/verify-last-login.cjs [주소] [캡처 폴더]

const { chromium } = require('playwright');
(async () => {
  const U = process.argv[2] || 'http://127.0.0.1:4175/';
  const shots = process.argv[3];
  const T = (id) => `[data-testid=${id}]`;
  const ok = (label, cond) => {
    console.log(cond ? 'PASS' : 'FAIL', label);
    if (!cond) process.exitCode = 1;
  };
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  p.setDefaultTimeout(6000);
  p.on('pageerror', (e) => ok(String(e), false));
  await p.addInitScript(() => localStorage.setItem('copybox.notice.dismissUntil', String(Date.now() + 9e9)));
  await p.goto(U);
  await p.click(T('login-open'));
  ok('처음에는 안내 없음', (await p.locator(T('last-login')).count()) === 0);
  for (const [id, label] of [['kakao', '카카오'], ['naver', '네이버'], ['google', '구글']]) {
    await p.click(T(`login-${id}`));
    await p.locator(T('toast')).filter({ hasText: `${label}로 로그인했어요` }).waitFor();
    ok(`${label} 로그인 직후 안내`, true);
    await p.waitForTimeout(400);
    if (shots) await p.screenshot({ path: `${shots}/after-${id}.png` });
    await p.click(T('header-logout'));
    await p.locator(T('login-open')).waitFor();
    await p.reload();
    await p.click(T('login-open'));
    ok(`${label} 다음 로그인 때 안내`, (await p.innerText(T('last-login'))) === `마지막에 ${label}로 로그인했어요`);
    await p.waitForTimeout(400);
    if (shots) await p.screenshot({ path: `${shots}/next-${id}.png` });
  }
  await browser.close();
})();
