/**
 * supabase/schema.sql 과 schema_batch*.sql 을 차수 순서대로 한 파일로 묶습니다. 빈 새 프로젝트에 한 번만 실행하는 파일입니다.
 *   node scripts/build-db-setup.mjs 저장할파일.sql
 * 하나라도 실패하면 전부 되돌아가도록 한 묶음(begin … commit)으로 감쌉니다.
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../supabase');
const order = (name) => Number(name.replace(/\D/g, '') || 0);

export function setupFiles() {
  return readdirSync(root).filter((name) => /^schema(_batch\d+)?\.sql$/.test(name)).sort((a, b) => order(a) - order(b));
}

export function setupSql() {
  const parts = setupFiles().map((name) => `-- ===== ${name} =====\n${readFileSync(join(root, name), 'utf8').trim()}\n`);
  const guard = `do $$ begin
  if to_regclass('public.orders') is not null then raise exception '이미 카피박스 표가 있는 DB입니다. 빈 새 프로젝트에서만 실행하세요.'; end if;
end $$;\n`;
  return `begin;\n${guard}${parts.join('\n')}\ncommit;\n`;
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const out = process.argv[2];
  if (!out) throw new Error('저장할 파일 이름을 적어 주세요.');
  writeFileSync(out, setupSql());
  console.log(`${setupFiles().length}개 파일을 묶었어요 → ${out}`);
}
