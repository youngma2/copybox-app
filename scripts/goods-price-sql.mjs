/**
 * 봉투·전단지 금액표를 앱 설정(src/config/goods.ts)에서 DB 파일(supabase/schema_batch41.sql)로 옮깁니다.
 *   node scripts/goods-price-sql.mjs          두 금액표가 같은지 확인
 *   node scripts/goods-price-sql.mjs --write  DB 파일의 금액표를 설정과 같게 고쳐 씀
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const root = resolve(import.meta.dirname, '..');
const START = '-- 금액표 시작 (scripts/goods-price-sql.mjs 가 씁니다. 손으로 고치지 마세요)';
const END = '-- 금액표 끝';

/** 앱 설정을 불러옵니다 */
export async function loadGoods() {
  const { outputFiles } = await build({ entryPoints: [resolve(root, 'src/config/goods.ts')], bundle: true, format: 'esm', write: false });
  return import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);
}

/** 고를 수 있는 모든 조합 — [값, 인쇄비, 배송비] */
export function allSpecs(goods) {
  const specs = [
    ...goods.ENVELOPE_SIZES.flatMap((size) =>
      goods.ENVELOPE_PAPERS.flatMap((paper) =>
        goods.ENVELOPE_STYLES[paper.id].inks.flatMap((ink) => goods.ENVELOPE_QTY.map((qty) => ({ type: 'envelope', size: size.id, paper: paper.id, ink, qty }))),
      ),
    ),
    ...goods.FLYER_SIZES.flatMap((size) =>
      goods.FLYER_PAPERS.flatMap((paper) =>
        ['single', 'double'].flatMap((sides) => size.qty.map((qty) => ({ type: 'flyer', size: size.id, paper: paper.id, sides, qty }))),
      ),
    ),
  ];
  return specs.map((spec) => ({ spec, ...goods.goodsPrice(spec) }));
}

export function priceSql(goods) {
  const rows = allSpecs(goods).map(
    ({ spec, price, shipping }) => `  ('${spec.type}', '${spec.size}', '${spec.paper}', '${spec.ink ?? spec.sides}', ${spec.qty}, ${price}, ${shipping})`,
  );
  return `${START}\n${rows.join(',\n')};\n${END}`;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = resolve(root, 'supabase/schema_batch41.sql');
  const text = readFileSync(file, 'utf8');
  const next = `${text.slice(0, text.indexOf(START))}${priceSql(await loadGoods())}${text.slice(text.indexOf(END) + END.length)}`;
  if (!text.includes(START) || !text.includes(END)) throw new Error('schema_batch41.sql 에서 금액표 자리를 찾지 못했어요.');
  if (process.argv.includes('--write')) {
    writeFileSync(file, next);
    console.log('schema_batch41.sql 금액표를 앱 설정과 같게 썼어요. DB에 다시 실행해 주세요.');
  } else {
    console.log(next === text ? 'PASS 앱과 DB의 금액표가 같아요' : 'FAIL 금액표가 달라요. --write 로 맞춰 주세요');
    process.exitCode = next === text ? 0 : 1;
  }
}
