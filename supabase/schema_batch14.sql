-- 카피박스 14차 DB 마이그레이션 — 한 달 주문 30건 넘으면 사장님 알림 기록 (Supabase 운영 모드용)
--
--   영민님 지시(2026-12-23): 한 달 주문이 30건을 넘으면 알려 주기(택배사 계약을 알아볼 때).
--   파일 Worker가 매일 새벽 4시에 세어 보고 사장님께 메일을 보낸 달을 여기에 적습니다. 그래서 한 달에 한 번만 갑니다.
--   손님 정보는 담지 않습니다 — 달·건수·보낸 시각만.
--
-- 적용 순서: 앞 번호 파일을 모두 실행한 다음 이 파일. 여러 번 실행해도 안전합니다.

create table if not exists public.monthly_order_alerts (
  month        text primary key check (month ~ '^\d{4}-\d{2}$'),
  order_count  integer not null,
  sent_at      timestamptz not null default now()
);
comment on table public.monthly_order_alerts is '월 주문 알림 메일을 보낸 달(한국 시간). Worker(service_role)만 읽고 씀';

alter table public.monthly_order_alerts enable row level security;
revoke all on public.monthly_order_alerts from anon, authenticated;
grant select, insert on public.monthly_order_alerts to service_role;
