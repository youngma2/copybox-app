// 3060 연결 형식 시험 — 사용: node scripts/verify-pc-format.mjs
// worker/src/pc-format.ts 를 esbuild 로 잠깐 묶어 순수 함수만 확인합니다 (R2·DB 없음).
import { buildSync } from 'esbuild';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = join(mkdtempSync(join(tmpdir(), 'pcf-')), 'pc-format.mjs');
buildSync({ entryPoints: [join(root, 'worker/src/pc-format.ts')], outfile: out, format: 'esm', bundle: true, platform: 'neutral' });
const f = await import(pathToFileURL(out).href);

let fail = 0;
const ok = (label, cond) => { console.log(`${cond ? 'PASS' : 'FAIL'} ${label}`); if (!cond) fail += 1; };

const base = {
  job_id: '11111111-2222-3333-4444-555555555555', kind: 'make_previews', mode: 'manual', note: null, attempt: 1, round: 1,
  customer: { id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee', name: '홍길동', phone: '01000000000' },
  order: { order_id: 'o1', order_number: 'CB-261219-000001', card_size: 'mini', card_paper: 'snow250', card_print: 'double4', card_qty: 200, card_text: null,
    card_info: { name: '홍길동', title: '대표', company: '가짜상사', englishName: 'Gildong Hong / CEO', industry: '동네 카페', brandDescription: '',
      mood: '따뜻·친근한 분위기', phone: '010-0000-0000', email: 'a@example.com', address: '', aiMode: 'manual', manualRequest: '남색 바탕, 이름 가운데',
      extraContacts: [{ kind: 'mobile', value: '010-1111-1111' }, { kind: 'fax', value: '02-000-0000' }] } },
  files: [{ id: 'f1', role: 'logo', name: 'logo.ai', size: 100, storage_path: 'x' }, { id: 'f2', role: 'logo', name: 'logo.png', size: 2000, storage_path: 'y' }],
  chosen: null,
};

const job = f.buildPcJob(base, 'https://logo', []);
ok('previews: type', job.type === 'previews');
ok('① customer id·이름·연락처', job.customer.id === base.customer.id && job.customer.name === '홍길동' && job.customer.phone === '01000000000');
ok('order_number', job.order_number === 'CB-261219-000001');
ok('hint 업종 cafe', job.hint.industry === 'cafe' && job.hint.industry_text === '동네 카페');
ok('hint 분위기 warm', job.hint.moods.includes('warm') && job.hint.moods.length <= 2);
{
  const moodJob = (info, note = null) => f.buildPcJob({ ...base, note, order: { ...base.order, card_info: { ...base.order.card_info, ...info } } }, null, []).hint;
  const bold = moodJob({ mood: '화려·개성 있는 분위기', brandDescription: '깔끔한 동네 카페' });
  ok('화려·개성은 bold, 고른 분위기가 첫 번째', bold.moods.join() === 'bold,clean');
  ok('분위기 설명 mood_text', bold.mood_text === '화려·개성 있는 분위기. 강한 색·큰 로고로 눈에 띄는 명함');
  const labels = ['깔끔·정돈된 분위기', '차분·신뢰감 있는 분위기', '따뜻·친근한 분위기', '고급·모던한 분위기', '화려·개성 있는 분위기'];
  ok('다섯 가지가 저마다 다른 이름으로', labels.map((mood) => moodJob({ mood, manualRequest: '' }).moods.join()).join() === 'clean,trust,warm,luxury,bold');
  ok('귀여운 느낌은 cute', moodJob({ mood: '귀엽고 발랄하게', manualRequest: '' }).moods[0] === 'cute');
  ok('직접 적은 분위기는 200자까지', moodJob({ mood: '가'.repeat(500) }).mood_text.length === 200);
  ok('안 고르면 빈칸', moodJob({ mood: '' }).mood_text === '');
}
ok('hint 색 blue (남색)', job.hint.color === 'blue');
ok('hint 배치 center', job.hint.group === 'center');
ok('hint 양면·back·en·logo', job.hint.sides === 2 && ['logo', 'en', 'back'].every((i) => job.hint.items.includes(i)));
ok('hint count 4·ai_background', job.hint.count === 4 && job.hint.ai_background === true);
ok('판형 86×52', job.card.w === 86 && job.card.h === 52);
ok('logo_url', job.logo_url === 'https://logo');
ok('용지는 시안·확정 작업에 같은 값으로', ['make_previews', 'make_print_pdf'].every((kind) => ['snow250', 'snow300', 'banu250', 'arte310', 'randevu240'].every((paper) => f.buildPcJob({ ...base, kind, order: { ...base.order, card_paper: paper } }, null, []).card.paper === paper)));
ok('로고 고르기: png만', f.pickLogoFile(base.files)?.name === 'logo.png');
ok('로고 5MB 넘으면 제외', f.pickLogoFile([{ ...base.files[1], size: 6 * 1024 * 1024 }]) === null);
ok('뒷면을 안 고르면 back_url null', job.back_url === null);
ok('고른 뒷면 back_url (시안·확정 모두)', ['make_previews', 'make_print_pdf'].every((kind) => f.buildPcJob({ ...base, kind }, null, [], 'https://back').back_url === 'https://back'));
ok('뒷면 고르기: back만', f.pickBackFile([...base.files, { ...base.files[1], id: 'f3', role: 'back', name: '추천뒷면.png' }])?.id === 'f3' && f.pickBackFile(base.files) === null);
ok('인쇄 조건 print_spec (시안·확정 모두)', ['make_previews', 'make_print_pdf'].every((kind) => {
  const spec = f.buildPcJob({ ...base, kind }, null, []).print_spec;
  return spec.max_ink_percent === 235 && spec.black_text === 'K100' && spec.wide_black.k === 100 && spec.wide_black.c >= 10 && spec.wide_black.c <= 20 && spec.wide_black.m + spec.wide_black.y === 0 && spec.bleed_mm === 1;
}));
ok('previews 작업엔 진짜 정보 칸 없음', !('fields' in job));
ok('올린 파일·사진이 없으면 표시 없음', job.file_use === null && job.photo_base === null);
const withInfo = (more) => f.buildPcJob({ ...base, order: { ...base.order, card_info: { ...base.order.card_info, ...more } } }, null, [{ role: 'body', name: 'card.pdf', url: 'x' }]);
const edit = withInfo({ fileUse: 'edit' });
ok('내 정보만 바꾸기: 표시·바꿀 정보·파일', edit.file_use === 'edit' && edit.fields.name === '홍길동' && edit.files[0].role === 'body');
ok('명함 사진 바탕', withInfo({ photoBase: 'paper' }).photo_base === 'paper' && withInfo({ photoBase: '이상한 값' }).photo_base === null);

const confirm = f.buildPcJob({ ...base, kind: 'make_print_pdf', chosen: { version: 2, variant: 3, draft: '1:3' } }, null, []);
ok('confirm: type·draft', confirm.type === 'confirm' && confirm.draft === '1:3');
ok('confirm: fields', confirm.fields.name === '홍길동' && confirm.fields.mobile === '010-1111-1111' && confirm.fields.name_en === 'Gildong Hong' && confirm.fields.title_en === 'CEO');
ok('confirm: 빈 칸은 안 넣음', !('address' in confirm.fields));
ok('confirm: extra 팩스', /F 02-000-0000/.test(confirm.fields.extra));
ok('confirm: keep = 넣은 칸', confirm.keep.length === Object.keys(confirm.fields).length);

const jpg = 'data:image/jpeg;base64,' + Buffer.from('fake-jpeg-bytes').toString('base64');
const up = f.parseUpload({ job_id: base.job_id, order_number: 'CB-261219-000001', type: 'previews', round: 1,
  drafts: [{ draft: '1:3', no: 3, layout: '가운데', safe: true, front: jpg, back: null, marks: [{ text: '김가짜', x: 0.1, y: 2, w: 0.3, h: 0.1, k: 'name' }] }],
  fake: { name: '김가짜' }, labels: { name: '이름' }, sides: 1, orient: 'landscape', w: 90, h: 50 });
ok('upload: 1장·draft', up.drafts.length === 1 && up.drafts[0].meta.draft === '1:3' && up.drafts[0].no === 3);
ok('upload: 그림 디코딩', up.drafts[0].front.contentType === 'image/jpeg' && up.drafts[0].front.bytes.length === 15);
ok('upload: marks 0~1로 자름', up.drafts[0].meta.marks[0].y === 1);
const inked = f.parseUpload({ job_id: base.job_id, type: 'previews', ink: { picked: [80, 70, 60, 40], printed: [70, 60, 50, 55], limit: 235 }, drafts: [{ draft: '1:1', no: 1, front: jpg }] });
ok('upload: 잉크를 줄인 숫자(ink)가 더 붙어도 받고 저장은 안 함', inked.drafts.length === 1 && !JSON.stringify(inked.drafts[0].meta).includes('ink'));
const throws = (fn) => { try { fn(); return false; } catch (e) { return e instanceof f.FormatError; } };
ok('upload: 13장 거절', throws(() => f.parseUpload({ job_id: base.job_id, drafts: Array(13).fill({ front: jpg }) })));
ok('upload: data URL 아니면 거절', throws(() => f.parseUpload({ job_id: base.job_id, drafts: [{ front: 'https://x' }] })));
const big = 'data:image/jpeg;base64,' + Buffer.alloc(700 * 1024).toString('base64');
ok('upload: 600KB 넘으면 거절', throws(() => f.parseUpload({ job_id: base.job_id, drafts: [{ front: big }] })));
ok('ready: 가짜 칸 남으면 거절', throws(() => f.parseUpload({ job_id: base.job_id, type: 'ready', left: ['phone'], drafts: [{ front: jpg }] })));
ok('ready: 2장이면 거절', throws(() => f.parseUpload({ job_id: base.job_id, type: 'ready', drafts: [{ front: jpg }, { front: jpg }] })));
ok('job_id 없으면 거절', throws(() => f.parseUpload({ drafts: [{ front: jpg }] })));

console.log(fail ? `실패 ${fail}개` : '모두 통과');
process.exit(fail ? 1 : 0);
