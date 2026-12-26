-- AI 로고 그림이 얼마나 뽑혔는지 — QR 과 같은 Cloudflare D1(copybox-drop)에 둡니다 (worker/README.md 'AI 로고 그림')
-- 손님 정보는 없습니다. 그림 번호(업종이 들어 있음)와 횟수만 셉니다.

create table if not exists logo_picks (
  plate text primary key,
  seen integer not null default 0,
  picked integer not null default 0,
  ordered integer not null default 0
);

-- 한 사람이 눌러 순위를 올리지 못하게 하루 한 번씩만 셉니다. who 는 알아볼 수 없게 바꾼 접속 주소이고 이틀 안에 지웁니다.
create table if not exists logo_marks (
  who text not null,
  what text not null,
  created_at integer not null,
  primary key (who, what)
);
