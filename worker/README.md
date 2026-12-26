# 카피박스 파일 Worker (Cloudflare R2)

손님 PDF를 Cloudflare R2에 저장하고, 주문자·주문 기록(`order_files`)에 연결합니다.

- 한 파일 최대 **200MB**. 파일은 브라우저 → R2 로 바로 올라가서(서명 URL) Worker 요청 크기 제한(무료 100MB)에 걸리지 않습니다.
- 저장 경로: `orders/{손님 id}/{주문번호}/{랜덤}-{파일명}` — DB(`schema_batch6.sql`)도 이 규칙과 주문자 일치를 검사합니다.
- 매일 새벽 4시(한국 시간) 파기 예정일이 지난 파일을 R2에서 지우고 기록을 '파기됨'으로 바꿉니다.

## 사장님이 할 일 (한 번만)

1. Cloudflare 가입 → **R2** 켜기 → 버킷 `copybox-files` 만들기 (공개 접근 끔)
2. 버킷 **Settings > CORS policy** 에 아래 붙여 넣기 (사이트에서 바로 올리고 받기 위해)
   ```json
   [
     {
       "AllowedOrigins": ["https://copybox.newdnp.com", "https://youngma2.github.io"],
       "AllowedMethods": ["PUT", "GET"],
       "AllowedHeaders": ["content-type", "content-length"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```
3. R2 **Manage API Tokens** 에서 이 버킷에 *Object Read & Write* 권한 토큰 만들기 → Access Key ID·Secret Access Key 메모
4. 이 폴더에서 배포
   ```bash
   npm install
   npx wrangler login
   # wrangler.toml 의 SUPABASE_URL·SUPABASE_ANON_KEY(공개 키 sb_publishable_…) 를 카피박스 전용 프로젝트 값으로 바꾸기
   npx wrangler secret put R2_ACCOUNT_ID
   npx wrangler secret put R2_ACCESS_KEY_ID
   npx wrangler secret put R2_SECRET_ACCESS_KEY
   npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY   # Supabase 의 비밀 키(sb_secret_…). 파기·메일·3060 연결에 씁니다
   npx wrangler deploy
   ```
5. 나온 Worker 주소(`https://copybox-files.<계정>.workers.dev`)를 사이트 환경변수 `VITE_FILES_API_URL` 에 넣고 다시 배포
6. Supabase SQL Editor 에서 `supabase/schema_batch6.sql` 실행

## 매장 PC(로컬 AI) 시안 연동 · 고객 알림 (8차)

1. Supabase SQL Editor 에서 `supabase/schema_batch8.sql` 실행
2. PC 전용 열쇠 만들기(24자 이상 무작위) → `npx wrangler secret put PC_API_KEY` → 같은 값을 매장 PC 작업홈 설정에 넣기
   (열쇠는 저장소·문서·work-log 어디에도 적지 않습니다)
3. 고객 시안 알림 메일: [Resend](https://resend.com) 가입 → 보내는 도메인 인증 → API 키를 `npx wrangler secret put RESEND_API_KEY`,
   `wrangler.toml` 의 `MAIL_FROM`·`SITE_URL` 고치기. 나중에 알림톡으로 바꾸면 `NOTIFY_CHANNEL = "alimtalk"`.
4. `npx wrangler deploy`

## 3060 연결 형식 맞추기 (9차, 12-19)

1. Supabase SQL Editor 에서 `supabase/schema_batch9.sql` 실행 (8차 다음)
2. `npx wrangler deploy`
   - 작업에 손님번호·이름·연락처가 같이 가고, 시안 그림은 R2 `proofs/{손님 id}/{주문번호}/`에 저장(DB엔 주소만)
   - 확정 PDF는 받지 않음(3060 안에만). 3060 [접수함] → `/pc/jobs/status`
   - 매일 cron이 14일 지난 '안 고른 시안' 그림과 탈퇴 손님 시안 그림도 지움 (3060 정리 규칙과 같음)

PC가 부르는 주소·주문 형식은 `docs/ai-proof-pc-api.md` 에 있습니다.

## DB 백업 알림 (12차, 12-23)

1. Supabase SQL Editor 에서 `supabase/schema_batch12.sql` 실행
2. `npx wrangler secret put OWNER_EMAIL` (사장님 메일) → `npx wrangler deploy`
   - 매일 새벽 4시, DB 백업 성공 기록이 24시간 넘게 없으면 사장님께 메일을 보냅니다. 손님에게는 보내지 않습니다.
   - 백업 프로그램 설치: `tools/db-backup/README.md`

## 주문 사본 (13차, 12-23)

주문이 생기거나 바뀌면 1분 안에 Cloudflare D1에 사본을 하나 더 남깁니다. 주문 DB(Supabase)와 다른 회사라 한쪽이 멈춰도 다른 쪽이 남습니다.
Cloudflare가 멈춰도 주문은 막히지 않고, DB의 보낼 목록에 남아 있다가 다시 갑니다.

1. Supabase SQL Editor 에서 `supabase/schema_batch13.sql` 실행
2. `npx wrangler d1 create copybox-mirror` → 나온 id를 `wrangler.toml` 의 `[[d1_databases]]` 에 넣고 주석 풀기
3. `npx wrangler d1 execute copybox-mirror --remote --file mirror-schema.sql`
4. `npx wrangler deploy`

- **되살리기**: DB를 백업으로 되살린 뒤, 주문을 다시 받기 **전에** 관리자 [백업] 탭 → [빠진 주문 찾기] → [되살리기].
  백업 뒤에 들어온 주문과 바뀐 상태를 넣고, 그 사이 탈퇴한 손님도 다시 탈퇴 처리합니다.
- **보관 기간**: 손님 정보가 든 사본은 5일 뒤 비웁니다(다시 보내기 2일, D1 되돌리기 7일까지 합쳐 최대 14일). 주문번호·금액·결제 상태만 남은 거래 기록은 5년 뒤 지웁니다.
  탈퇴한 손님 것은 다음 1분에 비웁니다.
- 결제 표를 `orders` 밖에 새로 만들면 `copybox_mirror_payload` 에 더해야 합니다.
- 시험: `node scripts/verify-order-mirror.mjs` (로컬 PostgreSQL 필요)

## 월 주문 30건 알림 (14차, 12-23)

1. Supabase SQL Editor 에서 `supabase/schema_batch14.sql` 실행 → `npx wrangler deploy`
   - 매일 새벽 4시에 세어, 한 달 주문이 30건을 넘으면(31건째부터) 사장님(`OWNER_EMAIL`)께 메일을 그달에 한 번 보냅니다. 손님에게는 보내지 않습니다.
   - 관리자 화면에 보이는 주문과 같은 기준(미결제 제외)에서 취소를 뺀 건수, 한국 시간 기준 달입니다.
   - 기준을 바꾸려면 `MONTHLY_ORDER_ALERT` 를 Worker와 `src/lib/order.ts` 두 곳에서 같이 고칩니다.

## 주문·문의 메일 (18차, 12-24)

| 언제 | 받는 사람 | 내용 |
| --- | --- | --- |
| 결제가 확인됨 | 사장님 | 주문번호·품목·금액·링크 (손님 연락처·주소·파일 없음) |
| 결제가 확인됨 | 손님 | 주문 내용·금액·취소 기준, 맨 아래 사업자 정보 |
| 손님이 문의 글을 씀 | 사장님 | 주문번호·링크 (문의 내용 없음) |
| 사장님이 답글을 씀 | 손님 | 답글이 달렸다는 안내·링크 |
| 손님이 [메일로 주문번호 받기]를 누름 | 그 메일로 주문한 손님 | 최근 주문번호 10건까지와 링크 (30차) |

1. Supabase SQL Editor 에서 `supabase/schema_batch18.sql` 실행. 손님 메일의 주문 링크는 `schema_batch30.sql` 까지 실행해야 나갑니다
2. `RESEND_API_KEY`·`OWNER_EMAIL`·`MAIL_FROM`·`SITE_URL` 이 들어 있는지 확인
3. 출시할 때 `wrangler.toml` 의 `AUTO_MAIL` 을 `"on"` 으로 바꾸고 `npx wrangler deploy` (그 전에는 한 통도 안 나갑니다)
4. 같은 때 개인정보 처리방침의 메일 발송 회사 칸을 켜기: `src/config/privacy.ts` 의 `MAIL_ON` 을 `true` 로

- 결제창을 닫고 떠난 주문에는 메일이 안 갑니다. 토스에서 승인된 주문만 접수 메일이 나갑니다.
- 글은 2분 기다렸다 보내고, 같은 주문은 10분에 한 통까지만 갑니다. 메일이 가기 전에 답했거나 [확인함]을 누른 문의는 안 보냅니다.
- 실패하면 5번까지 다시 보내고, 하루 넘은 것은 버립니다. 문의는 관리자 화면 [답변 대기]에 그대로 남습니다.
- 시험: `node scripts/verify-order-mail.mjs` (로컬 PostgreSQL 필요)

## 토스 결제 승인·취소 (45차, 12-26)

카드 번호는 토스 결제창에서만 받습니다. Worker 는 토스가 준 결제 열쇠로 승인·조회·취소만 합니다.

1. Supabase SQL Editor 에서 `supabase/schema_batch45.sql` 실행 (44차 다음, Worker·홈페이지 배포보다 먼저)
2. 토스페이먼츠 개발자센터의 **시크릿 키**를 비밀값으로만 넣기: `npx wrangler secret put TOSS_SECRET_KEY` → `npx wrangler deploy`
   - 홈페이지의 `VITE_TOSS_CLIENT_KEY` 와 **짝이 맞는** 키여야 합니다. 시험 키(`test_`)끼리 먼저 확인하고, 실제 키(`live_`)는 손님에게 열 때 둘 다 함께 바꿉니다
   - 홈페이지에 들어 있는 토스 샘플 키로는 승인되지 않습니다. 개발자센터에서 받은 우리 시험 키를 씁니다
3. 시험 키로 주문 하나를 결제 → 관리자 화면에 [결제 완료]로 보이는지 → 취소 → 토스 상점관리자에서 취소됐는지 확인

| 주소 | 하는 일 |
|---|---|
| `/pay/confirm` | 금액을 DB와 맞춰 보고 승인. 같은 결제를 여러 번 보내도 한 번만 |
| `/orders/cancel` | 주문을 먼저 취소로 바꾸고 전액 환불. 언제 취소할 수 있는지는 DB(44차)가 정함 |

- 토스가 답하지 않으면 실패라고 하지 않고 1분 예약이 다시 묻습니다(실패할수록 뜸하게, 최대 6시간). 다섯 번째에도 안 되면 `OWNER_EMAIL` 로 메일 한 통이 갑니다.
- 기록은 `order_payments` 표에 남고 사장님만 봅니다. 환불 금액을 정하는 곳은 `src/payment.ts` 의 `settleRefund` 하나입니다.
- 시험: `node scripts/verify-toss-approve.mjs` (로컬 PostgreSQL 필요, 토스에는 접속하지 않음)

## [찾으러 오세요] 문자 (31차, 12-25)

방문 수령 주문이 완성되면 사장님이 관리 화면에서 [문자 보내기] → 받는 번호·문구 확인 → [보내기]를 눌러 한 통씩 보냅니다. 손님에게 저절로 나가는 문자는 없습니다.

1. NHN Cloud 콘솔에서 SMS 상품을 켜고, 발신번호 `031-975-2782` 가 **승인**됐는지 확인
2. Supabase SQL Editor 에서 `supabase/schema_batch31.sql` 실행
3. 콘솔의 앱키·시크릿 키를 비밀값으로만 넣기 (저장소·문서·채팅에 적지 않습니다)
   ```bash
   npx wrangler secret put NHN_SMS_APP_KEY
   npx wrangler secret put NHN_SMS_SECRET_KEY
   ```
4. `wrangler.toml` 의 `READY_SMS` 를 `"on"` 으로 바꾸고 `npx wrangler deploy`. 같은 때 `src/config/privacy.ts` 의 `SMS_ON` 을 `true` 로
5. 사장님 폰 번호로 시험 주문을 만들어 한 통 받아 보고, 기록이 '성공'으로 바뀌는지 확인

- 열쇠가 없거나 꺼져 있으면 [문자 보내기]가 보이지 않고, [문자 앱 열기]·[문구 복사]로 보냅니다.
- 보내는 번호는 팩스 번호라 문자 끝에 발신 전용 안내가 늘 붙고, 안내가 빠진 문구는 Worker 가 거절합니다.
- 링크와 안내가 들어가 늘 긴 문자(LMS, 2,000바이트까지)로 나갑니다.
- 문구(캐비닛 비밀번호·주문 링크)와 받는 번호는 우리 DB·로그에 남기지 않습니다. NHN Cloud 발송 내역에는 남습니다.
- NHN 이 답하지 않으면 '나갔는지 확인 안 됨'으로 남기고 다시 보내지 않습니다.
- 시험: `node scripts/verify-ready-sms.mjs` (로컬 PostgreSQL 필요, 진짜 문자는 나가지 않음)

## QR로 파일 받기 (12-25)

명함 칸의 [QR로 받기]와 3060의 [QR로 받기]가 함께 씁니다. 파일은 비공개 R2 `drop/` 아래에 잠깐만 있고, 받은 쪽이 가져가면 바로 지웁니다.
3060이 꺼져 있어도 홈페이지 QR은 됩니다. Supabase 에는 실행할 SQL이 없습니다.

1. `npx wrangler d1 create copybox-drop` → 나온 id를 `wrangler.toml` 의 `DROP_DB` 칸에 넣고 주석 풀기
2. `npx wrangler d1 execute copybox-drop --remote --file drop-schema.sql`
3. 3060도 쓰려면 `npx wrangler secret put DROP_PC_KEY` (24자 이상 무작위, `PC_API_KEY` 와 다른 값) → 같은 값을 3060 [QR 연결 설정]에 넣기
4. `npx wrangler deploy`

- 사이트는 `VITE_FILES_API_URL` 이 있어야 실제로 받습니다. 없으면 QR과 휴대폰 화면만 보입니다.
- 못 가져간 파일은 1분 예약이 지웁니다: 홈페이지 QR은 닫거나 끝난 지 한 시간 뒤, 3060 QR은 연 지 3일 뒤.
- 사진 명함은 거꾸로 PC가 올리고 휴대폰이 받습니다(`/drop/give/*`). PC에서 창을 닫으면 바로, 닫지 않아도 15분 뒤 1분 예약이 지웁니다. 새로 만들 표는 없습니다.
- 한 접속 주소에서 QR은 한 시간에 30번, 파일은 하루 300MB, 모두 합쳐 하루 2GB까지입니다(`drop.ts` 의 `LIMIT`). 접속 주소는 알아볼 수 없게 바꿔 세고 이틀 뒤 지웁니다.
- 3060이 부르는 형식: `docs/qr-drop-api.md` · 시험: `node scripts/verify-qr-drop.cjs` (Cloudflare 계정 없이 로컬에서)

## AI 로고 그림 (12-25)

미리 뽑아 고른 로고 그림은 깃허브에 넣지 않고 R2 `logo-library/` 아래에만 둡니다. Worker 가 `GET /logo-library/{id}.png` 와 `GET /logo-library/list.json` 으로 내줍니다. 이 폴더 말고는 주소만으로 볼 수 없습니다.
한 장 약 10KB, 900장이면 약 9MB라 R2 무료 범위 안입니다.

1. 고른 그림만 한 폴더에 모읍니다(`python3 scripts/import-logos.py 받은그림폴더 고른폴더`, 뺄 그림은 지우기).
2. 그 폴더에서 목록 만들기: `ls *.png | sed 's/\.png$//' | jq -R . | jq -s . > list.json`
   앞에 적은 그림이 먼저 추천되므로, 기록이 쌓이기 전에 앞에 보일 좋은 그림의 id를 맨 위로 옮깁니다.
3. 올리기(그림 먼저, 목록은 마지막): `for f in *.png list.json; do npx wrangler r2 object put "copybox-files/logo-library/$f" --file "$f" --remote; done`

4. 많이 고른 그림이 앞에 오게 세기: QR 의 D1 을 만든 뒤 `npx wrangler d1 execute copybox-drop --remote --file logo-schema.sql` (안 하면 추천은 목록 차례대로)

- 명함 템플릿도 같은 표에 `template-이름`으로 셉니다(`logo-picks.ts`의 `TEMPLATES`). 템플릿을 더하면 그 목록에도 넣습니다.
- 업종·그림 번호별로 본 수, 고른 수, 주문한 수만 셉니다. 손님 정보는 없고, 한 접속 주소는 그림마다 하루 한 번만 셉니다.
- 그림 하나를 빼려면 `list.json` 에서 id만 지우고 다시 올립니다. 5분 안에 바뀝니다.
- 시험: `node scripts/verify-logo-library.mjs`, `node scripts/verify-logo-rank.cjs`

## 백업

- 관리자 화면 **[백업] 탭**: 주문 내역 CSV(엑셀)·전체 JSON(보관용), 기간별 손님 파일 받기(‘주문번호_파일명’)
- 버킷 통째로 받으려면 `rclone`(S3 호환)으로 `rclone copy r2:copybox-files ./copybox-backup` 처럼 받을 수 있습니다.
- 손님에게 ‘출고·배송 완료 4개월 뒤 원본 파기’로 안내하고 있으니, 받은 사본도 파기 예정일에 함께 지워 주세요.

## 주문 파일 보관 — 3060·NAS (36·37차, 12-25)

끝난 주문의 파일은 3060과 NAS에 보관하고 R2에서는 지웁니다. 형식과 규칙은 `docs/order-file-vault-api.md`.

1. Supabase SQL Editor 에서 `supabase/schema_batch36.sql`, `schema_batch37.sql` 순서로 실행 (Worker 배포보다 **먼저**)
2. `npx wrangler deploy`
3. 3060 쪽이 준비되면 시험 주문 하나로: 받아 두기 → 이틀 뒤 R2에서 사라짐 → [받기]로 다시 열림 → 탈퇴 뒤 3060·NAS에서 주문 파일·시안·손님 폴더가 사라짐

- 3060이 보고하기 전에는 R2에서 아무것도 지우지 않습니다(보관 기간이 끝난 파일은 지금처럼 지움).
- 시험: `node scripts/verify-file-vault.mjs` (로컬 PostgreSQL 필요)
