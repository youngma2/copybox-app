"""백업 → 되살리기 전체 시험. 로컬 PostgreSQL 전용 (README '시험' 참고). 실제 DB 주소를 넣지 마세요."""
from __future__ import annotations

import os
import re
import sys
import tempfile
from datetime import datetime, timedelta
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

HOME = tempfile.TemporaryDirectory()
os.environ["COPYBOX_BACKUP_HOME"] = HOME.name
import copybox_backup as cb  # noqa: E402

ADMIN = os.environ.get("COPYBOX_TEST_PG", "")
if urlsplit(ADMIN).hostname not in ("127.0.0.1", "localhost"):
    sys.exit("COPYBOX_TEST_PG 에 로컬 PostgreSQL 주소를 넣어 주세요.")

REPO = Path(__file__).resolve().parents[2]
SOURCE, TARGET = "copybox_backup_test_src", "copybox_backup_test_dst"
PASS = "시험용-암호-1234"
passed = 0


def url(name: str) -> str:
    parts = urlsplit(ADMIN)
    return urlunsplit(parts._replace(path="/" + name))


def sql(name: str, text: str) -> str:
    return cb.query(cb.pg_env(url(name)), text)


def check(label: str, ok: bool) -> None:
    global passed
    print(("PASS " if ok else "FAIL ") + label)
    if not ok:
        sys.exit(1)
    passed += 1


def fails(label: str, word: str, action) -> None:
    try:
        action()
    except cb.BackupError as error:
        check(f"{label} → {error}", word in str(error))
    else:
        check(label, False)


# 새 Supabase 프로젝트에 처음부터 있는 것 흉내
SUPABASE = """
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role bypassrls; end if;
end $$;
create schema extensions; create extension pgcrypto schema extensions;
create schema auth;
create table auth.users (id uuid primary key, email text, encrypted_password text, is_anonymous boolean default false,
  confirmed_at timestamptz, email_lower text generated always as (lower(email)) stored);
create table auth.identities (id uuid primary key, user_id uuid not null references auth.users (id) on delete cascade, provider text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key, bucket_id text, name text, owner uuid);
create function storage.foldername(name text) returns text[] language sql immutable as $$ select string_to_array(name, '/') $$;
alter table storage.objects enable row level security;
grant usage on schema public, auth, storage to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
"""

SEED = r"""
set session_replication_role = replica;
insert into auth.users (id, email, encrypted_password) values
  ('00000000-0000-0000-0000-000000000001', 'Staff@example.com', 'hash-1'),
  ('00000000-0000-0000-0000-000000000002', null, null);
insert into auth.identities values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'email');
insert into public.staff_members (user_id, name) values ('00000000-0000-0000-0000-000000000001', '사장님');
insert into public.customers (id, auth_user_id, name, phone)
  values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-000000000002', E'시험 '' \\ 손님\n줄바꿈 🖨', '01000000000');
insert into public.customers (auth_user_id, name, phone, deleted_at) values (null, '탈퇴', '01000000000', now());
insert into public.orders (customer_id, color_mode, sides, pages, copies, page_unit_price, print_cost, total_price, customer_request, created_at)
  select '00000000-0000-0000-0000-0000000000c1', 'mono', 'single', 10, 1, 50, 500, 500, 'copy \. ' || n, now() - n * interval '1 hour'
    from generate_series(1, 300) n;
insert into public.order_files (order_id, customer_id, file_name, file_size)
  select id, customer_id, '파일 ' || order_number || '.pdf', 1000 from public.orders;
"""


def dump_text(name: str) -> str:
    env = cb.pg_env(url(name))
    text = cb.run_tool("pg_dump", ["--schema=public", "--no-owner"], env) + cb.run_tool(
        "pg_dump", ["--data-only", "--table=auth.users", "--table=auth.identities"], env
    )
    return re.sub(r"^\\(un)?restrict .*$", "", text.decode("utf-8"), flags=re.M)


def fresh(name: str) -> None:
    sql("postgres", f"drop database if exists {name} with (force);")
    sql("postgres", f"create database {name};")
    sql(name, SUPABASE)


def make_file(folder: Path, days_old: int, kind: str = "auto") -> Path:
    path = folder / f"copybox-db-{datetime.now() - timedelta(days=days_old):%Y%m%d-%H%M%S}-{kind}.cbk"
    path.write_bytes(b"old")
    return path


def main() -> None:
    nas = Path(HOME.name) / "NAS 백업"
    nas.mkdir()
    config = {"database_url": url(SOURCE), "backup_dir": str(nas), "passphrase": PASS}

    fresh(SOURCE)
    schemas = sorted((REPO / "supabase").glob("schema*.sql"), key=lambda path: int(re.sub(r"\D", "", path.name) or 0))
    for path in schemas:
        sql(SOURCE, path.read_text(encoding="utf-8"))
    sql(SOURCE, SEED)

    # 1) 백업
    cb.save_config(config)
    old, other = make_file(nas, 15), nas / "copybox-db-메모.txt"
    recent = make_file(nas, 13)
    other.write_text("지우면 안 됨")
    before = dump_text(SOURCE)
    cb.command_backup(auto=False)
    newest = cb.backup_files(nas)[0]
    check("백업 파일이 NAS에 생김, PC 임시 사본은 비움", "-manual" in newest.name and not cb.backup_files(Path(HOME.name) / "spool"))
    check("15일 된 백업만 지우고 13일 된 것과 다른 파일은 남김", not old.exists() and recent.exists() and other.exists())
    blob = newest.read_bytes()
    check("파일 안에 손님 정보가 그대로 보이지 않음", "시험".encode() not in blob and b"PGDMP" not in blob)
    check("성공 기록을 남김", sql(SOURCE, "select ok, kind, order_count, customer_count from public.backup_runs") == "t|manual|300|2")
    log_text = (Path(HOME.name) / "backup.log").read_text(encoding="utf-8")
    check("기록 파일에 접속 정보·암호 없음", PASS not in log_text and "postgresql://" not in log_text)

    # 2) 되살리기
    fresh(TARGET)
    fails("암호가 다르면 멈춤", "암호", lambda: cb.restore_file(newest, "틀린 암호입니다 123", url(TARGET)))
    fails("자료가 있는 DB에는 안 넣음", "이미", lambda: cb.restore_file(newest, PASS, url(SOURCE)))
    manifest = cb.restore_file(newest, PASS, url(TARGET))
    check("표마다 건수가 같음", manifest["counts"]["public.orders"] == 300)
    check("표 구조·권한·자료·로그인 계정이 원본과 글자까지 같음", dump_text(TARGET) == before)
    order = "insert into public.orders (customer_id, color_mode, sides, pages, copies, page_unit_price, print_cost, total_price) values ('00000000-0000-0000-0000-0000000000c1', 'mono', 'single', 10, 1, 50, 500, 1);"
    fails("되살린 DB에서도 금액 위조 검사가 살아 있음", "", lambda: sql(TARGET, order))
    fails("같은 DB에 두 번은 안 됨", "이미", lambda: cb.restore_file(newest, PASS, url(TARGET)))

    # 3) 중간에 실패하면 전부 되돌림
    fresh(TARGET)
    sql(TARGET, "create function public.copybox_order_number() returns text language sql as 'select null::text';")
    fails("되살리다 오류가 나면 멈춤", "오류", lambda: cb.restore_file(newest, PASS, url(TARGET)))
    check("반쯤 들어간 자료가 없음", sql(TARGET, "select (select count(*) from auth.users) || '/' || (select count(*) from pg_tables where schemaname = 'public')") == "0/0")

    # 4) 백업 실패
    moved = nas.rename(nas.with_name("꺼진 NAS"))
    fails("NAS가 꺼지면 실패로 알림", "NAS", lambda: cb.command_backup(auto=False))
    check("실패 기록을 남기고 사본은 PC에 둠", sql(SOURCE, "select ok from public.backup_runs order by created_at desc limit 1") == "f" and len(cb.backup_files(Path(HOME.name) / "spool")) == 1)
    moved.rename(nas)
    count = len(cb.backup_files(nas))
    cb.time.sleep(1.1)
    cb.command_backup(auto=False)
    check("NAS가 켜지면 밀린 것까지 올림", len(cb.backup_files(nas)) == count + 2)
    config_bad = {**config, "database_url": url(SOURCE).replace(f":{urlsplit(ADMIN).port}", ":1")}
    cb.save_config(config_bad)
    calls: list[float] = []
    cb.time.sleep, real_sleep = calls.append, cb.time.sleep
    fails("DB에 연결이 안 되면 세 번 해 보고 실패", "연결", lambda: cb.command_backup(auto=True))
    cb.time.sleep = real_sleep
    check("10분씩 두 번 기다림", [seconds for seconds in calls if seconds >= 1] == [600, 600])  # 1초 미만은 파이썬 내부 대기
    check("잠금 파일이 남지 않음", not (Path(HOME.name) / "running.lock").exists())

    # 5) 오래 실패해도 마지막 한 벌은 남김
    only = Path(HOME.name) / "오래된"
    only.mkdir()
    last, older = make_file(only, 30), make_file(only, 40)
    cb.purge(only, datetime.now(), keep_newest=True)
    check("모두 14일이 지나도 가장 새것 한 벌은 남김", last.exists() and not older.exists())

    # 6) 윈도우 예약 작업 모양
    from xml.dom.minidom import parseString

    xml = cb.task_xml(r"C:\A & B\pythonw.exe", r"C:\A & B\copybox_backup.py")
    check("예약 작업 XML이 올바름", bool(parseString(xml.replace(' encoding="UTF-16"', ""))) and "StartWhenAvailable>true" in xml)

    for name in (SOURCE, TARGET):
        sql("postgres", f"drop database if exists {name} with (force);")
    print(f"모두 통과: {passed}개")


if __name__ == "__main__":
    main()
