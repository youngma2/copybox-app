# 매장 PC(로컬 AI) ↔ 카피박스 시안 연동 API

카피박스 쪽 주문 형식과 주소입니다. 로컬 AI(작업홈) 쪽은 이 문서대로 부르면 됩니다.
흐름 기준: work-log `03_3060_로컬AI/시안_프로세스.md` 2번, `06_카피박스/2026-12-10_시안주문연동_계획.md`.

## 정해진 것 (영민님 12-10)

- 고객은 주문할 때 **[자동 시안]** / **[직접 만들기]** 중 하나를 고름 (`card_info.aiMode` = `auto` / `manual`).
  직접 만들기는 고객이 원하는 배경·색·배치를 글로 적음 (`card_info.manualRequest`, 작업의 `note`).
- 시안은 **주문당 총 3회**. 직접이든 자동이든 한 번 받을 때마다 1회. 첫 시안도 1회. 사장님 [다시 만들기]는 차감 없음.
- PC가 올린 시안은 **흐린 미리 보기**(화면 크기는 같게, 해상도만 낮춤, 워터마크 없음). 사장님 확인 전엔 고객에게 안 보임.
- 고객이 한 장 골라 확정하면 PC가 **CMYK 인쇄 PDF**를 만들어 올림 → 사장님만 받음. 고객에게는 인쇄 파일 안 줌.
- PC는 포트를 열지 않음 → **PC가 1~2분마다 물어 가져감.**

## 인증

모든 요청: `POST`, `Content-Type: application/json`, 헤더 `X-PC-Key: <PC 전용 열쇠>`.
열쇠는 Worker 비밀값 `PC_API_KEY`(24자 이상 무작위)와 PC 설정에만 둡니다. 저장소·문서·work-log에 적지 않습니다.

주소 앞부분: 파일 Worker 주소 (예: `https://copybox-files.<계정>.workers.dev`).

## 1. 새 작업 가져가기 — `POST /pc/jobs/next`

요청: `{ "agent": "작업홈 v0.16.33" }` (관리자 화면에 'PC 연결됨'으로 표시)

응답 — 작업이 없으면 `{ "job": null }`, 있으면:

```json
{
  "job": {
    "job_id": "uuid",
    "type": "make_previews",              // 또는 "make_print_pdf"
    "mode": "manual",                     // auto / manual (인쇄 PDF 작업은 null)
    "note": "남색 바탕, 이름 왼쪽 위",       // 직접 만들기 요청 · 다시 받기 메모 · 사장님 메모
    "attempt": 1,
    "order": {
      "order_id": "uuid",
      "order_number": "CB-261210-123456",
      "product": "card",
      "card_size": "standard",            // standard 90×50(작업 92×52) / mini 86×52(작업 88×54), 재단 여유 사방 1mm
      "card_paper": "snow250",            // snow250 · snow300 · banu250 · arte310 · randevu240
      "card_print": "single4",            // single4 단면 컬러 / double4 양면 컬러
      "card_qty": 200,
      "card_text": "자유 문구 또는 null",
      "card_info": {
        "name": "홍길동", "title": "대표", "company": "카피박스", "englishName": "",
        "industry": "인쇄·복사", "brandDescription": "…", "mood": "깔끔·정돈된 분위기",
        "phone": "010-…", "email": "…", "address": "…",
        "extraContacts": [{ "kind": "phone", "value": "02-…" }],   // phone · mobile · fax · email
        "aiMode": "manual", "manualRequest": "…"
      }
    },
    "files": [
      { "role": "logo",   "name": "logo.ai",  "url": "10분짜리 받기 주소" },
      { "role": "sample", "name": "명함.jpg", "url": "10분짜리 받기 주소" }
    ],
    "chosen": null                        // 인쇄 PDF 작업일 때만: { "version": 3, "variant": 2, "image": "고른 흐린 시안 data URL" }
  }
}
```

- 명함에 찍을 글자·판형·종이만 옵니다. 주문자 이름·연락처·주소·결제 정보는 오지 않습니다.
- 가져간 작업은 15분 안에 끝내야 합니다. 넘기면 다시 대기로 돌아가고, 3번 넘기면 '실패'로 멈춥니다.
- 같은 작업을 두 PC가 가져가지 않습니다(DB 잠금).

## 2. 흐린 시안 올리기 — `POST /pc/jobs/previews`

```json
{
  "jobId": "uuid",
  "previews": [
    { "image": "data:image/jpeg;base64,…", "name": "v1-1.jpg" },
    { "image": "data:image/jpeg;base64,…", "name": "v1-2.jpg" }
  ]
}
```

- 1~12장 (기본 4장). PNG·JPG·WEBP data URL, 한 장 600,000자 이하 (긴 변 약 640px, 압축).
- 올린 순서대로 1번, 2번 … 이 되고, 새 버전(v1, v2 …)으로 쌓입니다 → 주문은 '사장님 확인 중'.
- 그사이 고객이 확정했으면 작업은 '취소'되고 `count: 0`.

## 3. 확정 파일 2개 올리기 (확정 뒤) — 시안·인쇄 파일 공용 기준

로컬 AI 시안 공장과 같은 공용 기준(성원애드피아 접수 기준, work-log `03_3060_로컬AI/성원애드피아_작업가이드.md`)입니다.
확정하면 **파일 2개를 늘 함께** 만들어 올립니다. 둘 다 와야 작업이 '완료'가 됩니다.

| variant | 파일 이름 끝 | 글꼴 | 쓰임 |
| --- | --- | --- | --- |
| `design` | `_시안용.pdf` | 살아 있음 (상업 OK 글꼴) | 다시 고칠 때 |
| `print` | `_인쇄용.pdf` | 글자 예외 없이 전부 아웃라인 | 성원 접수용 |

`make_print_pdf` 작업의 응답에는 `print_spec`(재단 여유·ICC·잉크량·출력 파일 2개)이 같이 옵니다.

1. 파일마다 `POST /pc/jobs/print-upload-url` `{ "jobId", "variant": "design" | "print", "fileName": "CB-…_인쇄용.pdf", "size": 바이트 }` → `{ uploadUrl, key }` (100MB까지, 이름 끝이 위 표와 다르면 거절)
2. `uploadUrl` 로 `PUT` (본문 = PDF, `Content-Length` 그대로)
3. 두 파일을 한 번에 `POST /pc/jobs/print-complete`
   ```json
   { "jobId": "uuid", "files": [
     { "variant": "design", "key": "…", "fileName": "CB-…_시안용.pdf", "pages": 1 },
     { "variant": "print",  "key": "…", "fileName": "CB-…_인쇄용.pdf", "pages": 1, "outlined": true }
   ] }
   ```
   → `{ ok: true, count: 2 }`, 관리자 화면에 '인쇄용 받기'·'시안용 받기'가 나옴.
   - 인쇄용은 PC가 PDF에 글꼴이 하나도 남지 않았는지 검사한 뒤 `outlined: true`로 보냅니다 (남으면 PC에서 실패 처리).
   - Worker도 한 번 더 훑어봐서(30MB 이하) 글꼴 흔적(`/Type /Font`, `/FontFile`)이 보이면 거절합니다.

PDF 기준(둘 다): 작업 사이즈 = 재단 + 사방 1mm (90×50 → 92×52, 86×52 → 88×54), 배경은 작업 사이즈 끝까지·글자/로고는 재단선 안쪽,
CMYK ICC Japan Color 2001 Coated, 검정 글자 K100(먹 1도), 총 잉크량 240% 이하, 오버프린트 없음, 300dpi 이상,
글꼴은 상업 OK(OFL) 목록만. 양면이면 1쪽 앞·2쪽 뒤.

## 4. 실패 알리기 — `POST /pc/jobs/fail`

`{ "jobId": "uuid", "error": "한 줄 사유" }` → 3번까지 다시 대기로, 그 뒤엔 '실패' (관리자 화면에 사유 표시).

## PC 쪽 순서 (예)

```
1~2분마다:
  job = POST /pc/jobs/next
  없으면 쉼
  make_previews  → 시안 만들기 → 흐리게 줄이기 → POST /pc/jobs/previews
  make_print_pdf → chosen 시안 + 글자로 시안용·인쇄용(아웃라인) PDF 2개 → 각각 print-upload-url → PUT → print-complete(2개 함께)
  오류          → POST /pc/jobs/fail
작업 상황판에 진행·[취소] 표시 (작업 규약 11번)
```

## 고객 알림 (카피박스 쪽, PC와 무관)

사장님이 관리 화면에서 [확인 · 고객에게 보내기]를 누를 때만 고객에게 알림이 갑니다. 처음엔 메일, 나중에 카카오 알림톡
(Worker `NOTIFY_CHANNEL`). 링크는 `…/#/history?order=접수번호` 로, 누르면 그 주문의 시안 고르기 화면이 바로 열립니다.
