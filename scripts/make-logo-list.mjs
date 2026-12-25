// AI가 그린 로고 — 3060에 뽑아 달라고 할 목록 만들기. 하루에 한 업종씩, 조사를 마친 업종(LOGO_STUDIED)만(영민님 2026-12-25).
// 사용: node scripts/make-logo-list.mjs hair 저장할파일.json   (상호의 뜻 그림은 업종 자리에 mean)
import { buildSync } from 'esbuild';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const out = join(mkdtempSync(join(tmpdir(), 'plates-')), 'prompts.mjs');
buildSync({ entryPoints: [fileURLToPath(new URL('../src/config/logo-prompts.ts', import.meta.url))], outfile: out, format: 'esm', bundle: true, platform: 'neutral' });
const { LOGO_STUDIED, meaningPlates, tradePlates } = await import(pathToFileURL(out).href);

const [trade, file] = process.argv.slice(2);
if (!trade || !file) throw new Error('업종 id와 저장할 파일을 적어 주세요.');
if (trade !== 'mean' && !LOGO_STUDIED.includes(trade)) throw new Error(`${trade}: 아직 조사 전입니다. 갈래를 고치고 logo-ideas.ts 의 LOGO_STUDIED 에 넣어 주세요.`);
/** 먼저 뽑아 보고 영민님이 확인할 아홉 장 — 느낌이 모두 다르고 갈래가 골고루. 괜찮으면 나머지를 이어서 */
const rows = (trade === 'mean' ? meaningPlates() : tradePlates(trade)).map((row, index) => ({ id: row.id, batch: index < 9 ? 1 : 2, seed: 5000 + index, prompt: row.prompt }));
writeFileSync(file, `{\n"model": "Z-Image Turbo", "width": 1024, "height": 1024, "format": "png",\n"items": [\n${rows.map((row) => JSON.stringify(row)).join(',\n')}\n]}\n`);
console.log(`${rows.length}장 (먼저 9장)`);
