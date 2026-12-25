// AI가 그린 로고 — 뽑을 그림 목록과 시키는 말 시험. 사용: node scripts/verify-logo-prompts.mjs
import { buildSync } from 'esbuild';
import { existsSync, mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'prompts-'));
const load = async (name) => {
  buildSync({ entryPoints: [join(root, `src/config/${name}.ts`)], outfile: join(dir, `${name}.mjs`), format: 'esm', bundle: true, platform: 'neutral' });
  return import(pathToFileURL(join(dir, `${name}.mjs`)).href);
};
const { LOGO_COMMON_TRADES, LOGO_IDEAS, LOGO_LOOKS, LOGO_MEANINGS, LOGO_TONES, autoTones, logoPlates, lookOrder } = await load('logo-prompts');
const { LOGO_TRADES } = await load('logo-maker');

let fail = 0;
const ok = (label, pass, extra = '') => { console.log(`${pass ? 'PASS' : 'FAIL'} ${label} ${pass ? '' : extra}`); if (!pass) fail += 1; };
const plates = logoPlates();
const every = (label, test) => { const bad = plates.filter((row) => !test(row)); ok(label, bad.length === 0, `${bad.length}장, ${bad[0]?.id}: ${bad[0]?.prompt}`); };
const subject = (row) => row.prompt.match(/Subject: (.+?)\. /)?.[1] ?? '';

const missing = LOGO_TRADES.filter((row) => LOGO_IDEAS[row.id]?.length !== 9).map((row) => row.id);
ok('업종 목록 모두에 그림이 아홉 가지씩 있음', missing.length === 0, missing.join());
ok('자주 오는 업종은 모두 목록에 있음', LOGO_COMMON_TRADES.every((id) => LOGO_TRADES.some((row) => row.id === id)));
ok('업종마다 27장(느낌 9 × 3), 상호의 뜻마다 9장', LOGO_TRADES.every(({ id }) => plates.filter((row) => row.set === id).length === 27) && LOGO_MEANINGS.every(({ id }) => plates.filter((row) => row.set === id).length === 9) && plates.length === LOGO_TRADES.length * 27 + LOGO_MEANINGS.length * 9, String(plates.length));
ok('이름(id)과 문장이 모두 다름', new Set(plates.map((row) => row.id)).size === plates.length && new Set(plates.map((row) => row.prompt)).size === plates.length);
every('id로 업종과 느낌을 알 수 있음', (row) => { const found = /^(.+)-([a-z]+)-\d+$/.exec(row.id); return found?.[1] === row.set && found?.[2] === row.look; });
every('글자 없음·흰 바탕·색 세 단계', ({ prompt }) => /No text, no letters/.test(prompt) && /white background/.test(prompt) && /only three colors: very dark navy blue/.test(prompt));
const trades = plates.filter((row) => !row.set.startsWith('mean-'));
const count = (rows, words) => rows.filter((row) => words.test(row.prompt)).length;
ok('한 업종 안에서 같은 그림은 세 장까지, 느낌은 저마다 다른 그림 셋', LOGO_TRADES.every(({ id }) => { const own = plates.filter((row) => row.set === id); return new Set(own.map(subject)).size === 9 && LOGO_LOOKS.slice(1).every(({ id: look }) => new Set(own.filter((row) => row.look === look).map(subject)).size === 3); }));
ok('다른 업종과 같은 그림이 없음', new Set(trades.map(subject)).size === LOGO_TRADES.length * 9);
ok('월계수·화환·연꽃·리본은 어디에도 없음', count(plates, /laurel|wreath|lotus|ribbon|crest\b.*sides|emblem/i) === 0, String(count(plates, /laurel|wreath|lotus|ribbon|emblem/i)));
for (const [label, words] of [['별', /\bstars?\b/i], ['해', /\bsun(rise)?\b/i], ['하트', /\bhearts?\b/i], ['잎', /\blea(f|ves)\b/i]]) ok(`업종 그림에서 ${label}은 100장에 3장까지`, count(trades, words) <= trades.length * 0.03, `${count(trades, words)}장`);
const round = /inside a (plain )?round/;
ok('동그란 테두리는 업종마다 두 장까지', LOGO_TRADES.every(({ id }) => count(plates.filter((row) => row.set === id), round) <= 2));
ok('구름 받침·교차한 이삭은 없음', count(plates, /cloud scroll|wheat ears.*cross/i) === 0);
const place = (row) => row.prompt.match(/Layout: (.+?)\. /)[1];
const first = plates.filter((row) => /^(bakery|fitness|hair|estate)-[a-z]+-4$/.test(row.id));
ok('시험 36장: 테두리 없는 느낌은 네 업종의 배치가 모두 다름', ['shape', 'line', 'cute', 'hand', 'brush', 'block'].every((look) => new Set(first.filter((row) => row.look === look).map(place)).size === 4));
ok('시험 36장에 배치와 테두리가 모두 한 번은 나옴', new Set(first.map(place)).size === new Set(plates.map(place)).size, `${new Set(first.map(place)).size}/${new Set(plates.map(place)).size}`);
every('사람·손을 그리게 하지 않음', ({ prompt }) => !/\b(person|people|human|hands?(?!-drawn)|body|pose|character)\b/i.test(prompt));
every('빈 자리나 undefined 없음', ({ prompt }) => !/undefined|null|\. \.|\.\./.test(prompt));
every("흰색은 [흰 그림]에서만 그림의 일부, 나머지는 '흰색은 빈 곳'", ({ prompt, look }) => /everything drawn in pure white/.test(prompt) === (look === 'reverse') && /White is only empty background/.test(prompt) !== (look === 'reverse'));
ok('느낌 차례는 고른 느낌이 맨 앞, 아홉 가지 모두', LOGO_LOOKS.every(({ id }) => { const order = lookOrder(id, ''); return new Set(order).size === 9 && (id === 'auto' || order[0] === id); }));
ok("'알아서'는 명함 분위기를 따름", lookOrder('auto', '고급·모던한 분위기')[0] === 'line' && autoTones('따뜻·친근한 분위기', 'it')[0] === 'warm');
ok('배색은 아홉 가지, 저마다 세 단계', LOGO_TONES.length === 10 && LOGO_TONES.slice(1).every((row) => new Set(row.colors).size === 3));
const tones = new Set(LOGO_TONES.map((row) => row.id));
ok("'알아서' 색은 업종마다 네 가지", LOGO_TRADES.every(({ id }) => new Set(autoTones('', id)).size === 4 && autoTones('', id).every((tone) => tones.has(tone))));

const list = JSON.parse(readFileSync(join(root, 'public/logo-library/list.json'), 'utf8'));
// 1~3은 문장을 고치기 전에 뽑은 그림
const known = new Set([...plates, ...plates.map(({ id }) => ({ id: id.replace(/\d+$/, (no) => String(no - 3)) }))].map((row) => row.id));
const wrong = list.filter((id) => !known.has(id) || !existsSync(join(root, `public/logo-library/${id}.png`)) || statSync(join(root, `public/logo-library/${id}.png`)).size > 80_000);
ok(`넣어 둔 그림 ${list.length}장: 목록에 있는 id, 파일 있음, 80KB 이하`, wrong.length === 0 && new Set(list).size === list.length, wrong.join());
console.log(fail ? `${fail}개 실패` : '모두 통과');
process.exitCode = fail ? 1 : 0;
