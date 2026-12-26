# 직접 꾸민 명함 형식 (v1)

손님이 명함 주문 [직접 제작]에서 꾸미거나 [템플릿 고르기]로 만든 내용은 `orders.card_info.design`에 들어가고, 같은 모습의 인쇄용 PDF가 주문 파일(`role: body`, 이름 `직접꾸민명함.pdf`)로 올라갑니다. 이때 `card_info.fileUse`는 `print`, `proofSource`는 `designer`라서 AI 작업(`/pc/jobs`)은 만들어지지 않습니다.

형은 `src/lib/card-design.ts`의 `CardDesign`입니다.

- 단위는 mm, 원점은 **재단선 왼쪽 위**, 아래가 +. 재단 여유(사방 1mm)는 음수 자리로 나갑니다.
- `widthMm`·`heightMm`: 재단 크기. 세로 명함은 가로·세로가 바뀝니다(50×90, 52×86).
- `template`: 틀 이름. `made: "template"`이면 [템플릿 고르기]로 만든 명함이고, `trade`는 그림을 고른 업종(`LOGO_TRADES`나 `CARD_TRADES`의 id)입니다. `works`는 손님이 고친 하는 일, `single`은 앞면만 인쇄, `sheet`는 종이 색으로 화면에만 쓰고 인쇄하지 않습니다. `fill`은 바탕을 채울 수 있는 면으로, `one`은 양면 가운데 한 면만(반누보·아르떼), `none`은 채우지 않는 용지(랑데뷰)이고 스노우지면 없습니다.
- `front`·`back`: `bg`(바탕색)와 `items`(뒤에서 앞으로). `back`은 늘 있지만 양면 주문일 때만 인쇄합니다.
- 색: `#RRGGBB`는 그대로, `accent`·`text`는 전체 색(`design.accent`·`design.text`)을 따라가되 바탕에서 안 읽히면 흰색이나 글자색으로 바뀝니다. `onAccent`는 포인트 색 위의 글자, `soft`는 바탕에 은은하게 깔리는 포인트 색, `tint`·`deep`은 포인트 색보다 밝은·어두운 색, `paper`는 흰색. 계산은 `colorOf()`.

| kind | 값 |
|---|---|
| `text` | `text`(줄바꿈 `\n`), `font`(`src/config/card-design.ts`의 `CARD_FONTS`. 없는 글자는 `instead` 글꼴로), `bold`, `sizePt`, `spacing`(글자 크기의 배수), `align`, `x`(align 쪽 끝), `y`(**첫 줄 밑선**). 줄 간격은 글자 크기 × 1.4 |
| `logo` | `x`, `y`(왼쪽 위), `w`. 세로는 로고 그림 비율대로. 그림은 주문 파일 `role: logo` |
| `rect` | 틀에 딸린 색 면·선: `x`, `y`, `w`, `h`, `color` |
| `shape` | 템플릿에 딸린 그림: `shape`(`src/lib/card-art.ts`의 이름, `icon-scissors`는 업종 그림), `x`, `y`, `w`, `h`(이 칸에 맞춰 늘림), `color`. 명함 밖으로 나간 곳은 잘립니다 |

## 인쇄용 PDF
작업 크기(재단 + 2mm), TrimBox = 재단선, 글자는 모두 외곽선, 색은 DeviceCMYK, 검은 글자 K100, 로고는 인쇄 크기에서 600dpi까지.
CMYK는 ICC 프로파일이 아니라 회색 성분을 먹으로 보내는 간단한 공식으로 바꿉니다. 잉크 총량(C+M+Y+K)이 `PROOF_PRINT_SPEC.maxInkPercent`(240%)를 넘으면 먹은 두고 C·M·Y를 같은 비율로 줄입니다. 성원애드피아는 250%부터 뒷묻음이 자주 생긴다고 안내합니다. 시험: `scripts/verify-card-ink.cjs`.
