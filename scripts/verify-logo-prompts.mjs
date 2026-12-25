// AI가 그린 로고 — 뽑을 그림 목록과 시키는 말 시험. 사용: node scripts/verify-logo-prompts.mjs
import { buildSync } from 'esbuild';
import { existsSync, mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'prompts-'));
const load = async (name, folder = 'config') => {
  buildSync({ entryPoints: [join(root, `src/${folder}/${name}.ts`)], outfile: join(dir, `${name}.mjs`), format: 'esm', bundle: true, platform: 'neutral', define: { 'import.meta.env': '{"BASE_URL":"/"}' } });
  return import(pathToFileURL(join(dir, `${name}.mjs`)).href);
};
const { LOGO_COMMON_TRADES, LOGO_KINDS, LOGO_LOOKS, LOGO_MEANINGS, LOGO_MORE_TONES, LOGO_STUDIED, LOGO_TONES, TONE_FAMILY, autoTones, kindAt, lookOrder, meaningPlates, tradePlates } = await load('logo-prompts');
const { LOGO_TRADES } = await load('logo-maker');
const { nextPlates, tonesFor } = await load('logo-library', 'lib');

let fail = 0;
const ok = (label, pass, extra = '') => { console.log(`${pass ? 'PASS' : 'FAIL'} ${label} ${pass ? '' : extra}`); if (!pass) fail += 1; };
const plates = [...LOGO_TRADES.flatMap(({ id }) => tradePlates(id)), ...meaningPlates()];
const every = (label, test) => { const bad = plates.filter((row) => !test(row)); ok(label, bad.length === 0, `${bad.length}장, ${bad[0]?.id}: ${bad[0]?.prompt}`); };
const subject = (row) => row.prompt.match(/Subject: (.+?)\. /)?.[1] ?? '';

const missing = LOGO_TRADES.filter(({ id }) => !(LOGO_KINDS[id]?.length >= 4 && LOGO_KINDS[id].every((row) => row.ideas.length >= 3 && row.ideas.length <= 10))).map((row) => row.id);
ok('업종마다 갈래가 넷 이상, 갈래마다 그림이 셋 이상', missing.length === 0 && Object.keys(LOGO_KINDS).length === LOGO_TRADES.length, missing.join());
ok('조사한 업종은 모두 목록에 있음', LOGO_STUDIED.every((id) => LOGO_KINDS[id]));
ok('자주 오는 업종은 모두 목록에 있음', LOGO_COMMON_TRADES.every((id) => LOGO_TRADES.some((row) => row.id === id)));
ok('업종마다 갈래 × 느낌 9장, 상호의 뜻마다 9장', LOGO_TRADES.every(({ id }) => tradePlates(id).length === LOGO_KINDS[id].length * 9) && LOGO_MEANINGS.every(({ id }) => plates.filter((row) => row.set === id).length === 9), String(plates.length));
ok('번호로 갈래를 알 수 있고, 갈래를 나누기 전 그림과 뜻 그림은 갈래 없음', plates.every((row) => row.set.startsWith('mean-') ? kindAt(row.id) === -1 : LOGO_KINDS[row.set][kindAt(row.id)].ideas.includes(subject(row))) && kindAt('hair-badge-4') === -1 && kindAt('hair-badge-21') === 1);
ok('이름(id)과 문장이 모두 다름', new Set(plates.map((row) => row.id)).size === plates.length && new Set(plates.map((row) => row.prompt)).size === plates.length);
every('id로 업종과 느낌을 알 수 있음', (row) => { const found = /^(.+)-([a-z]+)-\d+$/.exec(row.id); return found?.[1] === row.set && found?.[2] === row.look; });
every('글자 없음·흰 바탕·색 세 단계', ({ prompt }) => /No text, no letters/.test(prompt) && /white background/.test(prompt) && /only three colors: very dark navy blue/.test(prompt));
const trades = plates.filter((row) => !row.set.startsWith('mean-'));
const count = (rows, words) => rows.filter((row) => words.test(row.prompt)).length;
ok('한 업종 안에서 같은 그림은 세 장까지, 느낌마다 그림과 갈래가 모두 다름', LOGO_TRADES.every(({ id }) => { const own = tradePlates(id); const same = (row) => own.filter((other) => subject(other) === subject(row)).length; return own.every((row) => same(row) <= 3) && LOGO_LOOKS.slice(1).every(({ id: look }) => { const rows = own.filter((row) => row.look === look); return new Set(rows.map(subject)).size === rows.length && new Set(rows.map((row) => kindAt(row.id))).size === LOGO_KINDS[id].length; }); }));
ok('먼저 뽑는 아홉 장은 그림과 느낌이 모두 다르고 갈래가 다 나옴', LOGO_TRADES.every(({ id }) => { const rows = tradePlates(id).slice(0, 9); return new Set(rows.map(subject)).size === 9 && new Set(rows.map((row) => row.look)).size === 9 && new Set(rows.map((row) => kindAt(row.id))).size === Math.min(9, LOGO_KINDS[id].length); }));
const ideas = Object.values(LOGO_KINDS).flatMap((kinds) => kinds.flatMap((row) => row.ideas));
ok('같은 그림이 두 번 적히지 않음(다른 업종과도)', new Set(ideas).size === ideas.length, ideas.filter((row, at) => ideas.indexOf(row) !== at).join());
ok('월계수·화환·연꽃·리본은 어디에도 없음', count(plates, /laurel|wreath|lotus|ribbon|crest\b.*sides|emblem/i) === 0, String(count(plates, /laurel|wreath|lotus|ribbon|emblem/i)));
for (const [label, words] of [['별', /\bstars?\b/i], ['해', /\bsun(rise)?\b/i], ['하트', /\bhearts?\b/i], ['잎', /\blea(f|ves)\b/i]]) ok(`업종 그림에서 ${label}은 100장에 3장까지`, count(trades, words) <= trades.length * 0.03, `${count(trades, words)}장`);
const round = /inside a (plain )?round/;
ok('동그란 테두리는 업종마다 두 장까지', LOGO_TRADES.every(({ id }) => LOGO_KINDS[id].length > 4 || count(tradePlates(id), round) <= 2));
ok('구름 받침·교차한 이삭은 없음', count(plates, /cloud scroll|wheat ears.*cross/i) === 0);
const place = (row) => row.prompt.match(/Layout: (.+?)\. /)[1];
const nearby = ['bakery', 'fitness', 'hair', 'estate'].flatMap((id) => tradePlates(id).slice(0, 9));
ok('테두리 없는 느낌은 네 업종을 나란히 놓아도 배치가 모두 다름', ['shape', 'line', 'cute', 'hand', 'brush', 'block'].every((look) => new Set(nearby.filter((row) => row.look === look).map(place)).size === 4));
every('사람·손을 그리게 하지 않음', ({ prompt }) => !/\b(person|people|human|hands?(?!-drawn)|body|pose|character)\b/i.test(prompt));
const kinds = Object.values(LOGO_KINDS).flat();
const hits = (rows, bad) => rows.filter((row) => bad.test(row));
const moodHits = hits(kinds.map((row) => row.feel), /golden|buttery|smoky|sparkling|sun-dried|natural|inky|juicy|international/i);
ok('분위기 말이 색이나 물건을 부르지 않음', moodHits.length === 0, moodHits.join(' / '));
const crossHits = hits(kinds.flatMap((row) => row.ideas), /plus sign|(medical|red) cross/i);
ok('적십자 표장과 닮을 수 있는 더하기 십자를 그리게 하지 않음', crossHits.length === 0, crossHits.join(' / '));
every('빈 자리나 undefined 없음', ({ prompt }) => !/undefined|null|\. \.|\.\./.test(prompt));
every("흰색은 [흰 그림]에서만 그림의 일부, 나머지는 '흰색은 빈 곳'", ({ prompt, look }) => /everything drawn in pure white/.test(prompt) === (look === 'reverse') && /White is only empty background/.test(prompt) !== (look === 'reverse'));
ok('느낌 차례는 고른 느낌이 맨 앞, 아홉 가지 모두', LOGO_LOOKS.every(({ id }) => { const order = lookOrder(id, ''); return new Set(order).size === 9 && (id === 'auto' || order[0] === id); }));
ok("'알아서'는 명함 분위기를 따름", lookOrder('auto', '고급·모던한 분위기')[0] === 'line' && autoTones('고급·모던한 분위기', 'cafe', LOGO_KINDS.cafe[2])[0].every((tone) => ['navy', 'gold', 'black', 'purple', 'brown'].includes(TONE_FAMILY[tone])));
ok('고르는 배색은 아홉 가지, 추천 배색까지 저마다 세 단계', LOGO_TONES.length === 10 && [...LOGO_TONES.slice(1), ...Object.values(LOGO_MORE_TONES).map((colors) => ({ colors }))].every((row) => new Set(row.colors).size === 3));
const tones = new Set([...LOGO_TONES.map((row) => row.id), ...Object.keys(LOGO_MORE_TONES)]);
const families = (id) => new Set(LOGO_KINDS[id].flatMap((row) => row.tones).map((tone) => TONE_FAMILY[tone]));
const narrow = LOGO_TRADES.filter(({ id }) => families(id).size < 5).map(({ id }) => `${id} ${[...families(id)]}`);
ok("'알아서' 색은 업종마다 다섯 계열 이상, 한 갈래의 두 색도 다른 계열", narrow.length === 0 && Object.values(LOGO_KINDS).flat().every((row) => row.tones.every((tone) => tones.has(tone)) && TONE_FAMILY[row.tones[0]] !== TONE_FAMILY[row.tones[1]]), narrow.join(' / '));

// 손님에게 보이는 차례 — 상호 서른 곳, 분위기 셋, 세 번씩
const names = Array.from({ length: 30 }, (_, no) => `가게 ${no}`);
/** 한 손님이 세 번 본 그림과 색 */
function visit(trade, name, mood, look = 'auto') {
  const [seen, used, rounds] = [[], [], []];
  for (let round = 0; round < 3; round += 1) {
    const wish = { name, trade, look, tone: 'auto', mood };
    const three = nextPlates(tradePlates(trade), wish, seen, 3);
    const colors = tonesFor(three, wish, used);
    seen.push(...three.map((row) => row.id));
    used.push(...colors);
    rounds.push({ three, colors });
  }
  return rounds;
}
const visits = LOGO_TRADES.flatMap(({ id }) => ['', '고급·모던한 분위기', '따뜻·친근한 분위기'].flatMap((mood) => names.map((name) => ({ id, mood, name, rounds: visit(id, name, mood) }))));
const bad = (test) => visits.filter((row) => !row.rounds.every((round) => test(round, row))).map((row) => `${row.id} ${row.name} ${row.mood}`);
const differ = (label, rows) => ok(label, rows.length === 0, `${rows.length}곳: ${rows.slice(0, 3).join(', ')}`);
differ('한 번에 보이는 세 장은 갈래가 모두 다름', bad(({ three }) => new Set(three.map((row) => kindAt(row.id))).size === 3));
differ('한 번에 보이는 세 장은 느낌이 모두 다름', bad(({ three }) => new Set(three.map((row) => row.look)).size === 3));
differ('한 번에 보이는 세 장은 색 계열이 모두 다름', bad(({ colors }) => new Set(colors.map((tone) => TONE_FAMILY[tone])).size === 3));
const plain = visits.filter((row) => !row.mood).flatMap((row) => row.rounds.flatMap(({ three, colors }) => three.map((plate, at) => LOGO_KINDS[row.id][kindAt(plate.id)].tones.includes(colors[at]))));
ok('분위기를 안 골랐으면 열에 아홉은 그 갈래의 색', plain.filter(Boolean).length / plain.length >= 0.9, String(plain.filter(Boolean).length / plain.length));
ok('느낌을 골라도 갈래는 모두 다름', LOGO_TRADES.every(({ id }) => { const { three } = visit(id, '가온', '', 'cute')[0]; return three.every((row) => row.look === 'cute') && new Set(three.map((row) => kindAt(row.id))).size === 3; }));
const hair = new Set(visits.filter((row) => row.id === 'hair' && !row.mood).map((row) => row.rounds[0].colors.join()));
ok('미용실 서른 곳의 첫 세 색이 다섯 가지 넘게 다름', hair.size > 5, String(hair.size));

const list = JSON.parse(readFileSync(join(root, 'public/logo-library/list.json'), 'utf8'));
// 1~9는 갈래를 나누기 전에 뽑은 그림
const known = new Set(plates.flatMap(({ id }) => [id, ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((no) => id.replace(/\d+$/, String(no)))]));
const wrong = list.filter((id) => !known.has(id) || !existsSync(join(root, `public/logo-library/${id}.png`)) || statSync(join(root, `public/logo-library/${id}.png`)).size > 80_000);
ok(`넣어 둔 그림 ${list.length}장: 목록에 있는 id, 파일 있음, 80KB 이하`, wrong.length === 0 && new Set(list).size === list.length, wrong.join());
console.log(fail ? `${fail}개 실패` : '모두 통과');
process.exitCode = fail ? 1 : 0;
