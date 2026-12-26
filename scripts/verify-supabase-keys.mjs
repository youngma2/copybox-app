// Supabase 열쇠를 보내는 방식 시험 — 사용: node scripts/verify-supabase-keys.mjs  (진짜 서버에 접속하지 않음)
// 새 열쇠(sb_publishable_ · sb_secret_)는 JWT 가 아니라 apikey 헤더로만 보내야 하고, 예전 열쇠(eyJ…)는 둘 다 보내야 합니다.
import { buildSync } from 'esbuild';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'keys-'));
let fail = 0;
const ok = (label, cond, detail = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${label}${cond ? '' : ` ${JSON.stringify(detail)}`}`); if (!cond) fail += 1; };

let calls = [];
globalThis.fetch = async (url, init = {}) => {
  calls.push({ url: String(url), headers: Object.fromEntries(new Headers(init.headers)) });
  if (String(url).includes('/auth/v1/signup')) return Response.json({ access_token: 'eyJ.user', refresh_token: 'r', expires_in: 3600, user: { id: 'u1' } });
  return Response.json([]);
};
const sent = (part) => calls.find((call) => call.url.includes(part))?.headers;

async function bundle(entry, name, define = {}) {
  const outfile = join(dir, `${name}.mjs`);
  buildSync({ entryPoints: [join(root, entry)], outfile, format: 'esm', bundle: true, platform: 'node', define, logLevel: 'error', loader: { '.woff': 'empty', '.woff2': 'empty', '.css': 'empty' } });
  return import(pathToFileURL(outfile).href);
}

const worker = (await bundle('worker/src/index.ts', 'worker')).default;
for (const [kind, anon, secret] of [['새', 'sb_publishable_x', 'sb_secret_y'], ['예전', 'eyJanon', 'eyJservice']]) {
  const isNew = kind === '새';
  const env = { SUPABASE_URL: 'https://db.test', SUPABASE_ANON_KEY: anon, SUPABASE_SERVICE_ROLE_KEY: secret, PC_API_KEY: 'k'.repeat(32), ALLOWED_ORIGINS: 'https://a.test', SITE_URL: 'https://a.test/' };
  calls = [];
  await worker.fetch(new Request('https://w.test/pc/jobs/next', { method: 'POST', headers: { 'X-PC-Key': env.PC_API_KEY }, body: '{}' }), env);
  const server = sent('/rest/v1/');
  ok(`${kind} 열쇠: Worker 서버 일은 비밀 키로`, server?.apikey === secret && server?.authorization === (isNew ? undefined : `Bearer ${secret}`), server);
  calls = [];
  await worker.fetch(new Request('https://w.test/upload-url', { method: 'POST', headers: { Authorization: 'Bearer eyJ.user' }, body: JSON.stringify({ orderId: '11111111-2222-3333-4444-555555555555', fileName: 'a.pdf', size: 10, contentType: 'application/pdf' }) }), env);
  ok(`${kind} 열쇠: Worker 손님 일은 공개 키와 손님 토큰으로`, calls.length > 0 && calls.every(({ headers }) => headers.apikey === anon && headers.authorization === 'Bearer eyJ.user'), calls);

  const site = await bundle('src/lib/storage/supabase.ts', `site-${anon.slice(0, 3)}`, { 'import.meta.env': JSON.stringify({ BASE_URL: '/', VITE_SUPABASE_URL: 'https://db.test', VITE_SUPABASE_ANON_KEY: anon }) });
  const store = Object.values(site).find((value) => value && typeof value === 'object' && typeof value.ensureCustomer === 'function');
  calls = [];
  await store.requestOrderNumbers?.('a@example.com').catch(() => {});
  await store.listReviews?.().catch(() => {});
  const guest = calls.filter((call) => call.url.includes('/rest/v1/'));
  ok(`${kind} 열쇠: 로그인 전 홈페이지`, guest.length > 0 && guest.every(({ headers }) => headers.apikey === anon && headers.authorization === (isNew ? undefined : `Bearer ${anon}`)), calls);
  calls = [];
  await store.ensureCustomer({ name: '홍길동', phone: '01000000000', provider: 'guest' }).catch(() => {});
  ok(`${kind} 열쇠: 비회원 로그인 만들기`, sent('/auth/v1/signup')?.apikey === anon && sent('/auth/v1/signup')?.authorization === (isNew ? undefined : `Bearer ${anon}`), calls);
  ok(`${kind} 열쇠: 로그인한 뒤에는 손님 토큰으로`, sent('/rest/v1/customers')?.authorization === 'Bearer eyJ.user', calls);
}
console.log(fail ? `\n${fail}개 실패` : '\n모두 통과');
process.exit(fail ? 1 : 0);
