// AI가 그린 로고 — 3060에 뽑아 달라고 할 목록 만들기. 사용: node scripts/make-logo-list.mjs 저장할파일.json
import { buildSync } from 'esbuild';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const out = join(mkdtempSync(join(tmpdir(), 'plates-')), 'prompts.mjs');
buildSync({ entryPoints: [fileURLToPath(new URL('../src/config/logo-prompts.ts', import.meta.url))], outfile: out, format: 'esm', bundle: true, platform: 'neutral' });
const { logoPlates } = await import(pathToFileURL(out).href);

/** 먼저 뽑아 보고 영민님이 확인할 것 — 네 업종에서 그림마다 한 장씩 36장. 괜찮으면 나머지를 이어서 */
const FIRST = /^(bakery|fitness|hair|estate)-[a-z]+-4$/;
const rows = logoPlates().map((row, index) => ({ id: row.id, batch: FIRST.test(row.id) ? 1 : 2, seed: 3000 + index, prompt: row.prompt }));
rows.sort((a, b) => a.batch - b.batch);
const text = `{\n"model": "Z-Image Turbo", "width": 1024, "height": 1024, "format": "png",\n"items": [\n${rows.map((row) => JSON.stringify(row)).join(',\n')}\n]}\n`;
if (!process.argv[2]) throw new Error('저장할 파일을 적어 주세요.');
writeFileSync(process.argv[2], text);
console.log(`${rows.length}장 (먼저 ${rows.filter((row) => row.batch === 1).length}장)`);
