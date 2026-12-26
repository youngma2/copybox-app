/**
 * 새 Supabase 프로젝트에 묶음 파일을 한 번에 실행해도 되는지 — 로컬 PostgreSQL.
 *   COPYBOX_TEST_PG=postgresql://postgres:비밀번호@127.0.0.1:5432/postgres node scripts/verify-db-setup.mjs
 * 권한을 자동으로 주는 예전 프로젝트와 주지 않는 새 프로젝트에서 결과(표·함수·권한)가 똑같은지 봅니다.
 * 시험용 DB를 만들고 지웁니다. 실제 DB 주소를 넣지 마세요.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setupFiles, setupSql } from './build-db-setup.mjs';

const root = resolve(import.meta.dirname, '..');
const admin = new URL(process.env.COPYBOX_TEST_PG ?? 'http://none');
if (!['127.0.0.1', 'localhost'].includes(admin.hostname)) throw new Error('COPYBOX_TEST_PG 에 로컬 PostgreSQL 주소를 넣어 주세요.');
const url = (name) => Object.assign(new URL(admin), { pathname: `/${name}` }).href;
const run = (name, text) => spawnSync('psql', [url(name), '-XqAt', '-v', 'ON_ERROR_STOP=1'], { input: text, encoding: 'utf8', maxBuffer: 1 << 28 });
function psql(name, text) {
  const result = run(name, text);
  if (result.status !== 0) throw new Error(result.stderr.trim());
  return result.stdout.trim();
}
let failed = 0;
function check(label, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${ok ? '' : ` ${String(detail).slice(0, 500)}`}`);
  if (!ok) failed += 1;
}

const mimic = readFileSync(join(root, 'tools/db-backup/test_backup.py'), 'utf8').match(/SUPABASE = """([\s\S]*?)"""/)[1];
const noAutoGrants = mimic.replace(/^alter default privileges .*$/gm, '').replace('grant usage on schema public, auth, storage', 'grant usage on schema auth, storage');
const names = { old: 'copybox_setup_old_test', fresh: 'copybox_setup_new_test' };
const drop = () => Object.values(names).forEach((name) => psql('postgres', `drop database if exists ${name} with (force);`));
drop();
try {
  for (const [kind, name] of Object.entries(names)) {
    psql('postgres', `create database ${name};`);
    psql(name, kind === 'old' ? mimic : noAutoGrants);
    const result = run(name, setupSql());
    check(`${kind === 'old' ? '예전' : '새'} 방식 프로젝트에 ${setupFiles().length}개 파일을 한 번에 실행`, result.status === 0, result.stderr);
  }
  const dump = (name) => spawnSync('pg_dump', [url(name), '--schema-only', '--schema=public'], { encoding: 'utf8', maxBuffer: 1 << 28 }).stdout.replace(/^\\(un)?restrict .*$/gm, '');
  const [a, b] = [dump(names.old), dump(names.fresh)];
  check('표·함수·권한이 두 방식에서 똑같음', a.length > 1000 && a === b, `${a.length} / ${b.length}`);
  const open = psql(names.fresh, `select string_agg(relname, ', ') from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity;`);
  check('모든 표에 RLS 가 켜져 있음', open === '', open);
  const as = (role, text) => run(names.fresh, `set role ${role}; ${text}`);
  check('로그인한 손님은 주문 표를 부를 수 있음(빈 목록)', as('authenticated', 'select count(*) from public.orders;').stdout.trim() === '0');
  check('로그인 전에는 공개 후기를 부를 수 있음', as('anon', 'select count(*) from public.reviews;').status === 0);
  check('서버 키는 막아 둔 주문 사본 함수를 부를 수 있음', as('service_role', 'select public.copybox_mirror_take(1);').status === 0);
  check('손님은 주문 사본 함수를 못 부름', as('authenticated', 'select public.copybox_mirror_take(1);').status !== 0);
  const again = run(names.fresh, setupSql());
  check('이미 만든 DB에 다시 실행하면 멈춤', again.status !== 0 && again.stderr.includes('이미 카피박스 표가'), again.stderr);
} finally {
  drop();
}
console.log(failed ? `\n${failed}개 실패` : '\n모두 통과');
process.exit(failed ? 1 : 0);
