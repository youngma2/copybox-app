"""카피박스 주문 DB 백업 프로그램 (매장 윈도우 PC용)

  setup    처음 한 번: 접속 정보·NAS 폴더·백업 암호를 넣고 매일 자동 백업을 켭니다.
  backup   DB 전체를 내보내 암호를 걸고 NAS에 저장합니다. (--auto 는 예약 작업용)
  restore  백업 파일로 '비어 있는 새 DB'를 되살립니다. 자료가 있는 DB에는 넣지 않습니다.
  off      매일 자동 백업을 끕니다.

접속 정보와 백업 암호는 이 PC의 사용자 폴더에만 저장합니다. 저장소·문서에 적지 마세요.
"""
from __future__ import annotations

import argparse
import getpass
import hashlib
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import zipfile
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlsplit
from xml.sax.saxutils import escape

KEEP_DAYS = 14
TASK_NAME = "카피박스 DB 자동 백업"
TASK_TIME = "03:30:00"
AUTO_TRIES = 3
AUTO_WAIT_SECONDS = 10 * 60
LOCK_STALE_SECONDS = 2 * 60 * 60
MAGIC = b"CBXDB1\n"
NAME_RE = re.compile(r"^copybox-db-(\d{8}-\d{6})-(auto|manual)\.cbk$")
HERE = Path(__file__).resolve().parent


class BackupError(Exception):
    """화면과 기록에 그대로 보여 줘도 되는 오류 (비밀번호·손님 정보 없음)"""


# ---------------------------------------------------------------- 설정


def home_dir() -> Path:
    override = os.environ.get("COPYBOX_BACKUP_HOME")
    if override:
        return Path(override)
    base = os.environ.get("LOCALAPPDATA")
    return (Path(base) if base else Path.home() / ".local" / "share") / "copybox-backup"


def load_config() -> dict:
    path = home_dir() / "config.json"
    if not path.exists():
        raise BackupError("아직 설정 전이에요. '1_처음 설정.bat'을 먼저 실행해 주세요.")
    return json.loads(path.read_text(encoding="utf-8"))


def save_config(config: dict) -> None:
    folder = home_dir()
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / "config.json"
    with open(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w", encoding="utf-8") as handle:
        json.dump(config, handle, ensure_ascii=False, indent=2)


def log(message: str) -> None:
    line = f"{datetime.now():%Y-%m-%d %H:%M:%S} {message}"
    if sys.stdout is not None:
        print(message, flush=True)
    folder = home_dir()
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / "backup.log"
    if path.exists() and path.stat().st_size > 1_000_000:
        os.replace(path, folder / "backup.old.log")
    with open(path, "a", encoding="utf-8") as handle:
        handle.write(line + "\n")


# ---------------------------------------------------------------- PostgreSQL 도구


def pg_env(url: str) -> dict:
    """접속 주소를 환경변수로 바꿉니다. 명령줄에 비밀번호가 보이지 않게 하려는 것입니다."""
    parts = urlsplit(url.strip())
    if parts.scheme not in ("postgres", "postgresql") or not parts.hostname or not parts.username:
        raise BackupError("DB 접속 주소 모양이 달라요. postgresql:// 로 시작하는 주소를 넣어 주세요.")
    try:
        port = str(parts.port or 5432)
    except ValueError:
        raise BackupError("DB 접속 주소의 포트 번호를 읽지 못했어요.") from None
    env = {key: value for key, value in os.environ.items() if not key.startswith("PG")}
    env.update(
        PGHOST=parts.hostname,
        PGPORT=port,
        PGUSER=unquote(parts.username),
        PGPASSWORD=unquote(parts.password or ""),
        PGDATABASE=unquote(parts.path.lstrip("/")) or "postgres",
        PGSSLMODE=parse_qs(parts.query).get("sslmode", ["require"])[0],
        PGCONNECT_TIMEOUT="20",
        PGCLIENTENCODING="UTF8",
        PGOPTIONS="",
    )
    return env


def pg_tool(name: str) -> str:
    folder = os.environ.get("COPYBOX_PG_BIN")
    candidates = [Path(folder)] if folder else [HERE / "pgsql" / "bin"]
    if os.name == "nt":
        root = Path(os.environ.get("ProgramFiles", r"C:\Program Files")) / "PostgreSQL"
        versions = [path for path in root.glob("*") if path.name.isdigit()]
        candidates += [path / "bin" for path in sorted(versions, key=lambda path: int(path.name), reverse=True)]
    for candidate in candidates:
        path = candidate / (name + (".exe" if os.name == "nt" else ""))
        if path.exists():
            return str(path)
    found = shutil.which(name)
    if found:
        return found
    raise BackupError(f"PostgreSQL 도구({name})가 없어요. README의 준비물을 확인해 주세요.")


def explain(stderr: str) -> str:
    """도구 오류를 짧은 안내로 바꿉니다. 원문에는 자료가 섞일 수 있어 그대로 남기지 않습니다."""
    text = stderr.lower()
    if "server version mismatch" in text:
        return "PC의 PostgreSQL 도구가 DB보다 옛 버전이에요. 새 버전으로 바꿔 주세요."
    if "password authentication failed" in text or "tenant or user not found" in text:
        return "DB 비밀번호나 계정이 맞지 않아요."
    if "permission denied" in text:
        return "DB 계정에 읽기 권한이 부족해요."
    if any(word in text for word in ("could not connect", "connection to server", "could not translate", "timeout expired")):
        return "DB에 연결하지 못했어요. 인터넷과 Supabase 상태를 확인해 주세요."
    return "DB 도구가 오류로 멈췄어요."


NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)


def run_tool(name: str, args: list[str], env: dict, stdin: bytes | None = None) -> bytes:
    result = subprocess.run(
        [pg_tool(name), *args], env=env, input=stdin, capture_output=True, creationflags=NO_WINDOW, check=False
    )
    if result.returncode != 0:
        raise BackupError(explain(result.stderr.decode("utf-8", "replace")))
    return result.stdout


PSQL = ["-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1"]


def query(env: dict, sql: str, variables: dict[str, str] | None = None) -> str:
    args = list(PSQL)
    for key, value in (variables or {}).items():
        args += ["-v", f"{key}={value}"]
    return run_tool("psql", args, env, sql.encode("utf-8")).decode("utf-8").strip()


COUNTS_SQL = """
select coalesce(json_object_agg(name, rows), '{}') from (
  select n.nspname || '.' || c.relname as name,
         (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', n.nspname, c.relname), false, true, '')))[1]::text::bigint as rows
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where c.relkind = 'r'
     and (n.nspname = 'public' or (n.nspname = 'auth' and c.relname in ('users', 'identities')))
   order by 1) t;
"""


class Snapshot:
    """한 시점을 고정해 건수·계정·주문 자료가 서로 어긋나지 않게 합니다."""

    def __init__(self, env: dict):
        self.stderr = tempfile.TemporaryFile()
        self.process = subprocess.Popen(
            [pg_tool("psql"), *PSQL], env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
            stderr=self.stderr, creationflags=NO_WINDOW,
        )

    def ask(self, sql: str) -> str:
        assert self.process.stdin and self.process.stdout
        try:
            self.process.stdin.write((sql + "\n").encode("utf-8"))
            self.process.stdin.flush()
        except OSError:
            pass
        line = self.process.stdout.readline().decode("utf-8").strip()
        if not line:
            self.process.wait(timeout=30)
            self.stderr.seek(0)
            raise BackupError(explain(self.stderr.read().decode("utf-8", "replace")))
        return line

    def __enter__(self) -> "Snapshot":
        return self

    def __exit__(self, *_exc: object) -> None:
        try:
            if self.process.stdin:
                self.process.stdin.close()
            self.process.wait(timeout=10)
        except (OSError, subprocess.TimeoutExpired):
            self.process.kill()
            self.process.wait()
        if self.process.stdout:
            self.process.stdout.close()
        self.stderr.close()


# ---------------------------------------------------------------- 내보내기·암호


def dump_database(env: dict, kind: str) -> tuple[bytes, dict]:
    with Snapshot(env) as snapshot:
        snapshot_id = snapshot.ask(
            "begin isolation level repeatable read read only; select pg_export_snapshot();"
        )
        counts = json.loads(snapshot.ask(COUNTS_SQL.replace("\n", " ")))
        if "public.orders" not in counts:
            raise BackupError("이 DB에 주문 표가 없어요. 카피박스 DB 주소가 맞는지 확인해 주세요.")
        common = ["--format=custom", f"--snapshot={snapshot_id}", "--no-owner"]
        public = run_tool("pg_dump", [*common, "--schema=public"], env)
        auth = b""
        if "auth.users" in counts:
            tables = [f"--table={name}" for name in ("auth.users", "auth.identities") if name in counts]
            auth = run_tool("pg_dump", [*common, "--data-only", *tables], env)
    # 만든 파일이 실제로 읽히는지 바로 확인합니다.
    if b"TABLE DATA public orders" not in run_tool("pg_restore", ["--list"], env, public):
        raise BackupError("내보낸 파일에 주문 자료가 없어요.")
    manifest = {
        "app": "copybox",
        "createdAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "kind": kind,
        "counts": counts,
    }
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_STORED) as archive:
        archive.writestr("manifest.json", json.dumps(manifest, ensure_ascii=False))
        archive.writestr("public.dump", public)
        archive.writestr("auth.dump", auth)
    return buffer.getvalue(), manifest


def crypto():
    try:
        from cryptography.exceptions import InvalidTag
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM
        from cryptography.hazmat.primitives.kdf.scrypt import Scrypt
    except ImportError:
        raise BackupError("암호 부품(cryptography)이 없어요. '1_처음 설정.bat'을 다시 실행해 주세요.") from None
    return InvalidTag, AESGCM, Scrypt


def encrypt(data: bytes, passphrase: str) -> bytes:
    _, AESGCM, Scrypt = crypto()
    salt, nonce = os.urandom(16), os.urandom(12)
    key = Scrypt(salt=salt, length=32, n=2**15, r=8, p=1).derive(passphrase.encode("utf-8"))
    header = MAGIC + salt + nonce
    return header + AESGCM(key).encrypt(nonce, data, header)


def decrypt(blob: bytes, passphrase: str) -> bytes:
    InvalidTag, AESGCM, Scrypt = crypto()
    size = len(MAGIC) + 28
    if not blob.startswith(MAGIC) or len(blob) <= size:
        raise BackupError("카피박스 백업 파일이 아니거나 깨졌어요.")
    header, body = blob[:size], blob[size:]
    salt, nonce = header[len(MAGIC):-12], header[-12:]
    key = Scrypt(salt=salt, length=32, n=2**15, r=8, p=1).derive(passphrase.encode("utf-8"))
    try:
        return AESGCM(key).decrypt(nonce, body, header)
    except InvalidTag:
        raise BackupError("백업 암호가 다르거나 파일이 깨졌어요.") from None


# ---------------------------------------------------------------- 저장·정리


def backup_files(folder: Path) -> list[Path]:
    """새것부터. 이름이 정확히 맞는 백업 파일만 다룹니다."""
    if not folder.is_dir():
        return []
    return sorted((path for path in folder.iterdir() if NAME_RE.match(path.name)), key=lambda path: path.name, reverse=True)


def deliver(spool: Path, target: Path) -> None:
    """PC에 모아 둔 백업을 NAS로 옮깁니다. NAS가 꺼졌던 날 것도 다음에 같이 올라갑니다."""
    if not target.is_dir():
        raise BackupError("NAS 폴더가 안 열려요. NAS가 켜져 있는지 확인해 주세요. 백업은 이 PC에 남겨 뒀어요.")
    try:
        for source in reversed(backup_files(spool)):
            data = source.read_bytes()
            part = target / (source.name + ".part")
            part.write_bytes(data)
            if hashlib.sha256(part.read_bytes()).digest() != hashlib.sha256(data).digest():
                raise BackupError("NAS에 저장한 파일이 원본과 달라요. 백업은 이 PC에 남겨 뒀어요.")
            os.replace(part, target / source.name)
            source.unlink()
    except OSError:
        raise BackupError("NAS에 저장하지 못했어요(용량·권한 확인). 백업은 이 PC에 남겨 뒀어요.") from None


def purge(folder: Path, now: datetime, keep_newest: bool) -> int:
    """14일 지난 백업을 지웁니다. 백업이 계속 실패할 때 마지막 한 벌까지 없어지지 않게 가장 새것은 남깁니다."""
    removed = 0
    for path in backup_files(folder)[1 if keep_newest else 0:]:
        match = NAME_RE.match(path.name)
        assert match
        if now - datetime.strptime(match.group(1), "%Y%m%d-%H%M%S") > timedelta(days=KEEP_DAYS):
            path.unlink()
            removed += 1
    return removed


RECORD_SQL = """
insert into public.backup_runs (ok, kind, size_bytes, order_count, customer_count, detail)
values (:'ok'::boolean, :'kind', nullif(:'size', '')::bigint, nullif(:'orders', '')::integer,
        nullif(:'customers', '')::integer, nullif(:'detail', ''));
delete from public.backup_runs where created_at < now() - interval '180 days';
"""


def record(env: dict, ok: bool, kind: str, size: int | None, counts: dict, detail: str) -> bool:
    try:
        query(env, RECORD_SQL, {
            "ok": "true" if ok else "false",
            "kind": kind,
            "size": "" if size is None else str(size),
            "orders": str(counts.get("public.orders", "")),
            "customers": str(counts.get("public.customers", "")),
            "detail": detail,
        })
        return True
    except BackupError:
        log("관리자 화면에 남길 기록을 쓰지 못했어요.")
        return False


class Lock:
    def __init__(self) -> None:
        self.path = home_dir() / "running.lock"

    def __enter__(self) -> "Lock":
        try:
            if time.time() - self.path.stat().st_mtime > LOCK_STALE_SECONDS:
                self.path.unlink()
        except FileNotFoundError:
            pass
        try:
            os.close(os.open(self.path, os.O_CREAT | os.O_EXCL | os.O_WRONLY))
        except FileExistsError:
            raise BackupError("다른 백업이 이미 돌고 있어요. 잠시 뒤에 다시 해 주세요.") from None
        return self

    def __exit__(self, *_exc: object) -> None:
        self.path.unlink(missing_ok=True)


def backup_once(config: dict, kind: str) -> str:
    env = pg_env(config["database_url"])
    target, spool = Path(config["backup_dir"]), home_dir() / "spool"
    spool.mkdir(parents=True, exist_ok=True)
    counts: dict = {}
    size: int | None = None
    try:
        data, manifest = dump_database(env, kind)
        counts = manifest["counts"]
        blob = encrypt(data, config["passphrase"])
        size = len(blob)
        if decrypt(blob, config["passphrase"]) != data:
            raise BackupError("암호를 건 파일이 원본과 달라요.")
        name = f"copybox-db-{datetime.now():%Y%m%d-%H%M%S}-{kind}.cbk"
        part = spool / (name + ".part")
        part.write_bytes(blob)
        os.replace(part, spool / name)
        deliver(spool, target)
        removed = purge(target, datetime.now(), keep_newest=True)
    except BackupError as error:
        record(env, False, kind, size, counts, str(error))
        raise
    except Exception as error:
        record(env, False, kind, size, counts, f"예상 못 한 오류({type(error).__name__})")
        raise
    finally:
        # NAS에 못 간 사본도 PC에 14일 넘게 두지 않습니다.
        purge(spool, datetime.now(), keep_newest=not backup_files(target))
    if not record(env, True, kind, size, counts, f"14일 지난 백업 {removed}개 삭제" if removed else ""):
        raise BackupError("백업은 저장됐지만 관리자 화면에 기록하지 못했어요. schema_batch12.sql 을 실행했는지 확인해 주세요.")
    return (
        f"백업을 마쳤어요. 주문 {counts.get('public.orders', 0)}건, 손님 {counts.get('public.customers', 0)}명, "
        f"{size / 1024 / 1024:.1f}MB\n저장한 곳: {target / name}"
    )


def command_backup(auto: bool) -> None:
    config = load_config()
    kind = "auto" if auto else "manual"
    with Lock():
        for attempt in range(1, (AUTO_TRIES if auto else 1) + 1):
            try:
                log(backup_once(config, kind))
                return
            except BackupError as error:
                if not auto or attempt == AUTO_TRIES:
                    raise
                log(f"백업 실패({attempt}번째): {error} 10분 뒤 다시 해 볼게요.")
                time.sleep(AUTO_WAIT_SECONDS)


# ---------------------------------------------------------------- 되살리기

# 새 Supabase 프로젝트에 이미 있는 것들은 빼고 되살립니다.
SKIP_TOC = re.compile(r"^\d+; \d+ \d+ (SCHEMA - public|COMMENT - SCHEMA public|ACL - SCHEMA public|DEFAULT ACL .* (?!postgres$)\S+$)")

# 새 Supabase 프로젝트는 새로 만드는 표·함수에 손님(anon) 권한을 자동으로 붙입니다.
# 그대로 두면 원본에서 막아 둔 권한이 열리므로 먼저 끄고, 백업에 든 원래 권한만 되살립니다.
NO_DEFAULT_GRANTS = "".join(
    f"alter default privileges in schema public revoke all on {kind} from anon, authenticated, service_role;\n"
    for kind in ("tables", "sequences", "functions")
).encode()


def restore_sql(env: dict, dump: bytes) -> bytes:
    listing = run_tool("pg_restore", ["--list"], env, dump).decode("utf-8")
    kept = "\n".join(line for line in listing.splitlines() if not SKIP_TOC.match(line))
    with tempfile.TemporaryDirectory() as folder:
        toc = Path(folder) / "toc.txt"
        toc.write_text(kept + "\n", encoding="utf-8")
        return run_tool("pg_restore", ["--no-owner", f"--use-list={toc}", "--file=-"], env, dump)


def restore_file(path: Path, passphrase: str, url: str) -> dict:
    env = pg_env(url)
    with zipfile.ZipFile(io.BytesIO(decrypt(path.read_bytes(), passphrase))) as archive:
        manifest = json.loads(archive.read("manifest.json"))
        public, auth = archive.read("public.dump"), archive.read("auth.dump")
    current = json.loads(query(env, COUNTS_SQL))
    if any(name.startswith("public.") for name in current) or any(current.values()):
        raise BackupError("이 DB에는 이미 표나 계정이 있어요. 비어 있는 새 Supabase 프로젝트에만 되살릴 수 있어요. 아무것도 바꾸지 않았어요.")
    script = (restore_sql(env, auth) if auth else b"") + b"\n" + NO_DEFAULT_GRANTS + restore_sql(env, public)
    # 한 번에 모두 넣고, 중간에 하나라도 틀리면 전부 되돌립니다.
    run_tool("psql", [*PSQL, "--single-transaction", "--output", os.devnull], env, script)
    after = json.loads(query(env, COUNTS_SQL))
    wrong = [name for name, rows in manifest["counts"].items() if after.get(name) != rows]
    if wrong:
        raise BackupError("되살렸지만 건수가 백업 때와 다른 표가 있어요: " + ", ".join(sorted(wrong)))
    return manifest


def command_restore() -> None:
    config: dict = {}
    try:
        config = load_config()
    except BackupError:
        pass  # 새 PC에서도 백업 파일과 암호만 있으면 되살릴 수 있어야 합니다.
    folder = Path(config.get("backup_dir") or input("백업 파일이 있는 폴더: ").strip().strip('"'))
    files = backup_files(folder)
    if not files:
        raise BackupError("그 폴더에 백업 파일이 없어요.")
    for index, path in enumerate(files, 1):
        print(f"  {index}. {path.name}")
    answer = input("되살릴 번호 (그냥 Enter면 1번, 가장 새것): ").strip() or "1"
    if not answer.isdigit() or not 1 <= int(answer) <= len(files):
        raise BackupError("목록에 있는 번호를 넣어 주세요.")
    passphrase = config.get("passphrase") or getpass.getpass("백업 암호: ")
    url = getpass.getpass("비어 있는 새 DB의 접속 주소 (화면에 안 보여요): ")
    if input("이 새 DB에 되살리려면 '되살리기'라고 적어 주세요: ").strip() != "되살리기":
        raise BackupError("그만뒀어요. 아무것도 바꾸지 않았어요.")
    manifest = restore_file(files[int(answer) - 1], passphrase, url)
    log(f"되살리기를 마쳤어요. 백업 시각 {manifest['createdAt']}, 표 {len(manifest['counts'])}개의 건수가 모두 같아요.")
    print("다음 할 일: README의 '되살린 뒤 할 일'을 확인해 주세요 (그 사이 탈퇴한 손님·파기한 파일 다시 처리).")


# ---------------------------------------------------------------- 처음 설정·예약


def task_xml(python: str, script: str) -> str:
    """매일 새벽 3시 30분. PC가 꺼져 있었으면 켜진 뒤 바로 합니다."""
    return f"""<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <Triggers><CalendarTrigger><StartBoundary>2026-01-01T{TASK_TIME}</StartBoundary><Enabled>true</Enabled>
    <ScheduleByDay><DaysInterval>1</DaysInterval></ScheduleByDay></CalendarTrigger></Triggers>
  <Principals><Principal id="Author"><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal></Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <StartWhenAvailable>true</StartWhenAvailable>
    <ExecutionTimeLimit>PT2H</ExecutionTimeLimit>
    <Enabled>true</Enabled>
  </Settings>
  <Actions Context="Author"><Exec><Command>{escape(python)}</Command>
    <Arguments>{escape(f'"{script}" backup --auto')}</Arguments></Exec></Actions>
</Task>
"""


def windows_schedule() -> None:
    python = Path(sys.executable)
    windowless = python.with_name("pythonw.exe")
    xml = task_xml(str(windowless if windowless.exists() else python), str(HERE / "copybox_backup.py"))
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "task.xml"
        path.write_text(xml, encoding="utf-16")
        result = subprocess.run(["schtasks", "/Create", "/F", "/TN", TASK_NAME, "/XML", str(path)], capture_output=True, check=False)
    if result.returncode != 0:
        raise BackupError("윈도우 예약 작업을 만들지 못했어요.")


def windows_shortcut() -> None:
    """바탕화면에 '카피박스 지금 백업' 바로가기를 만듭니다."""
    script = (
        "$s=(New-Object -ComObject WScript.Shell).CreateShortcut("
        "[IO.Path]::Combine([Environment]::GetFolderPath('Desktop'),$env:CBX_NAME));"
        "$s.TargetPath=$env:CBX_TARGET;$s.WorkingDirectory=$env:CBX_DIR;$s.Save()"
    )
    env = {**os.environ, "CBX_NAME": "카피박스 지금 백업.lnk", "CBX_TARGET": str(HERE / "2_지금 백업하기.bat"), "CBX_DIR": str(HERE)}
    result = subprocess.run(["powershell", "-NoProfile", "-Command", script], env=env, capture_output=True, check=False)
    if result.returncode != 0:
        print("바탕화면 바로가기는 못 만들었어요. 이 폴더의 '2_지금 백업하기.bat'을 쓰시면 됩니다.")


def command_setup() -> None:
    print("카피박스 DB 백업 처음 설정\n")
    url = getpass.getpass("1) DB 접속 주소 (Supabase > Connect > Session pooler, 화면에 안 보여요): ")
    counts = json.loads(query(pg_env(url), COUNTS_SQL))
    if "public.orders" not in counts:
        raise BackupError("연결은 됐지만 주문 표가 없어요. 카피박스 DB 주소가 맞는지 확인해 주세요.")
    print("   연결됐어요.")
    folder = Path(input("2) 백업을 둘 NAS 폴더: ").strip().strip('"'))
    if not folder.is_dir():
        raise BackupError("그 폴더가 안 열려요. NAS에 폴더를 먼저 만들어 주세요.")
    print("3) 백업 암호를 정해 주세요. 잊으면 백업을 열 수 없으니 이 PC가 아닌 곳에도 적어 두세요.")
    passphrase = getpass.getpass("   백업 암호 (12자 이상): ")
    if len(passphrase) < 12:
        raise BackupError("암호가 짧아요. 12자 이상으로 정해 주세요.")
    if passphrase != getpass.getpass("   한 번 더: "):
        raise BackupError("두 암호가 달라요. 처음부터 다시 해 주세요.")
    save_config({"database_url": url.strip(), "backup_dir": str(folder), "passphrase": passphrase})
    if os.name == "nt":
        windows_schedule()
        windows_shortcut()
        print("\n매일 새벽 3시 30분 자동 백업을 켰어요. 지금 첫 백업을 해 볼게요.\n")
    command_backup(auto=False)


def command_off() -> None:
    if os.name != "nt":
        raise BackupError("윈도우에서만 쓸 수 있어요.")
    result = subprocess.run(["schtasks", "/Delete", "/F", "/TN", TASK_NAME], capture_output=True, check=False)
    if result.returncode != 0:
        raise BackupError("켜져 있는 자동 백업이 없어요.")
    print("자동 백업을 껐어요. 다시 켜려면 '1_처음 설정.bat'을 실행해 주세요.")


def main() -> int:
    for stream in (sys.stdout, sys.stderr):
        if stream is not None and hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")
    parser = argparse.ArgumentParser(description="카피박스 DB 백업")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("setup")
    commands.add_parser("backup").add_argument("--auto", action="store_true")
    commands.add_parser("restore")
    commands.add_parser("off")
    args = parser.parse_args()
    try:
        if args.command == "setup":
            command_setup()
        elif args.command == "backup":
            command_backup(args.auto)
        elif args.command == "restore":
            command_restore()
        else:
            command_off()
        return 0
    except BackupError as error:
        log(f"실패: {error}")
    except Exception as error:  # 원문에는 자료가 섞일 수 있어 종류만 남깁니다.
        log(f"실패: 예상 못 한 오류({type(error).__name__})")
    return 1


if __name__ == "__main__":
    sys.exit(main())
