// AI 로고 그림 내주기 시험 — 사용: node scripts/verify-logo-library.mjs (R2 흉내, Cloudflare 계정 필요 없음)
import { buildSync } from 'esbuild';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const out = join(mkdtempSync(join(tmpdir(), 'plates-')), 'worker.mjs');
buildSync({ entryPoints: [fileURLToPath(new URL('../worker/src/index.ts', import.meta.url))], outfile: out, format: 'esm', bundle: true, platform: 'neutral', mainFields: ['module', 'main'], external: ['node:*', 'cloudflare:*'] });
const { default: worker } = await import(pathToFileURL(out).href);

let fail = 0;
const ok = (label, cond) => { console.log(`${cond ? 'PASS' : 'FAIL'} ${label}`); if (!cond) fail += 1; };

const files = { 'logo-library/cafe-line-1.png': 'png', 'logo-library/list.json': '["cafe-line-1"]', 'orders/secret.pdf': 'secret', 'logo-library/note.txt': 'x' };
const bucket = (store) => ({ get: async (key) => (key in store ? { body: store[key], httpEtag: '"1"' } : null) });
const ask = (path, method = 'GET', store = files) => worker.fetch(new Request(`https://files.example${path}`, { method }), { BUCKET: bucket(store), ALLOWED_ORIGINS: 'https://copybox.newdnp.com' });

const picture = await ask('/logo-library/cafe-line-1.png');
ok('그림을 내줌', picture.status === 200 && picture.headers.get('Content-Type') === 'image/png' && (await picture.text()) === 'png');
ok('다른 주소의 사이트에서도 읽힘', picture.headers.get('Access-Control-Allow-Origin') === '*');
const list = await ask('/logo-library/list.json');
ok('목록을 내줌', (await list.json())[0] === 'cafe-line-1' && list.headers.get('Cache-Control') === 'public, max-age=300');
const empty = await ask('/logo-library/list.json', 'GET', {});
ok('아직 없으면 빈 목록', empty.status === 200 && (await empty.json()).length === 0);
ok('없는 그림은 404', (await ask('/logo-library/cafe-line-9.png')).status === 404);
for (const path of ['/orders/secret.pdf', '/logo-library/../orders/secret.pdf', '/logo-library/%2e%2e/orders/secret.pdf', '/logo-library/..%2Forders%2Fsecret.pdf', '/logo-library/note.txt', '/logo-library/', '/drop/file']) {
  const response = await ask(path);
  ok(`다른 파일은 못 봄 ${path}`, response.status >= 400 && !(await response.text()).includes('secret'));
}
ok('올리기·지우기는 안 됨', (await ask('/logo-library/cafe-line-1.png', 'PUT')).status === 405 && (await ask('/logo-library/cafe-line-1.png', 'DELETE')).status === 405 && (await ask('/logo-library/cafe-line-1.png', 'POST')).status === 404);

if (fail) { console.log(`실패 ${fail}`); process.exit(1); }
