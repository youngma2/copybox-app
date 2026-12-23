# 카피박스 DB 백업

매장 PC가 매일 새벽 3시 30분에 주문 DB 전체(주문·손님·로그인 계정·DB 구조)를 암호로 잠가 NAS에 저장합니다.
14일 지난 백업은 스스로 지웁니다(백업이 계속 실패할 때는 마지막 한 벌만 남겨 둡니다). 손님이 올린 인쇄 파일(R2)은 들어 있지 않습니다.

| 파일 | 하는 일 |
|---|---|
| `1_처음 설정.bat` | 처음 한 번. 접속 정보를 넣으면 자동 백업이 켜지고 바탕화면에 [카피박스 지금 백업]이 생김 |
| `2_지금 백업하기.bat` | 더블클릭하면 바로 백업 (바탕화면 바로가기와 같음) |
| `3_새 DB에 되살리기.bat` | 비어 있는 새 Supabase 프로젝트에 되살리기 |
| `4_자동 백업 끄기.bat` | 매일 자동 백업 끄기 |

## 준비물 (출시 직전, 카피박스 전용 Supabase를 만든 뒤)

1. Supabase SQL Editor 에서 `supabase/schema_batch12.sql` 까지 실행
2. 매장 PC에 [Python](https://www.python.org/downloads/windows/) 설치
3. 매장 PC에 [PostgreSQL](https://www.postgresql.org/download/windows/) 의 Command Line Tools 만 설치. **DB와 같거나 새 버전**이어야 함
4. NAS에 카피박스 백업 전용 폴더 만들기. 드롭박스 복사 대상에서 빼고, NAS 자체 기록(스냅숏)도 14일 이하로 맞추기
5. 이 폴더를 PC의 정해 둔 자리에 복사하고 `1_처음 설정.bat` 실행

DB 접속 주소는 Supabase 화면의 Connect > **Session pooler** 주소(비밀번호 포함)입니다.
접속 주소와 백업 암호는 PC 사용자 폴더(`%LOCALAPPDATA%\copybox-backup`)에만 저장됩니다. 저장소·문서에 적지 마세요.
**백업 암호를 잊으면 백업을 열 수 없습니다.** 이 PC가 고장 나도 찾을 수 있는 곳에 따로 적어 두세요.

## 실패하면 어떻게 아나

- 자동 백업은 실패하면 10분 간격으로 세 번까지 다시 합니다. NAS가 꺼져 있으면 PC에 두었다가 다음에 올립니다.
- 관리자 화면 위쪽에 빨간 경고가 뜹니다(마지막 백업 실패 또는 25시간 넘게 성공 없음). PC가 꺼져 있던 날도 알 수 있습니다.
- Worker에 `OWNER_EMAIL` 을 넣으면 매일 새벽 4시에 확인해 사장님께 메일도 보냅니다.
- PC 안의 기록: `%LOCALAPPDATA%\copybox-backup\backup.log`

자동 백업은 PC가 켜져 있고 윈도우에 로그인된 상태에서 돕니다. 새벽에 꺼져 있었으면 켜진 뒤에 합니다.

## 되살린 뒤 할 일

1. 앱과 Worker의 Supabase 주소·키를 새 프로젝트 것으로 바꾸기
2. 주문을 다시 받기 전에 관리자 [백업] 탭의 **[빠진 주문 찾기] → [모두 되살리기]**. 백업 뒤에 들어온 주문을 넣고, 탈퇴한 손님을 다시 탈퇴 처리함. 파기 예정일이 지난 파일이 지워졌는지도 확인
3. 사장님 로그인, 주문 목록, 새 주문 넣기 확인
4. Authentication 설정(Anonymous sign-ins 등)은 백업에 없으니 다시 켜기
5. `1_처음 설정.bat` 을 다시 실행해 백업이 새 DB를 보게 하기

되살리기는 표나 계정이 하나라도 있는 DB에는 실행되지 않습니다. 중간에 오류가 나면 전부 되돌립니다.

## 시험

로컬 PostgreSQL 에서 백업 → 되살리기 → 비교를 끝까지 돌립니다. 시험용 DB 두 개를 만들고 지웁니다.

```
COPYBOX_TEST_PG=postgresql://postgres:비밀번호@127.0.0.1:5432/postgres?sslmode=disable python test_backup.py
```
