# 3060(로컬 AI) ↔ 카피박스 명함 시안 연결 API

카피박스 쪽 주소와 주고받는 모양입니다. 3060이 정한 형식(work-log `03_3060_로컬AI/카피박스_작업형식.md`, 3060 0.16.91)에 맞췄습니다.
근거: work-log `06_카피박스/2026-12-18_3060연결_질문답변.md`, `03_3060_로컬AI/2026-12-18_카피박스연결_계획.md`.
코드: `worker/src/index.ts`(주소) · `worker/src/pc-format.ts`(모양 바꾸기) · `supabase/schema_batch8.sql`·`schema_batch9.sql`(DB).

## 바뀐 점 (12-19, 영민님 "진행")

1. 작업에 **손님번호(`customer.id` = customers.id)·주문자 이름·연락처**가 같이 갑니다 → 3060 손님 폴더·장부를 손님번호로 맞춤.
2. **확정 PDF는 카피박스에 올리지 않습니다** (12-18 결정: 확정 파일은 3060 안에만). 예전 `print-upload-url`·`print-complete`는 없앴습니다(410).
   확정이 끝나면 확정 그림(워터마크) 한 장만 `type: "ready"`로 올리고, 영민님이 3060에서 [접수함]을 누르면 `/pc/jobs/status`로 상태만 보냅니다.
3. **시안 그림은 R2에 저장, DB엔 주소만** (예전엔 DB 안에 data URL). 3060은 예전처럼 data URL로 올리면 Worker가 R2에 넣습니다.
4. **14일 정리** — 3060(0.16.92)과 같은 규칙: 손님이 고르지 않은 시안 그림은 그 주문의 마지막 시안 활동 14일 뒤 R2에서 지움.
   고른 시안·확정 그림은 출고·배송 완료 4개월 뒤, 파일 보관에 동의했으면 마지막 주문 3년 뒤 지움. 탈퇴하면 모두 바로 지움.

## 정해진 것 (영민님)

- 고객은 **[자동 시안] / [직접 만들기]** 중 하나(12-10). [직접 만들기]는 **손님이 직접 만든다**는 뜻(우리 쪽 디자이너 없음, 12-23). 편집 화면이 생기기 전까지는 원하는 색·정렬·방향을 글로 적음 → 힌트로 바꿔 보내고 원문은 `note`.
- 시안은 **주문당 총 3회**, 받을 때마다 1회. 사장님 [다시 만들기]는 차감 없음.
- PC가 올린 시안은 **사장님 확인 전엔 고객에게 안 보임** → [확인 · 고객에게 보내기] 뒤 공개.
- **고객에게 인쇄 파일을 주지 않음**(12-18). 고객은 워터마크 그림만 봄.
- 3060은 포트를 열지 않고 **밖으로만** 부름. 영업시간 10초 간격 추천.

## 인증

모든 요청: `POST`, `Content-Type: application/json`, 헤더 `X-PC-Key: <3060 전용 열쇠>`.
열쇠는 Worker 비밀값 `PC_API_KEY`(24자 이상 무작위)와 3060 설정 칸에만 둡니다(출시 때 영민님이 직접 넣음). 저장소·문서·work-log에 적지 않습니다.
401 = 열쇠 틀림, 503 = 서버에 열쇠가 아직 없음. 주소 앞부분: 파일 Worker 주소 (예: `https://copybox-files.<계정>.workers.dev`).

| 주소 | 보내는 것 | 받는 것 |
|---|---|---|
| `POST /pc/jobs/next` | `{"pc":"3060"}` · 연결 시험은 `{"pc":"3060","peek":true}` | `{"job": {...} 또는 null}` |
| `POST /pc/jobs/previews` | 아래 '올리는 것' | `{"ok":true,"count":N}` |
| `POST /pc/jobs/card-image?job_id=…&side=front` | PNG 본문 | `{"ok":true}` |
| `POST /pc/jobs/fail` | `{"job_id","order_number","reason","code"}` | `{"ok":true}` |
| `POST /pc/jobs/status` | `{"order_number","status":"received"}` | `{"ok":true}` |
| `POST /pc/jobs/progress` | 아래 '3-1. 진행 상태' | `{"ok":true}` |

## 1. 새 작업 가져가기 — `POST /pc/jobs/next`

- 작업이 없으면 `{"job": null}`. 가져간 작업은 15분 안에 끝내야 하고, 넘기면 다시 대기(3번 넘기면 '실패'). 같은 작업을 두 번 안 줌(DB 잠금).
- `peek: true`면 가져가지 않고 `{"job": {"job_id","type","order_number"} 또는 null, "peek": true, "queued": N}`.
  peek도 관리자 화면 'PC 연결됨' 시각을 갱신합니다.

### 시안 만들기 (`type: "previews"`)

```json
{"job": {
  "job_id": "uuid", "type": "previews", "order_number": "CB-261219-123456",
  "customer": {"id": "customers.id(uuid)", "name": "주문자 이름", "phone": "01012345678"},
  "logo_url": "10분짜리 https 주소 또는 null (png/jpg 5MB 이하 로고만)",
  "hint": {"industry": "cafe|travel|beauty|clinic|food|academy|office|build|''", "industry_text": "손님이 적은 업종(40자)",
           "moods": ["warm|luxury|clean|bold|cute|trust|nature" 최대 2], "mood_text": "분위기 설명(200자까지)", "color": "''|brown|blue|green|red|black|yellow",
           "orient": "landscape|portrait", "sides": 1, "items": ["logo","en","back"], "group": "''|left|center|right",
           "count": 4, "ai_background": true},
  "round": 1, "mode": "auto|manual", "note": "직접 만들기 원문·다시 받기 메모 또는 null",
  "attempt": 1,
  "card": {"size": "standard|mini", "w": 90, "h": 50, "paper": "snow250", "print": "single4|double4", "qty": 200},
  "back_url": "10분짜리 https 주소 또는 null (손님이 고른 추천 뒷면, PNG·JPG 5MB 이하)",
  "files": [{"role": "logo|sample|body|back", "name": "logo.ai", "url": "10분짜리 주소"}],
  "file_use": "edit 또는 null", "fields": {"name": "file_use 가 edit 일 때만"},
  "photo_base": "white|printed|paper|unknown 또는 null"
}}
```

- `file_use: "edit"`(12-25): 손님이 올린 완성된 명함 파일(`files` 의 `role: "body"`)의 디자인은 그대로 두고 `fields` 의 정보만 바꿔 달라는 주문. 이때만 시안 단계에 진짜 정보가 감. **3060은 아직 안 읽음** — 홈페이지를 열기 전에 확인.
- `photo_base`(12-25): 지금 쓰는 명함 사진(`role: "sample"`)의 바탕. white 흰 바탕 · printed 색을 인쇄함 · paper 종이 색 · unknown 모름. 색지는 팔지 않아 색은 인쇄로 맞춤.

- 시안 단계엔 **명함에 찍을 진짜 글자(fields)는 안 감** → 3060이 가짜 정보로 그림. `customer`는 폴더·장부용.
- `hint`는 손님 입력(업종 글·분위기 5종·직접 만들기 원문)에서 카피박스가 골라 채움. 못 고르면 `''`.
  분위기: 깔끔→clean, 차분·신뢰→trust, 따뜻·친근→warm, 고급·모던→luxury, 화려·개성→bold(12-26, 3060 0.16.112부터). 손님이 고른 분위기가 늘 첫 번째(3060은 첫 번째로 배치·글꼴을 정함). `mood_text`는 고른 분위기의 이름과 화면 설명, 직접 적었으면 적은 그대로, 안 골랐으면 `''`.
  색은 이름(`color`)으로만 보내고 `hint.cmyk`는 보내지 않음. 나중에 CMYK 숫자를 보내게 되면 네 색의 합을 240% 이하로 맞춤(3060은 이 칸의 합계를 보지 않음).
- `logo_url` 그림의 바탕이 투명하면 흰색은 이미 정해진 것입니다. 안쪽에 갇힌 흰색은 손님이 화면에서 [흰색 비우기]·[그대로 두기]를 골라 그 모습으로 저장했으므로, PC가 흰색을 더 지우거나 비운 곳을 흰색으로 메우지 않습니다.
- `card`·`files`·`mode`·`note`·`attempt`는 덧붙임 칸(3060이 안 읽으면 버려도 됨). `files`엔 손님이 올린 원본 ai·pdf·svg 로고(그림으로 바꾼 PNG가 먼저, 원본이 다음)와 기존 명함 사진도 있음.

- `back_url`(12-25 새 칸, 3060이 아직 안 읽음): 손님이 화면에서 보고 고른 뒷면. **있으면 뒷면을 새로 만들지 말고 이 그림을 뒷면 전체에 그대로** 씀.
  크기는 작업 크기(재단 + 사방 1mm, 92×52 또는 88×54mm, 세로 명함은 반대) 600dpi, 색은 RGB라 인쇄 파일에서는 CMYK로 바꿔야 함. 시안(`previews`)과 확정(`confirm`) 작업에 모두 실림. null이면 지금처럼 3060이 뒷면을 고름.

### 확정 (`type: "confirm"`) — 손님이 고른 시안을 진짜 정보로

```json
{"job": {
  "job_id": "uuid", "type": "confirm", "order_number": "…",
  "customer": {"id": "…", "name": "…", "phone": "…"},
  "draft": "1:3",
  "chosen": {"version": 1, "variant": 3},
  "fields": {"name","title","company","phone","mobile","email","address","name_en","title_en","extra"},
  "keep": ["fields에 넣은 칸 전부"],
  "attempt": 1, "card": {…}
}}
```

- `draft`는 3060이 previews 때 준 번호 그대로. 빈 칸은 `fields`에 없음(= 명함에서 빠짐). 추가 연락처(팩스·두 번째 전화)는 `extra`에 `F 02-… · T 02-…`.
- 손님이 주문서에서 진짜 정보를 이미 다 넣었으므로 `keep`은 넣은 칸 전부입니다.
- 3060은 PDF 두 개(시안용·인쇄소 접수용)를 **3060 안에만** 만들고, 확정 그림 한 장을 `type: "ready"`로 올리면 작업이 끝납니다.
- `redraw`(진짜 정보로 다시 그려 손님에게 먼저 보여 주기)는 아직 카피박스가 보내지 않습니다 → 손님 화면 디자인 때 같이 정함.

## 2. 그림 올리기 — `POST /pc/jobs/previews`

```json
{"job_id": "…", "order_number": "…", "type": "previews|ready", "round": 1,
 "drafts": [{"draft": "1:3", "no": 3, "layout": "가운데 · …", "safe": true,
             "front": "data:image/jpeg;base64,…", "back": "… 또는 null",
             "marks": [{"text","x","y","w","h","k"}], "back_marks": […]}],
 "fake": {"칸": "가짜 글자"}, "labels": {"칸": "한국어 이름"}, "sides": 2, "orient": "landscape", "w": 90, "h": 50,
 "left": [], "left_labels": []}
```

- `previews`: 1~12장. 그림은 JPG·PNG·WEBP data URL, **한 장 600KB 이하**(긴 쪽 800px·450KB 권장). 워터마크 그림만.
  → Worker가 R2 `proofs/{손님 id}/{주문번호}/`에 저장, DB엔 주소와 시안 정보(draft·marks·fake·labels 등)만 → 주문은 '사장님 확인 중'.
  그사이 고객이 확정했으면 작업은 '취소'되고 `count: 0`(올린 그림은 지움).
- `ready`: 확정 작업 끝. **고른 시안 한 장만**(진짜 정보 넣은 워터마크 그림). `left`가 비어 있어야 함(가짜 칸 남으면 400).
  → 관리자 화면에 "확정 파일은 3060 '손님 주문'에서 받기", 손님 화면에 확정 그림.
- 모르는 칸은 버립니다. 색을 줄였을 때 붙는 `ink`(picked·printed·limit, 3060 0.16.119부터)가 있어도 그대로 받고 저장하지 않습니다. 카피박스는 `hint.cmyk`를 보내지 않습니다.
- `redrawn`은 아직 받지 않음(400). PDF·배경 원본은 어떤 주소로도 받지 않습니다.

## 2-1. 사진 명함용 앞면 그림 — `POST /pc/jobs/card-image?job_id=…&side=front`

- 확정 작업(`confirm`)에서 `ready`보다 먼저, 한 번만. 본문은 PNG 그대로(JSON 아님), 긴 쪽 800픽셀, 4MB 이하, 재단선대로 자른 네모, 워터마크 없음. 양면 명함도 앞면만.
- R2 `proofs/{손님 id}/{주문번호}/card-….png`에 두고 위치는 DB `card_pictures`(39차)에만 적습니다. 같은 작업이나 다시 확정한 작업이 또 올리면 전 그림을 지웁니다.
- **결제하고 배송 완료 뒤 후기를 남긴 본인**만 `POST /card-picture`로 받습니다. 그 전에는 위치를 어디에도 내보내지 않습니다.
- 가장 나중 확정 작업이 `ready`로 끝났고 그 작업의 그림일 때만 씁니다. 그래서 `ready`의 `card_images`는 받아도 따로 저장하지 않습니다.
- 못 올렸으면 그냥 `ready`를 보내면 됩니다. 그 손님에게는 사진 명함을 준다고 하지 않습니다.
- 409 = 가져간 확정 작업이 아님, 400 = 그림 모양이 다름(이유는 `error`). 그림은 확정한 시안과 같은 날 지웁니다.

## 3. 실패 — `POST /pc/jobs/fail`

`{"job_id": "…", "order_number": "…", "reason": "한 줄 사유"}` → 3번까지 다시 대기, 그 뒤 '실패'(관리자 화면에 사유).

**용지와 시안이 안 맞을 때** — 확정(`confirm`) 작업에서 `"code": "paper"`를 같이 보냅니다. `code`가 없으면 보통 실패로 봐서 세 번 되풀이합니다.
- 다시 시키지 않고 확정을 풀어, 손님 화면에 "시안을 다시 골라 주세요."를 보이고 시안 횟수 1회를 돌려줍니다(DB 43차). 답: `{"ok":true,"repick":true}`.
- 손님은 이미 받은 다른 시안을 고르거나 새로 받습니다. 새로 고르면 `confirm` 작업이 다시 갑니다. 안 맞은 시안은 다시 못 고릅니다.
- 이유(`reason`)는 관리자 화면에만 보입니다. 이미 인쇄를 시작한 주문이면 보통 실패로 봅니다.
- 3060이 모르는 용지면 `"code": "paper_unknown"`. 다른 시안을 골라도 풀리지 않으므로 되풀이하지 않고 바로 멈춥니다. 손님 화면과 시안 횟수는 그대로이고, 관리자 화면에 이유가 보입니다. 답: `{"ok":true}`.
- `card.paper`는 `previews`·`confirm` 작업에 늘 같은 값으로 갑니다. 명함은 용지를 골라야 주문이 되고, 주문한 뒤에는 손님이 용지를 바꿀 수 없습니다.

## 3-1. 진행 상태 — `POST /pc/jobs/progress`

시안(`previews`)을 만드는 동안 단계가 바뀔 때와 장이 넘어갈 때 보냅니다. 손님 화면의 게이지와 문구에 씁니다.

`{"job_id": "…", "order_number": "CB-…", "seq": 4, "step": "received|wait|plan|draw|finish", "n": 2, "total": 3, "eta_sec": 20}`

- 작업마다 마지막 것 하나만 남습니다(DB 43차). `seq`가 저장한 것보다 작거나 같은 것, 가져간 작업이 아닌 것, 끝난 뒤 온 것은 버리고 똑같이 `{"ok":true}`로 답합니다.
- 작업을 다시 가져가면 지난 상태를 비우므로 `seq`를 1부터 다시 세도 됩니다.
- `n`·`total`은 `draw`·`finish`에서만, `eta_sec`은 모르면 null. 다른 칸은 버립니다. 400 = 모양이 다름.
- 손님에게는 단계·숫자와 앞에 기다리는 사람 수만 보입니다(`copybox_proof_progress`). 문구와 시간은 `src/config/proof-progress.ts`.

## 4. 접수함 — `POST /pc/jobs/status`

`{"order_number": "…", "status": "received"}` — 영민님이 3060에서 [접수함](인쇄소 접수)을 누를 때.
손님이 확정한 주문만 받음. 여러 번 보내도 처음 시각만 남김. 관리자 화면에 '인쇄소 접수함 · 시각'.

## 3060 쪽 순서 (예)

```
영업시간 10초마다 (끊기면 10초→1분→5분):
  job = POST /pc/jobs/next
  없으면 쉼
  previews → 가짜 정보 시안 → 워터마크 JPG(긴 쪽 800px) → POST /pc/jobs/previews (type previews)
  confirm  → draft를 fields로 다시 그림 → 시안용·인쇄소 접수용 PDF는 3060 안에 → 확정 그림 → POST /pc/jobs/previews (type ready)
  오류     → POST /pc/jobs/fail
영민님 [접수함] → POST /pc/jobs/status
```

## 보관·정리 (카피박스 쪽)

| 무엇 | 어디 | 언제 지움 |
|---|---|---|
| 손님·주문·시안 정보(json) | Supabase DB (원본) | 탈퇴 때 개인정보 지움 |
| 안 고른 시안 그림 | R2 | 그 주문 마지막 시안 활동 14일 뒤 (3060과 같음) |
| 고른 시안·확정 그림 | R2 | 출고·배송 완료 4개월 뒤. 파일 보관에 동의했으면 마지막 주문 3년 뒤. 탈퇴 때는 바로 |
| 시안·확정 PDF·배경 원본, 손님 폴더 | 3060·NAS | 카피박스가 `/pc/files/next` 의 `purge_*` 로 알리면 지움 ([형식](order-file-vault-api.md)) |

## 고객 알림 (카피박스 쪽, PC와 무관)

사장님이 관리 화면에서 [확인 · 고객에게 보내기]를 누를 때만 고객에게 알림이 갑니다. 처음엔 메일, 나중에 카카오 알림톡
(Worker `NOTIFY_CHANNEL`). 링크는 `…/#/o?k=열쇠`(그 주문만 열리는 주소) 로, 누르면 그 주문의 시안 고르기 화면이 바로 열립니다.

## 로고 그림 — 미리 뽑아 두기 (12-25, 작업 API 없음)

영민님 결정(12-25): 로고 그림은 손님이 기다리는 동안 그리지 않습니다. 3060이 Z-Image Turbo로 업종별 그림을 **미리 뽑아 두고**, 잘 나온 것만 골라 파일 보관함(R2 `logo-library/`)에 넣습니다. 그림은 깃허브에 올리지 않습니다. 손님은 바로 보고, 3060이 꺼져 있어도 됩니다. 상호 글씨·글꼴·색·배치는 앱이 넣습니다.

- 목록과 부탁 내용: work-log `06_카피박스/로고그림/`. 문장은 `src/config/logo-prompts.ts`에서만 고치고 `node scripts/make-logo-list.mjs 저장할파일.json`으로 다시 만듭니다.
- 받은 그림 넣기: `python3 scripts/import-logos.py 받은그림폴더 저장할폴더` → 고른 것만 R2에 올립니다([worker/README.md](../worker/README.md) 'AI 로고 그림').
- `type: "logo"` 작업과 `/pc/jobs/logos`는 만들지 않습니다.

## 로고 보정 (`type: "logo_fix"`) — 형식만 정함, 아직 연결 전 (12-25)

손님이 올린 로고가 인쇄하기에 작으면(여백을 뺀 긴 쪽 약 355px 미만) 카피박스가 "보정을 할까요?"라고 묻고, [보정해 보기]를 누르면 3060에 부탁합니다(영민님 결정 12-25). 결과는 원래 로고와 나란히 보여 주고 손님이 고릅니다. 화면은 `src/products/card/LogoEnhance.tsx`.

### 작업 — `POST /pc/jobs/next`가 돌려주는 것

```json
{"job": {"job_id": "uuid", "type": "logo_fix", "image_url": "10분짜리 https 주소 (PNG·JPG, 5MB 이하)"}}
```

- 주문 전 작업이라 `order_number`와 `customer`가 없습니다. 여백은 앱이 미리 잘라 보냅니다(긴 쪽이 대개 400px 아래).
- 손님이 화면에서 기다리므로 시안·확정 작업보다 **먼저** 줍니다. 되도록 30초 안에, 앱은 90초까지 기다립니다.

### 그림 올리기: `POST /pc/jobs/logo-file?job_id=uuid&part=image` (그다음 `part=clean`)
본문은 PNG 파일 그대로(`Content-Type: image/png`, base64 아님), 하나에 5MB까지. 열쇠는 다른 `/pc/*`와 같은 헤더. `clean`이 없으면 안 올립니다.

### 끝내기: `POST /pc/jobs/logo-fixed`
```json
{
  "job_id": "uuid", "type": "logo_fix",
  "lines": [
    {"no": 1, "x": 0.12, "y": 0.80, "w": 0.76, "h": 0.07, "area": [0.11, 0.79, 0.78, 0.09],
     "px": 9, "color": "#1b2b5e", "text": "", "clear": false, "can_type": true, "why": "", "advice": ""}
  ]
}
```
- `/pc/jobs/next`에 `"only": ["logo_fix"]`이 있으면 그 종류만 줍니다(시안을 만드는 중에도 보정은 받게).
- 그림을 따로 받는 것은 큰 base64를 Worker가 풀다가 계산 시간 한도에 걸리지 않게 하기 위해서입니다(3060과 맞춤 12-25).
- 3060은 받은 로고와 결과를 하루 뒤 모두 지웁니다. 손님이 고른 로고는 주문 파일로 다시 갑니다.
- 가로·세로를 똑같이 4배. 긴 쪽이 2400px을 넘으면 2400px로. PNG 한 장, 5MB 이하. 자르거나 여백을 더하지 않습니다.
- **글자·그림의 모양과 색은 그대로.** 새로 그리는 AI(FLUX) 말고 확대 전용 AI(Real-ESRGAN 등)를 쓰고 얼굴 보정은 끕니다. 투명한 곳은 투명하게 두고 흰색을 지우지 않습니다.
- 앱이 원래 크기로 줄여 비교해서(`sameShape`) 비율이나 모양이 다르면 손님에게 보이지 않습니다.
- 실패는 지금처럼 `POST /pc/jobs/fail`.

`clean`과 `lines`는 뭉개진 글자를 위한 것입니다. 로고에 글이 없으면 둘 다 빼도 됩니다. **잘 보이는 글은 그대로 두고, 안 보이는 글만 앱이 진짜 글꼴로 다시 넣습니다. 그래도 안 맞으면 손님이 그 자리를 눌러 직접 입력합니다**(영민님 12-25).

| 칸 | 뜻 |
|---|---|
| `clean` | `image`와 가로세로가 똑같은 PNG. 글씨만 지우고 그 자리는 둘레 색(투명하면 투명)으로 채운 그림. 5MB 이하 |
| `x` `y` `w` `h` | 글줄의 왼쪽·위·너비·높이. 그림 전체를 1로 본 비율. 글씨에 딱 맞게, 줄끼리 겹치지 않게. 한 줄에 하나씩(한 줄 40자까지) |
| `color` | 글씨 색 `#rrggbb`. 흐려진 색이 아니라 원래 색으로 보이는 것 |
| `area` | `clean`에서 오려 넣을 자리 `[x, y, w, h]`. 글씨를 다 덮고 줄끼리 겹치지 않게. 없으면 앱이 글줄 둘레를 잡음 |
| `text` | 읽은 글자. **자신이 없으면 빈칸**(짐작해서 적지 않기) |
| `clear` | 글자가 잘 보이면 `true`, 뭉개져 알아보기 어려우면 `false` |
| `can_type` | 글꼴로 다시 넣을 수 있으면 `true`. 휘거나 기울거나 그림과 붙은 글이면 `false` |

- 글꼴은 앱이 원래 글자 모양과 견줘 고르므로 보내지 않습니다. 손님이 입력한 글자도 3060으로 보내지 않습니다.
- 앱은 `clear: false`이고 `text`가 있는 줄만 저절로 다시 넣고, `text`가 빈칸이면 원래 글자를 그대로 두고 손님에게 [입력하기]를 보여 줍니다(`src/lib/logo-letters.ts`, 화면 `src/products/card/LogoLetters.tsx`).

### 카피박스가 연결할 때 만들 것

- Worker: 손님용 `POST /logo/fix`(PNG 올리기 → `{"id"}`)와 `POST /logo/fix-result`(`{"id"}` → `{"status": "waiting|done|failed|off", "image", "clean", "lines"}`), PC용 `/pc/jobs/logo-file`·`/pc/jobs/logo-fixed`. 앱의 `requestLogoEnhance`·`getLogoEnhance`와 같은 모양입니다.
- DB: `ai_proof_jobs.order_id`는 비울 수 없으므로 작업 표를 따로 둡니다. 그림은 R2에 두고 하루 뒤 지웁니다. 화면에는 보정 횟수를 보이지 않으므로(영민님 12-25), 로그인(익명 포함) 손님마다 하루 횟수와 전체 대기 수를 **서버에서** 조용히 제한합니다(넘으면 `off`). 결과를 못 준 것은 세지 않습니다. `off`는 3060이 10분 넘게 묻지 않았거나 영업시간이 아닐 때입니다. 주문 전에 로고가 매장으로 오므로 개인정보 처리방침에 "보내신 지 하루 뒤까지"로 적어 두었습니다(`src/components/PrivacyPolicy.tsx`). 카피박스(R2)와 3060 모두 하루 안에 지우고, NAS·백업·기록에 남기지 않습니다. 손님이 고른 로고는 주문할 때 주문 파일로 다시 갑니다.

