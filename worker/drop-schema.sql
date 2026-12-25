-- QR로 휴대폰 파일 받기 — Cloudflare D1 (worker/README.md 'QR로 파일 받기')
-- 파일 내용은 비공개 R2 drop/ 아래에 있고, 여기에는 QR의 상태만 둡니다. 열쇠는 해시만 남깁니다.

create table if not exists drop_boxes (
  id text primary key,
  source text not null check (source in ('web', 'pc')),
  kind text not null,
  no integer not null,
  exts text not null,
  max_bytes integer not null,
  max_files integer not null,
  phone_hash text not null unique,
  owner_hash text,
  created_at integer not null,
  expires_at integer not null,
  closed_at integer,
  opened integer not null default 0,
  sending integer,
  sending_at integer not null default 0
);
create index if not exists drop_boxes_created on drop_boxes (created_at);

-- 파일 이름은 받은 쪽이 가져가면 바로 비웁니다.
create table if not exists drop_files (
  id text primary key,
  box_id text not null references drop_boxes (id) on delete cascade,
  name text not null,
  size integer not null,
  sha256 text not null,
  state text not null check (state in ('uploading', 'ready', 'ok', 'bad')),
  reason text,
  created_at integer not null
);
create index if not exists drop_files_box on drop_files (box_id);
create index if not exists drop_files_ready on drop_files (box_id) where state = 'ready';

-- 장난 막기 — 하루(한 시간) 동안 쓴 양. who 는 'all' 이거나 알아볼 수 없게 바꾼 접속 주소이고 이틀 안에 지웁니다.
create table if not exists drop_usage (
  bucket text not null,
  who text not null,
  used integer not null,
  created_at integer not null,
  primary key (bucket, who)
);
