-- 카피박스 23차 — 파일 저작권 확인 기록 (영민님 2026-12-24)
--
--   copyright_confirmed_at — 파일 올리기 칸 [필수] 체크 시각. 손님 기기 시계가 아니라 DB 시각으로 남깁니다.
--   copyright_version      — 체크할 때 보인 문구 버전 (src/config/copyright.ts COPYRIGHT_VERSION)
--   손님이 올리는 파일(본문·표지·로고·기존 명함)은 이 확인이 있는 주문에만 붙습니다. 파일 없는 주문은 그대로 받습니다.
--
-- 적용 순서: 번호 순서대로, 이 파일은 schema_batch22.sql 다음. 여러 번 실행해도 안전합니다.

alter table public.orders add column if not exists copyright_confirmed_at timestamptz;
alter table public.orders add column if not exists copyright_version text;
comment on column public.orders.copyright_confirmed_at is '파일 저작권 확인 시각 (파일 올리기 칸 [필수] 체크, 미리 체크 없음)';
comment on column public.orders.copyright_version is '저작권 확인 문구 버전 (src/config/copyright.ts)';

create or replace function public.copybox_stamp_copyright()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.copyright_confirmed_at is null then
    new.copyright_version := null;
    return new;
  end if;
  if new.copyright_version is null or new.copyright_version !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception '저작권 확인 문구 버전이 필요합니다.';
  end if;
  new.copyright_confirmed_at := now();
  return new;
end;
$$;

drop trigger if exists copybox_stamp_copyright on public.orders;
create trigger copybox_stamp_copyright
  before insert on public.orders
  for each row execute function public.copybox_stamp_copyright();

create or replace function public.copybox_require_copyright()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role in ('body', 'cover', 'logo', 'sample')
     and not exists (select 1 from public.orders o where o.id = new.order_id and o.copyright_confirmed_at is not null) then
    raise exception '파일 저작권 확인이 필요합니다.';
  end if;
  return new;
end;
$$;

drop trigger if exists copybox_require_copyright on public.order_files;
create trigger copybox_require_copyright
  before insert on public.order_files
  for each row execute function public.copybox_require_copyright();
