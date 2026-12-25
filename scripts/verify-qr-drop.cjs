// QR로 휴대폰 파일 받기 — 진짜 Worker(로컬 R2·D1)와 PC·휴대폰 화면 두 개로 시험
// 사용: (cd worker && npm install) 뒤에 node scripts/verify-qr-drop.cjs   · 화면 그림은 SHOT=폴더
const { chromium, devices } = require('playwright');
const { spawn } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const API = 'http://127.0.0.1:8799';
const SITE = 'http://127.0.0.1:4175/';
const DEMO_SITE = 'http://127.0.0.1:4176/';
const PC_KEY = 'test-drop-key-0123456789abcdef';
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'qr-drop-'));
const children = [];
const ok = (name, pass, extra = '') => { console.log(pass ? 'PASS' : 'FAIL', name, pass ? '' : extra); if (!pass) process.exitCode = 1; };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const sha = (buffer) => createHash('sha256').update(buffer).digest('hex');
const T = (id) => `[data-testid=${id}]`;

const run = (args, cwd = ROOT, env = {}) => new Promise((resolve, reject) => {
  spawn('npx', args, { cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'ignore', 'inherit'] }).on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`${args.join(' ')} 실패`))));
});
function serve(args, cwd = ROOT) {
  const log = fs.openSync(path.join(work, 'server.log'), 'a');
  children.push(spawn('npx', args, { cwd, stdio: ['ignore', log, log], detached: true, env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } }));
}
async function ready(url) {
  for (let i = 0; i < 120; i += 1) { if (await fetch(url).catch(() => null)) return; await sleep(250); }
  throw new Error(`${url} 이(가) 안 열려요\n${fs.readFileSync(path.join(work, 'server.log'), 'utf8').slice(-2000)}`);
}

const D1 = ['--config', path.join(work, 'wrangler.toml'), '--persist-to', path.join(work, 'state')];
// 로컬 D1은 SQLite 파일이라 바로 열어 봅니다.
let database = null;
function sql(command) {
  if (!database) {
    const { DatabaseSync } = require('node:sqlite');
    const folder = path.join(work, 'state/v3/d1/miniflare-D1DatabaseObject');
    const file = fs.readdirSync(folder).find((name) => /^[0-9a-f]+\.sqlite$/.test(name));
    database = new DatabaseSync(path.join(folder, file), { timeout: 5000 });
  }
  return database.prepare(command).all();
}

async function api(route, { key, dropKey, body = {}, raw, headers = {}, ip = '10.0.0.1' } = {}) {
  const response = await fetch(`${API}${route}`, {
    method: 'POST',
    headers: { 'CF-Connecting-IP': ip, ...(key ? { Authorization: `Bearer ${key}` } : {}), ...(dropKey ? { 'X-Drop-Key': dropKey } : {}), ...headers },
    body: raw ?? JSON.stringify(body),
  });
  const buffer = Buffer.from(await response.arrayBuffer());
  let json = null;
  try { json = JSON.parse(buffer.toString()); } catch { /* 파일 */ }
  return { status: response.status, json, buffer, headers: response.headers };
}
const upload = (key, name, raw, more = {}) => api(more.route ?? '/drop/phone/upload', { key, raw, ...more, headers: { 'X-File-Name': encodeURIComponent(name), 'X-File-Sha256': sha(raw), ...more.headers } });
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

async function apiTests() {
  const pc = (route, body, dropKey = PC_KEY) => api(`/pc/drop/${route}`, { body, dropKey });
  const spec = { kind: 'draft', no: 27, exts: ['jpg', 'png', 'svg', 'pdf', 'heic'], max_bytes: 1024 * 1024, max_files: 3, minutes: 15 };
  ok('3060: 열쇠가 틀리면 401', (await pc('poll', { ids: [] }, 'x')).status === 401);
  ok('3060: 연결 시험', JSON.stringify((await pc('poll', { ids: [] })).json) === '{"boxes":[]}');
  ok('3060: 모르는 형식은 거절', (await pc('open', { ...spec, exts: ['exe'] })).status === 400);
  const { id, url } = (await pc('open', spec)).json;
  const phone = url.split('k=')[1];
  ok('3060: 주소는 홈페이지 https, 400자 이하', url.startsWith('https://copybox.newdnp.com/#/u?k=') && url.length < 400 && /^[\w-]{22}$/.test(phone) && /^[\w-]{8,80}$/.test(id));
  const poll = async (body = { ids: [id] }) => (await pc('poll', body)).json.boxes;
  ok('3060: 아직 안 열림', JSON.stringify((await poll())[0]) === JSON.stringify({ id, opened: false, sending: null, files: [] }));
  const status = (await api('/drop/phone/status', { key: phone })).json;
  ok('휴대폰: 번호와 한도를 받음', status.no === 27 && status.maxFiles === 3 && status.maxBytes === 1024 * 1024 && status.state === 'open');
  await api('/drop/phone/progress', { key: phone, body: { percent: 40 } });
  ok('3060: 열림·보내는 중', (await poll())[0].opened === true && (await poll())[0].sending === 40);
  const first = (await upload(phone, '로고 1.png', PNG)).json;
  const [boxNow] = await poll();
  ok('3060: 이름·크기·sha256', JSON.stringify(boxNow.files) === JSON.stringify([{ id: first.id, name: '로고 1.png', size: PNG.length, sha256: sha(PNG) }]), JSON.stringify(boxNow));
  ok('3060: 묶음이 끝날 때까지 sending 유지', boxNow.sending === 40);
  ok('3060: 파일이 남은 칸 전부', (await poll({})).some((box) => box.id === id));
  const got = await pc('file', { id, file_id: first.id });
  ok('3060: 내용 그대로', got.buffer.equals(PNG) && got.headers.get('x-content-type-options') === 'nosniff');
  ok('휴대폰 열쇠로는 파일을 못 읽음', (await api('/drop/file', { key: phone, body: { fileId: first.id } })).status === 410 && (await api('/drop/poll', { key: phone })).status === 410);
  ok('3060: done', (await pc('done', { id, file_id: first.id, ok: false, reason: '그림이 깨졌어요.' })).status === 200 && (await pc('done', { id, file_id: first.id, ok: true })).status === 200);
  ok('3060: done 뒤에는 못 받음', (await pc('file', { id, file_id: first.id })).status === 404);
  const after = (await api('/drop/phone/status', { key: phone })).json.files[0];
  ok('휴대폰: 이유가 그대로 보이고 두 번째 done이 안 덮음', after.state === 'bad' && after.reason === '그림이 깨졌어요.');
  ok('가져간 파일은 이름도 비움', sql(`select name from drop_files where id = '${first.id}'`)[0].name === '');

  const refuse = async (name, file, want, what) => { const { status: code, json } = await upload(phone, file, want); ok(name, code >= 400 && code < 500 && json.error.includes(what), `${code} ${JSON.stringify(json)}`); };
  await refuse('형식: 정한 확장자만', 'a.exe', PNG, '넣을 수 없는');
  await refuse('형식: 이름만 바꾼 파일', 'a.pdf', PNG, '이름과 달라요');
  await refuse('형식: 코드가 든 SVG', 'a.svg', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><rect onload="x()"/></svg>'), '실행되는 코드');
  await refuse('크기: 한도 넘음', 'a.png', Buffer.concat([PNG, Buffer.alloc(1024 * 1024)]), '1MB까지');
  const broken = await upload(phone, 'a.png', PNG, { headers: { 'X-File-Sha256': 'a'.repeat(64) } });
  ok('내용이 sha256과 다르면 저장 안 함', broken.status === 400 && (await poll())[0].files.length === 0, JSON.stringify(broken.json));
  const many = await Promise.all([1, 2, 3, 4, 5].map((n) => upload(phone, `${n}.png`, PNG)));
  ok('개수: 동시에 다섯 개를 보내도 셋만', many.filter((row) => row.status === 200).length === 3 && many.filter((row) => row.status === 409).length === 2, JSON.stringify(many.map((row) => row.status)));

  await pc('close', { id });
  await api('/drop/phone/progress', { key: phone, body: { percent: null } });
  sql(`update drop_boxes set sending = null where id = '${id}'`);
  ok('닫힌 QR은 못 씀', (await upload(phone, 'z.png', PNG)).status === 410 && (await api('/drop/phone/status', { key: phone })).json.state === 'closed');
  ok('닫혀도 받아 둔 파일은 3060이 가져감', (await poll({})).find((box) => box.id === id)?.files.length === 3);

  const web = (await api('/drop/open', { body: { kind: 'logo' } })).json;
  await upload(web.phoneKey, '웹.png', PNG);
  ok('홈페이지 QR은 3060에 안 보임', !(await poll({})).some((box) => box.id === web.id) && (await poll({ ids: [web.id] })).length === 0 && (await pc('done', { id: web.id, file_id: 'x', ok: true })).status === 404);
  const other = (await api('/drop/open', { body: { kind: 'logo' } })).json;
  const [file] = (await api('/drop/poll', { key: web.key })).json.files;
  ok('다른 QR의 열쇠로는 파일을 못 받음', (await api('/drop/file', { key: other.key, body: { fileId: file.id } })).status === 404);
  ok('열쇠는 해시로만 저장', !JSON.stringify(sql('select * from drop_boxes')).includes(web.key) && !JSON.stringify(sql('select * from drop_boxes')).includes(web.phoneKey));

  // 사진 명함: PC가 올리고 휴대폰은 읽기만
  const phoneCard = '/drop/give/file';
  const openCard = async () => { const card = (await api('/drop/give/open')).json; return { ...card, sent: await upload(card.key, '사진명함.png', PNG, { route: '/drop/give/upload' }) }; };
  const card = await openCard();
  ok('사진 명함: PC가 올림', card.sent.status === 200, JSON.stringify(card.sent.json));
  ok('사진 명함: 휴대폰 열쇠로는 못 올림', (await upload(card.phoneKey, 'a.png', PNG, { route: '/drop/give/upload' })).status === 410 && (await upload(card.phoneKey, 'a.png', PNG)).status === 410);
  ok('사진 명함: PNG만', (await upload(card.key, 'a.pdf', Buffer.from('%PDF-1.4'), { route: '/drop/give/upload' })).status === 400);
  const listed = (await api('/drop/give/status', { key: card.phoneKey })).json.files;
  ok('사진 명함: 휴대폰이 그대로 받음', listed.length === 1 && listed[0].name === '사진명함.png' && (await api(phoneCard, { key: card.phoneKey, body: { fileId: listed[0].id } })).buffer.equals(PNG));
  ok('사진 명함: PC가 열린 것을 앎', (await api('/drop/poll', { key: card.key })).json.opened === true);
  ok('사진 명함: 다른 QR로는 못 읽음', (await api(phoneCard, { key: web.phoneKey, body: { fileId: listed[0].id } })).status === 410 && (await api(phoneCard, { key: (await openCard()).phoneKey, body: { fileId: listed[0].id } })).status === 404);
  const rows = (id) => sql(`select (select count(*) from drop_files where box_id = '${id}') + (select count(*) from drop_boxes where id = '${id}') as n`)[0].n;
  await api('/drop/close', { key: card.key });
  ok('사진 명함: 닫으면 바로 지움', rows(card.id) === 0 && (await api(phoneCard, { key: card.phoneKey, body: { fileId: listed[0].id } })).status === 410);
  const late = await openCard();
  sql(`update drop_boxes set expires_at = 1 where id = '${late.id}'`);
  ok('사진 명함: 시간이 지나면 못 읽음', (await api('/drop/give/status', { key: late.phoneKey })).status === 410);
  await fetch(`${API}/__scheduled?cron=*+*+*+*+*`);
  for (let i = 0; i < 10 && rows(late.id) > 0; i += 1) await sleep(300);
  ok('사진 명함: 시간이 지나면 1분 예약이 지움', rows(late.id) === 0);

  sql(`update drop_boxes set expires_at = 1 where id = '${other.id}'`);
  ok('시간이 지난 QR은 못 씀', (await upload(other.phoneKey, 'z.png', PNG)).status === 410);
  let last = 200;
  for (let i = 0; i < 31; i += 1) last = (await api('/drop/open', { body: { kind: 'logo' }, ip: '10.9.9.9' })).status;
  ok('한 주소에서 한 시간에 30번까지만 열림', last === 429 && (await api('/drop/open', { body: { kind: 'logo' } })).status === 200);
  ok('접속 주소를 그대로 남기지 않음', !JSON.stringify(sql('select * from drop_usage')).includes('10.9.9.9'));

  // 정리: 사흘 지난 3060 QR과 끝난 홈페이지 QR의 파일
  sql(`update drop_boxes set created_at = ${Date.now() - 3 * 864e5 - 1000} where id = '${id}'`);
  sql(`update drop_boxes set closed_at = ${Date.now() - 36e5 - 1000} where id = '${web.id}'`);
  const stored = () => sql(`select count(*) as n from drop_files where box_id in ('${id}', '${web.id}')`)[0].n;
  const before = stored();
  await fetch(`${API}/__scheduled?cron=*+*+*+*+*`);
  for (let i = 0; i < 10 && stored() > 0; i += 1) await sleep(300);
  ok('못 가져간 파일은 정한 때에 지움', before > 0 && stored() === 0);
}

async function screens() {
  const browser = await chromium.launch();
  const shot = async (page, name) => process.env.SHOT && page.screenshot({ path: path.join(process.env.SHOT, name) });
  const quiet = async (context) => {
    await context.addInitScript(() => localStorage.setItem('copybox.notice.dismissUntil', String(Date.now() + 9e9)));
    await context.route('https://js.tosspayments.com/**', (route) => route.abort());
  };
  const watch = (page, who) => { page.setDefaultTimeout(15000); page.on('pageerror', (error) => ok(`${who} 화면 오류 ${error}`, false)); return page; };
  const cardPage = async (site) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
    await quiet(context);
    const page = watch(await context.newPage(), 'PC');
    await page.goto(`${site}#/card`);
    await page.waitForSelector(T('card-info-name'), { state: 'attached' });
    return page;
  };
  const phoneContext = await browser.newContext({ ...devices['Galaxy S9+'] });
  await quiet(phoneContext);
  const openPhone = async (pcPage) => {
    const url = await pcPage.getAttribute(T('qr-receive-code'), 'data-url');
    const page = watch(await phoneContext.newPage(), '휴대폰');
    await page.goto(url);
    return page;
  };
  // 브라우저 안에서 시험용 그림을 만듭니다.
  const picture = async (page, options) => Buffer.from(await page.evaluate(async ({ width, height, type, noise, clear }) => {
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const context = canvas.getContext('2d');
    if (noise) {
      const data = context.createImageData(width, height);
      for (let at = 0; at < data.data.length; at += 65536) crypto.getRandomValues(data.data.subarray(at, at + 65536));
      for (let at = 3; at < data.data.length; at += 4) data.data[at] = 255;
      context.putImageData(data, 0, 0);
    } else { context.fillStyle = '#1144cc'; context.fillRect(width * 0.1, height * 0.1, width * 0.8, height * 0.8); }
    if (clear) context.clearRect(0, 0, width / 4, height / 4);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, type, 1));
    let text = ''; const bytes = new Uint8Array(await blob.arrayBuffer());
    for (let at = 0; at < bytes.length; at += 32768) text += String.fromCharCode(...bytes.subarray(at, at + 32768));
    return btoa(text);
  }, options), 'base64');

  /** 로고·명함 사진 칸 */
  async function pictureFields() {
    const pc = await cardPage(SITE);
    await pc.click(T('card-ai-logo-qr'));
    await pc.waitForSelector(T('qr-receive-code'));
    const no = await pc.innerText(T('qr-receive-no'));
    await shot(pc, '1_QR창_PC.png');
    // QR 그림이 실제로 그 주소로 읽히는지는 사람이 찍는 것과 같은 해독기로 봅니다.
    if (process.env.SHOT) await pc.locator(T('qr-receive-code')).screenshot({ path: path.join(process.env.SHOT, 'qr.png') });
    const phone = await openPhone(pc);
    ok('두 화면의 번호가 같음', (await phone.innerText(T('phone-no'))) === no);
    const words = `${await phone.innerText('body')} ${await pc.innerText(T('qr-receive'))}`;
    ok("'가게 PC'·'손님'이라는 말이 없음", !/가게|손님/.test(words), words);
    ok('휴대폰에는 주문 화면이 섞이지 않음', (await phone.locator('header button, nav').count()) === 0);
    await pc.waitForFunction(() => document.querySelector('[data-testid=qr-receive-step]').textContent.includes('연결됐어요'));
    ok('PC: 휴대폰이 연결됐다고 알림', true);
    await shot(phone, '2_휴대폰_고르기.png');

    const logo = await picture(phone, { width: 900, height: 600, type: 'image/png' });
    await phone.setInputFiles(T('phone-files'), { name: '이상한.exe', mimeType: 'application/octet-stream', buffer: PNG });
    ok('휴대폰: 못 쓰는 파일 안내', (await phone.innerText(T('phone-error'))).includes('JPG·PNG·WEBP·PDF·AI·SVG'));
    await phone.setInputFiles(T('phone-album'), { name: '우리 로고.png', mimeType: 'image/png', buffer: logo });
    await phone.waitForSelector(T('phone-picked'));
    await shot(phone, '3_휴대폰_보내기.png');
    await phone.click(T('phone-submit'));
    await phone.waitForSelector(T('phone-arrived'));
    await shot(phone, '4_휴대폰_도착.png');
    ok('PC: 로고 칸에 들어가고 창이 닫힘', (await pc.innerText(T('card-ai-logo-preview'))).includes('우리 로고.png') && (await pc.locator(T('qr-receive')).count()) === 0);
    await pc.locator(T('card-ai-logo')).scrollIntoViewIfNeeded();
    await shot(pc, '5_PC_로고칸.png');
    ok('칸에 들어간 파일은 R2에서 지움', sql(`select count(*) as n from drop_files where state = 'ready' and size = ${logo.length}`)[0].n === 0);
    await phone.close();

    // 이미 로고가 있으면 [바꾸기]를 눌러야 QR이 보입니다
    ok('로고가 있으면 [바꾸기]부터', (await pc.locator(T('card-ai-logo-qr')).count()) === 0);
    await pc.click(T('card-ai-logo-change'));
    await pc.click(T('card-ai-logo-qr'));
    await pc.waitForSelector(T('qr-receive-code'));
    const second = await openPhone(pc);
    const brokenPdf = Buffer.from('%PDF-1.5 깨짐');
    await second.setInputFiles(T('phone-files'), { name: '깨진.pdf', mimeType: 'application/pdf', buffer: brokenPdf });
    await second.click(T('phone-submit'));
    await second.waitForSelector(T('phone-error'));
    const reason = await second.innerText(T('phone-error'));
    ok('칸에 못 넣으면 두 화면에 같은 이유', reason.includes('PNG로 올려 주세요') && (await pc.innerText(T('qr-receive-refused'))) === reason, reason);
    ok('못 넣어도 앞의 로고는 그대로', (await pc.innerText(T('card-ai-logo-preview'))).includes('우리 로고.png'));

    // 10MB가 넘는 투명 PNG는 투명을 지켜 줄여 보냅니다
    const big = await picture(second, { width: 2000, height: 2000, type: 'image/png', noise: true, clear: true });
    await second.setInputFiles(T('phone-album'), { name: '큰투명.png', mimeType: 'image/png', buffer: big });
    await second.waitForSelector(T('phone-picked'), { timeout: 60000 });
    const small = await second.locator(`${T('phone-picked')} img`).evaluate(async (image) => {
      await image.decode();
      const canvas = document.createElement('canvas'); canvas.width = 8; canvas.height = 8;
      const context = canvas.getContext('2d'); context.drawImage(image, 0, 0, 8, 8);
      return { edge: image.naturalWidth, corner: context.getImageData(0, 0, 1, 1).data[3], size: (await (await fetch(image.src)).blob()).size };
    });
    ok('큰 투명 PNG: 10MB 안으로 줄이고 투명 유지', big.length > 10 * 1024 * 1024 && small.size <= 10 * 1024 * 1024 && small.corner === 0 && small.edge >= 1200, JSON.stringify([big.length, small]));
    await second.click(T('phone-submit'));
    await second.waitForSelector(T('phone-arrived'), { timeout: 60000 });
    ok('거절된 뒤에도 같은 QR로 다시 보냄', (await pc.innerText(T('card-ai-logo-preview'))).includes('큰투명'));
    await second.close();

    // 명함 사진 칸 — 창을 닫으면 휴대폰에 알립니다
    await pc.click(T('card-ai-sample-qr'));
    await pc.waitForSelector(T('qr-receive-code'));
    const third = await openPhone(pc);
    await third.waitForSelector(T('phone-no'));
    ok('사진 칸: 사진 찍기부터', (await third.innerText('main')).includes('사진 찍기'));
    await third.setInputFiles(T('phone-album'), { name: 'IMG_1.heic', mimeType: 'image/heic', buffer: Buffer.from('0000ftypheic') });
    ok('못 여는 HEIC는 JPG 안내', (await third.innerText(T('phone-error'))).includes('JPG로 바꿔'));
    await pc.keyboard.press('Escape');
    await third.waitForSelector(T('phone-over'), { timeout: 20000 });
    ok('PC에서 닫으면 휴대폰에 알림', (await third.innerText(T('phone-over'))).includes('닫았어요'));
    await shot(third, '6_휴대폰_닫힘.png');
    await third.close();

    // 시간이 지나면 새 QR
    await pc.click(T('card-ai-sample-qr'));
    await pc.waitForSelector(T('qr-receive-code'));
    const oldUrl = await pc.getAttribute(T('qr-receive-code'), 'data-url');
    sql(`update drop_boxes set expires_at = 1 where phone_hash = '${sha(oldUrl.split('k=')[1])}'`);
    await pc.waitForSelector(T('qr-receive-over'));
    await pc.click(T('qr-receive-again'));
    await pc.waitForSelector(T('qr-receive-code'));
    ok('시간이 지나면 새 QR을 엶', (await pc.getAttribute(T('qr-receive-code'), 'data-url')) !== oldUrl);
    await pc.click(T('qr-receive-close'));

    // 휴대폰으로 홈페이지를 볼 때는 버튼이 없습니다
    const mobile = watch(await phoneContext.newPage(), '휴대폰 홈페이지');
    await mobile.goto(`${SITE}#/card`);
    await mobile.waitForSelector(T('card-ai-logo'), { state: 'attached' });
    ok('휴대폰 홈페이지에는 [QR로 받기]가 없음', (await mobile.locator('[data-testid$=-qr]').count()) === 0);
    await mobile.close();

  }

  /** 완성된 파일 칸 */
  async function finishedFile() {
    const pc = await cardPage(SITE);
    await pc.click(T('card-make-draw'));
    await pc.click(T('card-file-qr'));
    await pc.waitForSelector(T('qr-receive-code'));
    const fourth = await openPhone(pc);
    await fourth.setInputFiles(T('phone-files'), { name: '완성.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 완성') });
    await fourth.click(T('phone-submit'));
    await fourth.waitForSelector(T('phone-arrived'));
    ok('완성된 명함 파일 칸에도 들어감', await pc.isVisible(T('card-file-use')) && (await pc.innerText('body')).includes('완성.pdf'));
    await fourth.close();
  }

  /** 꾸미기 화면 */
  async function designEditor() {
    const editor = await cardPage(SITE);
    await editor.fill(T('card-info-name'), '홍길동');
    await editor.click(T('card-make-draw'));
    await editor.locator('[data-testid^=card-template-]').first().click();
    await editor.click(T('design-tab-add'));
    await editor.click(T('design-qr-logo'));
    await editor.waitForSelector(T('qr-receive-code'));
    await editor.waitForTimeout(300);
    await shot(editor, '7_꾸미기_QR창.png');
    const fifth = await openPhone(editor);
    const logo = await picture(fifth, { width: 900, height: 600, type: 'image/png' });
    await fifth.setInputFiles(T('phone-album'), { name: '로고.png', mimeType: 'image/png', buffer: logo });
    await fifth.click(T('phone-submit'));
    await fifth.waitForSelector(T('phone-arrived'));
    await editor.waitForSelector(T('qr-receive'), { state: 'detached' });
    ok('꾸미기 화면: 로고가 들어가고 꾸미기 창은 그대로', (await editor.isVisible(T('design-editor'))) && (await editor.innerText(T('design-qr-logo'))) === 'QR로 로고 바꾸기');
    await editor.click(T('design-qr-logo'));
    await editor.waitForSelector(T('qr-receive-code'));
    await editor.keyboard.press('Escape');
    ok('Esc는 QR 창만 닫음', (await editor.locator(T('qr-receive')).count()) === 0 && (await editor.isVisible(T('design-editor'))));
    await fifth.close();
  }

  /** 사진 명함 — PC의 QR을 휴대폰으로 찍어 저장 */
  async function photoCard(site, live) {
    const pc = await cardPage(site);
    const name = live ? '사진 명함' : '사진 명함·시험 운영';
    await pc.click(T('card-make-template'));
    for (const [id, value] of Object.entries({ name: '김하늘', title: '대표', company: '하늘헤어', industry: '미용실', phone: '010-1234-5678', email: 'sky@example.com' })) await pc.fill(T(`card-info-${id}`), value);
    await pc.click(T('card-gallery-slant'));
    await pc.waitForSelector(T('card-design-done'));
    await pc.check(T('copyright-agree'));
    for (const [id, value] of Object.entries({ name: '김하늘', phone: '01012345678', email: 'sky@example.com', address: '경기도 고양시' })) await pc.fill(T(`order-${id}`), value);
    for (const id of ['order-agree', 'order-refund-agree', 'submit-order', 'confirm-payment']) await pc.click(T(id));
    const no = (await pc.locator(T('receipt-order-no')).first().innerText()).trim();
    // 후기를 쓴 뒤의 모습을 바로 만듭니다 (그 과정은 verify-photo-card.cjs)
    await pc.evaluate((number) => {
      const db = JSON.parse(localStorage.getItem('copybox.v3.db'));
      const order = db.orders.find((row) => row.orderNumber === number);
      order.status = 'delivered';
      db.reviews.push({ ...db.reviews[0], id: 'test-review', orderId: order.id, customerId: order.customerId, photoCard: true });
      localStorage.setItem('copybox.v3.db', JSON.stringify(db));
    }, no);
    await pc.goto(`${site}#/history`);
    await pc.reload();
    await pc.click(T(`photo-card-open-${no}`));
    await pc.waitForSelector(T('qr-receive-code'));
    await shot(pc, `8_사진명함_PC${live ? '' : '_시험'}.png`);
    const phone = await openPhone(pc);
    if (!live) {
      ok(`${name}: 아직 못 받는다고 알림`, (await phone.innerText(T('phone-take-over'))).includes('문을 열기 전'));
      return;
    }
    await phone.waitForSelector(T('photo-card-save'));
    const size = await phone.locator(`${T('phone-take')} img`).evaluate(async (image) => { await image.decode(); return [image.naturalWidth, image.naturalHeight]; });
    ok(`${name}: 휴대폰에 그대로 옴`, size.join() === '1600,1016', size.join());
    await shot(phone, '9_사진명함_휴대폰.png');
    const [saved] = await Promise.all([phone.waitForEvent('download'), phone.click(T('photo-card-save'))]);
    ok(`${name}: 휴대폰에 저장`, fs.readFileSync(await saved.path()).subarray(1, 4).toString() === 'PNG');
    await pc.waitForFunction(() => document.querySelector('[data-testid=photo-card-qr-step]').textContent.includes('휴대폰에서 열었어요'));
    const url = await pc.getAttribute(T('qr-receive-code'), 'data-url');
    const left = () => sql(`select count(*) as n from drop_boxes where phone_hash = '${sha(url.split('k=')[1])}'`)[0].n;
    const before = left();
    await pc.keyboard.press('Escape');
    for (let i = 0; i < 20 && left() > 0; i += 1) await sleep(200);
    ok(`${name}: PC 창을 닫으면 서버에서 지움`, before === 1 && left() === 0);
    await phone.reload();
    await phone.waitForSelector(T('phone-take-over'));
    ok(`${name}: 닫은 뒤에는 새 QR 안내`, (await phone.innerText(T('phone-take-over'))).includes('새 QR'));
    await shot(phone, '10_사진명함_끝난QR.png');
    // 다시 열어 시간이 지난 모습
    await pc.click(T(`photo-card-open-${no}`));
    await pc.waitForSelector(T('qr-receive-code'));
    const again = await pc.getAttribute(T('qr-receive-code'), 'data-url');
    sql(`update drop_boxes set expires_at = 1 where phone_hash = '${sha(again.split('k=')[1])}'`);
    await pc.click(T('photo-card-qr-again'));
    await pc.waitForSelector(T('qr-receive-code'));
    ok(`${name}: 시간이 지나면 새 QR`, (await pc.getAttribute(T('qr-receive-code'), 'data-url')) !== again);
  }

  /** 파일 서버가 없는 지금 홈페이지 */
  async function demoSite() {
    const demo = await cardPage(DEMO_SITE);
    await demo.click(T('card-ai-logo-qr'));
    const demoPhone = await openPhone(demo);
    ok('시험 운영: 휴대폰 화면과 번호가 보임', (await demoPhone.innerText(T('phone-no'))) === (await demo.innerText(T('qr-receive-no'))));
    await demoPhone.setInputFiles(T('phone-album'), { name: '로고.png', mimeType: 'image/png', buffer: PNG });
    await demoPhone.click(T('phone-submit'));
    ok('시험 운영: 아직 못 보낸다고 알림', (await demoPhone.innerText(T('phone-error'))).includes('문을 열기 전'));
  }

  try {
    await Promise.all([pictureFields(), finishedFile().then(designEditor), demoSite(), photoCard(SITE, true), photoCard(DEMO_SITE, false)]);
  } finally {
    await browser.close();
  }
}

(async () => {
  try {
    const toml = fs.readFileSync(path.join(ROOT, 'worker/wrangler.toml'), 'utf8').replace('main = "src/index.ts"', `main = "${path.join(ROOT, 'worker/src/index.ts')}"`);
    fs.writeFileSync(path.join(work, 'wrangler.toml'), `${toml}\n[[d1_databases]]\nbinding = "DROP_DB"\ndatabase_name = "copybox-drop"\ndatabase_id = "local"\n`);
    fs.writeFileSync(path.join(work, '.dev.vars'), `DROP_PC_KEY=${PC_KEY}\nSUPABASE_SERVICE_ROLE_KEY=test-service-key\n`);
    const live = path.join(work, 'live');
    const demo = path.join(work, 'demo');
    await Promise.all([
      run(['vite', 'build', '--logLevel', 'error', '--outDir', live], ROOT, { VITE_FILES_API_URL: API }),
      run(['vite', 'build', '--logLevel', 'error', '--outDir', demo], ROOT, { VITE_FILES_API_URL: '' }),
      run(['wrangler', 'd1', 'execute', 'copybox-drop', '--local', ...D1, '--file', path.join(ROOT, 'worker/drop-schema.sql')], path.join(ROOT, 'worker')),
    ]);
    for (const url of [API, SITE, DEMO_SITE]) if (await fetch(url).catch(() => null)) throw new Error(`${url} 을(를) 다른 프로그램이 쓰고 있어요. 먼저 꺼 주세요.`);
    serve(['wrangler', 'dev', ...D1, '--port', '8799', '--ip', '127.0.0.1', '--test-scheduled'], path.join(ROOT, 'worker'));
    serve(['vite', 'preview', '--outDir', live, '--port', '4175']);
    serve(['vite', 'preview', '--outDir', demo, '--port', '4176']);
    await Promise.all([ready(API), ready(SITE), ready(DEMO_SITE)]);
    await apiTests();
    await screens();
  } catch (error) {
    ok(`시험이 멈춤 ${error.stack}`, false);
  } finally {
    for (const child of children) try { process.kill(-child.pid); } catch { /* 이미 끝남 */ }
    fs.rmSync(work, { recursive: true, force: true });
  }
})();
