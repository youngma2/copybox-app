// 결제하고 돌아온 뒤 서버 승인 화면 확인 — 사용: node scripts/verify-toss-return.cjs [그림 폴더]
// DB·Worker 주소를 가짜로 넣은 빌드를 임시 폴더에 만들어 띄우고, 두 서버의 답은 여기서 흉내 냅니다. 진짜 서버에는 접속하지 않습니다.
const { chromium } = require('playwright');
const { execFileSync, spawn } = require('node:child_process');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

const root = join(__dirname, '..');
const PORT = 4181;
const SHOTS = process.argv[2];
const T = (id) => `[data-testid=${id}]`;
const ok = (label, cond, detail = '') => {
  console.log(cond ? 'PASS' : 'FAIL', label, cond ? '' : detail);
  if (!cond) process.exitCode = 1;
};
const vite = join(root, 'node_modules/vite/bin/vite.js');
const env = { ...process.env, VITE_SUPABASE_URL: 'https://db.test', VITE_SUPABASE_ANON_KEY: 'sb_publishable_x', VITE_FILES_API_URL: 'https://worker.test' };

(async () => {
  let stopped = false;
  try {
    execFileSync('node', [vite, 'build'], { cwd: root, env: { ...env, VITE_TOSS_CLIENT_KEY: 'test_sk_wrong' }, stdio: 'pipe' });
  } catch (error) {
    stopped = String(error.stderr).includes('비밀 키가 들어 있어요');
  }
  ok('비밀 키를 홈페이지 설정에 넣으면 빌드가 멈춤', stopped);

  const dist = mkdtempSync(join(tmpdir(), 'copybox-return-'));
  execFileSync('node', [vite, 'build', '--outDir', dist, '--emptyOutDir'], { cwd: root, env, stdio: 'pipe' });
  const server = spawn('node', [vite, 'preview', '--outDir', dist, '--port', String(PORT)], { cwd: root, env, stdio: 'pipe' });
  await new Promise((done) => server.stdout.once('data', done));
  const browser = await chromium.launch();
  try {
    const NOW = '2026-12-26T01:00:00Z';
    const customer = { id: 'c1', auth_user_id: 'u1', name: '홍길동', phone: '01012345678', email: null, provider: 'guest', created_at: NOW, updated_at: NOW, deleted_at: null };
    /** answers: /pay/confirm 이 차례로 돌려줄 답. 마지막 답은 되풀이합니다. */
    async function open(answers, product = 'print') {
      const state = { asked: [], paid: false };
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
      await ctx.addInitScript(() => {
        localStorage.setItem('copybox.notice.dismissUntil', String(Date.now() + 9e9));
        localStorage.setItem('copybox.supabase.session', JSON.stringify({ accessToken: 'eyJ.u', refreshToken: 'r', userId: 'u1', expiresAt: Math.floor(Date.now() / 1000) + 9000 }));
      });
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
      const send = (route, body, status = 200) => route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });
      await ctx.route('https://db.test/**', (route) => {
        const url = route.request().url();
        if (route.request().method() === 'OPTIONS') return send(route, {});
        if (url.includes('/customers?')) return send(route, [customer]);
        if (url.includes('/orders?') && url.includes('customer_id=eq.c1')) {
          return send(route, [{
            id: 'o1', order_number: 'CB-1', customer_id: 'c1', status: 'received', product, color_mode: 'mono', sides: 'single', pages: 10, copies: 1,
            page_unit_price: 50, print_cost: 500, shipping_fee: 4000, packaging_fee: 800, total_price: 5300, pickup: 'delivery', address: '서울',
            payment_method: 'card', payment_status: state.paid ? 'confirmed' : 'unpaid', payment_confirmed_at: state.paid ? NOW : null,
            proof_status: 'not_requested', due_ship_date: '2026-12-29', created_at: NOW, updated_at: NOW, order_files: [], pickup_photos: [],
          }]);
        }
        return send(route, []);
      });
      await ctx.route('https://worker.test/**', async (route) => {
        if (route.request().method() === 'OPTIONS') return send(route, {});
        if (!route.request().url().endsWith('/pay/confirm')) return send(route, {});
        state.asked.push(route.request().postDataJSON());
        const answer = answers[Math.min(state.asked.length, answers.length) - 1];
        if (answer === 'down') return route.abort();
        if (answer === 'hang') return undefined;
        if (answer.result === 'done') state.paid = true;
        return send(route, answer, answer.error ? 400 : 200);
      });
      const p = await ctx.newPage();
      p.setDefaultTimeout(12000);
      p.on('pageerror', (e) => ok(String(e), false));
      await p.goto(`http://127.0.0.1:${PORT}/?pay=success&order=CB-1&paymentKey=pk1&orderId=CB-1-abc&amount=5300`);
      await p.waitForSelector(T('history-order'));
      return { p, state };
    }
    const text = (p) => p.innerText(T('pay-result'));
    const payButtons = (p) => p.locator('[data-testid^=history-pay-]').count();
    const shot = async (p, name) => SHOTS && p.screenshot({ path: join(SHOTS, `${name}.png`) });

    await Promise.all([
      (async () => {
        const { p, state } = await open([{ result: 'done' }]);
        await p.waitForSelector('[data-testid=pay-result][data-result=success]');
        await p.waitForFunction(() => document.querySelector('[data-testid=history-order]').innerText.includes('결제 완료'));
        ok('승인되면 결제 완료로 바뀜', (await payButtons(p)) === 0);
        ok('결제 값 세 개만 보냄', JSON.stringify(state.asked) === JSON.stringify([{ paymentKey: 'pk1', orderId: 'CB-1-abc', amount: 5300 }]), state.asked);
        ok('주소에서 결제 값 지움', !p.url().includes('pk1'), p.url());
        await shot(p, 'return-done');
        await p.reload();
        await p.waitForSelector(T('history-order'));
        ok('끝난 결제는 새로고침해도 다시 안 보냄', state.asked.length === 1 && !(await p.locator(T('pay-result')).count()));
      })(),
      (async () => {
        const { p } = await open([{ result: 'failed', message: '한도초과로 결제에 실패했습니다.' }]);
        await p.waitForFunction(() => document.querySelector('[data-testid=pay-result]').innerText.includes('한도초과'));
        ok('거절되면 이유와 [결제하기]', (await payButtons(p)) === 1);
        await shot(p, 'return-failed');
      })(),
      (async () => {
        const { p, state } = await open(['down', { result: 'pending' }, { result: 'done' }]);
        await p.waitForFunction(() => document.querySelector('[data-testid=pay-result]').innerText.includes('늦어지고'));
        await p.waitForTimeout(600);
        ok('결제 결과가 화면에 보임', await p.locator(T('pay-result')).evaluate((el) => el.getBoundingClientRect().top >= 0 && el.getBoundingClientRect().bottom <= innerHeight));
        ok('답이 늦으면 다시 결제하지 말라고 안내', (await text(p)).includes('다시 결제하지 마세요') && (await payButtons(p)) === 0);
        await shot(p, 'return-pending');
        await p.waitForSelector('[data-testid=pay-result][data-result=success]');
        ok('몇 초 뒤 다시 물어 완료', state.asked.length === 3, state.asked.length);
      })(),
      (async () => {
        const { p, state } = await open(['hang', { result: 'done' }]);
        ok('확인하는 동안 [결제하기]를 숨김', (await text(p)).includes('확인하고 있어요') && (await payButtons(p)) === 0);
        await p.reload();
        await p.waitForSelector('[data-testid=pay-result][data-result=success]');
        ok('확인 중에 새로고침해도 이어서 승인', state.asked.length === 2 && state.asked[1].paymentKey === 'pk1');
      })(),
      (async () => {
        const { p } = await open([{ result: 'refunding' }]);
        await p.waitForFunction(() => document.querySelector('[data-testid=pay-result]').innerText.includes('모두 돌려드립니다'));
        ok('받지 않은 결제는 돌려준다고 안내', true);
      })(),
      (async () => {
        const { p } = await open([{ result: 'failed' }], 'card');
        await p.waitForSelector('[data-testid=pay-result][data-result=fail]');
        ok('결제 안 한 명함은 시안 칸이 안 나옴', !(await p.locator('#proof-CB-1').count()));
      })(),
    ]);
  } finally {
    await browser.close();
    server.kill();
    rmSync(dist, { recursive: true, force: true });
  }
})();
