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
   고른 시안·확정 그림은 남김(다시 주문 원본). 사장님 [보관] 체크한 시안은 안 지움. 탈퇴하면 [보관] 빼고 다 지움.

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
| `POST /pc/jobs/fail` | `{"job_id","order_number","reason"}` | `{"ok":true}` |
| `POST /pc/jobs/status` | `{"order_number","status":"received"}` | `{"ok":true}` |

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
           "moods": ["warm|luxury|clean|cute|trust|nature" 최대 2], "color": "''|brown|blue|green|red|black|yellow",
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
  분위기: 깔끔→clean, 차분·신뢰→trust, 따뜻·친근→warm, 고급·모던→luxury, 화려·개성→cute.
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
- `redrawn`은 아직 받지 않음(400). PDF·배경 원본은 어떤 주소로도 받지 않습니다.

## 3. 실패 — `POST /pc/jobs/fail`

`{"job_id": "…", "order_number": "…", "reason": "한 줄 사유"}` → 3번까지 다시 대기, 그 뒤 '실패'(관리자 화면에 사유).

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
| 고른 시안·확정 그림 | R2 | 남김(다시 주문 원본). 탈퇴 때 지움, [보관] 체크면 남김 |
| 확정 PDF·배경 원본 | 3060·NAS·드롭박스만 | 카피박스엔 없음 |

## 고객 알림 (카피박스 쪽, PC와 무관)

사장님이 관리 화면에서 [확인 · 고객에게 보내기]를 누를 때만 고객에게 알림이 갑니다. 처음엔 메일, 나중에 카카오 알림톡
(Worker `NOTIFY_CHANNEL`). 링크는 `…/#/o?k=열쇠`(그 주문만 열리는 주소) 로, 누르면 그 주문의 시안 고르기 화면이 바로 열립니다.

## 로고 그림 (`type: "logo"`) — 형식만 정함, 아직 연결 전 (12-25)

손님이 [로고 만들기]에서 [AI가 그린 로고 보기]를 누르면 3060이 **글씨 없는 그림(심볼) 3장**을 그립니다. 상호 글씨·글꼴·색·배치는 카피박스 앱이 넣고, 바꿀 때 다시 부탁하지 않습니다(영민님 결정 12-25).
화면은 `src/products/card/AiLogos.tsx`, 그림 다듬기(흰 바탕 빼기·여백 자르기)는 `src/lib/logo-symbol.ts`. 지금 데모는 '견본' 도형을 보여 주고, 운영 저장소는 '쉬고 있어요'를 돌려줍니다.

### 작업 — `POST /pc/jobs/next`가 돌려주는 것

```json
{"job": {
  "job_id": "uuid", "type": "logo", "round": 1, "count": 3,
  "prompts": ["Minimal flat vector logo symbol of …", "…", "…"]
}}
```

- 주문 전에 만드는 작업이라 `order_number`와 `customer`가 **없습니다**. 연락처도 보내지 않습니다.
- `prompts` 세 문장으로 한 장씩 그립니다. **3060에서 문장을 새로 짓지 않습니다.** 손님은 업종·느낌·색을 한 번에 하나씩 단추로 고르고, 문장은 Worker가 `src/config/logo-prompts.ts`의 `logoPrompts()`로 만듭니다. 문구를 고칠 때는 그 파일만 고칩니다.
- 상호는 보내지 않습니다. 뜻(달무늬 → 초승달)만 문장에 들어갑니다. **그림 안에 글자를 넣지 않습니다.**
- `round` 2·3은 구도가 다른 문장이 갑니다. 손님이 화면에서 기다리므로 시안·확정 작업보다 **먼저** 줍니다.

### 올리는 것 — `POST /pc/jobs/logos`

```json
{"job_id": "uuid", "type": "logo",
 "symbols": [{"no": 1, "image": "data:image/png;base64,…"}, {"no": 2, "image": "…"}, {"no": 3, "image": "…"}]}
```

- PNG, 1024×1024, **순백(#FFFFFF) 바탕**이나 투명 바탕, 그림은 가운데에 크게(여백은 한쪽 10~15%), 그림자·종이 질감·액자 없이. 한 장 2MB 이하. 다 못 그렸으면 그린 것만 보내되 `no`는 문장 차례 그대로. **흰색을 직접 지우지 마세요.** 문장마다 흰색이 그림의 일부인지 달라서 앱이 비웁니다.
- 인쇄 크기: 로고 전체 30mm·300dpi 기준으로 앱이 확인합니다. 그림이 600px 이상이면 넉넉합니다.
- 실패는 지금처럼 `POST /pc/jobs/fail`.

### 카피박스가 연결할 때 만들 것

- Worker: 손님용 `POST /logo/request`(`{"name","trade","tradeText","look","tone","mood","round"}` → `{"id"}`)와 `POST /logo/result`(`{"id"}` → `{"status": "waiting|done|failed|off", "images": […]}`, 차례는 문장 그대로이고 못 그린 자리는 `""`), PC용 `/pc/jobs/logos`. 앱의 `requestLogoPictures`·`getLogoPictures`와 같은 모양입니다. 고른 값만 받고 문장은 서버에서 만듭니다(화면이 보낸 문장은 받지 않음).
- DB: `ai_proof_jobs.order_id`는 비울 수 없으므로 로고 작업 표를 따로 둡니다. 그림은 R2에 두고 하루 뒤 지웁니다.
- **서버에서 막기**: 화면의 세 번 제한은 새로고침하면 풀리므로, 로그인(익명 포함) 손님마다 하루 횟수와 전체 대기 수를 Worker나 DB에서 제한합니다.
- `off`: 3060이 10분 넘게 묻지 않았거나 영업시간이 아닐 때.

## 로고 보정 (`type: "logo_fix"`) — 형식만 정함, 아직 연결 전 (12-25)

손님이 올린 로고가 인쇄하기에 작으면(여백을 뺀 긴 쪽 약 355px 미만) 카피박스가 "보정을 할까요?"라고 묻고, [보정해 보기]를 누르면 3060에 부탁합니다(영민님 결정 12-25). 결과는 원래 로고와 나란히 보여 주고 손님이 고릅니다. 화면은 `src/products/card/LogoEnhance.tsx`.

### 작업 — `POST /pc/jobs/next`가 돌려주는 것

```json
{"job": {"job_id": "uuid", "type": "logo_fix", "image_url": "10분짜리 https 주소 (PNG·JPG, 5MB 이하)"}}
```

- 주문 전 작업이라 `order_number`와 `customer`가 없습니다. 여백은 앱이 미리 잘라 보냅니다(긴 쪽이 대개 400px 아래).
- 손님이 화면에서 기다리므로 시안·확정 작업보다 **먼저** 줍니다. 되도록 30초 안에, 앱은 90초까지 기다립니다.

### 올리는 것 — `POST /pc/jobs/logo-fixed`

```json
{"job_id": "uuid", "type": "logo_fix", "image": "data:image/png;base64,…"}
```

- 가로·세로를 똑같이 4배. 긴 쪽이 2400px을 넘으면 2400px로. PNG 한 장, 5MB 이하. 자르거나 여백을 더하지 않습니다.
- **글자·그림의 모양과 색은 그대로.** 새로 그리는 AI(FLUX) 말고 확대 전용 AI(Real-ESRGAN 등)를 쓰고 얼굴 보정은 끕니다. 투명한 곳은 투명하게 두고 흰색을 지우지 않습니다.
- 앱이 원래 크기로 줄여 비교해서(`sameShape`) 비율이나 모양이 다르면 손님에게 보이지 않습니다.
- 실패는 지금처럼 `POST /pc/jobs/fail`.

### 카피박스가 연결할 때 만들 것

- Worker: 손님용 `POST /logo/fix`(PNG 올리기 → `{"id"}`)와 `POST /logo/fix-result`(`{"id"}` → `{"status": "waiting|done|failed|off", "image"}`), PC용 `/pc/jobs/logo-fixed`. 앱의 `requestLogoEnhance`·`getLogoEnhance`와 같은 모양입니다.
- 작업 표·하루 뒤 지우기·손님마다 하루 횟수 제한·`off` 기준은 '로고 그림'과 같이 씁니다. 주문 전에 로고가 매장으로 오므로 개인정보 처리방침의 보관 기간에 "보정하려고 보낸 로고는 하루 뒤 삭제"를 더합니다.

