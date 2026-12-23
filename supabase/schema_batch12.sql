-- 카피박스 12차 DB 마이그레이션 — DB 자동 백업 기록 (Supabase 운영 모드용)
--
--   영민님 지시(2026-12-23): DB 백업을 자동으로도, 직접도 되게.
--   백업 프로그램(tools/db-backup)이 끝날 때마다 성공·실패를 한 줄 남깁니다.
--   관리자 화면은 마지막 성공 시각을 보여 주고, 하루 넘게 성공이 없으면 경고합니다(PC가 꺼져 있어도 알 수 있음).
--   손님 정보는 담지 않습니다 — 시각·크기·건수·실패 이유만.
--
-- 적용 순서: 앞 번호 파일을 모두 실행한 다음 이 파일. 여러 번 실행해도 안전합니다.

create table if not exists public.backup_runs (
  id             uuid primary key default gen_random_uuid(),
  created_at     timestamptz not null default now(),
  ok             boolean not null,
  kind           text not null check (kind in ('auto', 'manual')),
  size_bytes     bigint,
  order_count    integer,
  customer_count integer,
  detail         text
);
create index if not exists backup_runs_created_idx on public.backup_runs (created_at desc);
comment on table public.backup_runs is 'DB 백업 기록 — 매장 PC의 백업 프로그램이 DB 주인 계정으로 남김. 앱은 사장님 읽기만';

alter table public.backup_runs enable row level security;
drop policy if exists "backup runs staff select" on public.backup_runs;
create policy "backup runs staff select" on public.backup_runs
  for select to authenticated using (public.is_copybox_staff());

-- 쓰기는 백업 프로그램(DB 주인 계정)만. Worker(service_role)는 읽어서 밀린 백업을 메일로 알립니다.
revoke all on public.backup_runs from anon, authenticated;
grant select on public.backup_runs to authenticated, service_role;
