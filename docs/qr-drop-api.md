# QR로 파일 받기 — 3060이 부르는 주소

원본 제안: work-log `03_3060_로컬AI/QR파일받기_형식.md`. 구현: `worker/src/drop.ts`, 시험: `scripts/verify-qr-drop.cjs`

모두 `POST`, JSON, 머리글 `X-Drop-Key`(= Worker 비밀값 `DROP_PC_KEY`, `PC_API_KEY`와 다른 값). 이 열쇠로는 주문·손님 정보를 볼 수 없고, 홈페이지가 연 QR도 보이지 않습니다.

| 주소 | 보내는 것 | 받는 것 |
|---|---|---|
| `/pc/drop/open` | `{kind, no, exts, max_bytes, max_files, minutes}` | `{id, url}` |
| `/pc/drop/poll` | `{ids:["…"]}` · `{ids:[]}` 연결 시험 · `{}` 파일이 남은 칸 전부(50개까지) | `{boxes:[{id, opened, sending, files:[{id, name, size, sha256}]}]}` |
| `/pc/drop/file` | `{id, file_id}` | 파일 내용 |
| `/pc/drop/done` | `{id, file_id, ok, reason}` | `{}` |
| `/pc/drop/close` | `{id}` | `{}` |

- `kind`: `logo` `photo` `image` `draft`
- `exts`: `jpg jpeg png webp heic heif tif tiff psd pdf ai eps svg` 가운데서. 다른 것이 있으면 400
- 한도: `no` 1~99, `max_bytes` 50MB, `max_files` 10, `minutes` 60. SVG는 5MB까지
- `max_files`는 한 QR로 받는 전체 개수입니다. `ok:false`로 끝난 파일은 세지 않아 다시 보낼 수 있습니다.
- `sending`은 휴대폰 소식이 60초 끊기면 `null`이 됩니다.
- 오류는 `{"error": "이유"}`와 상태 번호: 400 잘못 보냄, 401 열쇠, 404 없는 QR·파일, 503 아직 연결 안 됨
- 못 가져간 파일은 QR을 연 지 3일 뒤 지웁니다.
