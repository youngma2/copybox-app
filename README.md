# 카피박스 (COPYBOX) — 자동견적 · PDF 접수 · 손님 이력 · 사장님 관리자

**배포 주소: https://copybox.newdnp.com/** (Cloudflare Pages로 옮기는 중 · `main`을 자동 빌드: `npm run build` → `dist`)
옮기는 동안 예전 주소 https://youngma2.github.io/copybox-app/ (GitHub Pages, `gh-pages` = 빌드)도 그대로 열립니다.
빌드는 상대 주소(`base: './'`)라 두 주소에서 같은 파일을 씁니다. GitHub Pages는 쇼핑몰 용도가 안 되므로 공개 출시는 새 주소에서만 합니다.

일산 복사·출력·제본 매장 **카피박스**의 주문 홈페이지입니다.
PDF를 끌어다 놓으면 브라우저 안에서 페이지 수를 세고, 옵션을 고르는 즉시 견적이 계산됩니다.
주문은 손님 ID(`customer_id`)에 묶여 저장되어 **내 주문 이력**에서 접수번호·옵션·요청사항·첨부파일·보관 사진·메시지·리뷰까지 다시 볼 수 있고,
사장님은 **관리자** 화면에서 주문·입금·고객 DB·매출 대시보드를 관리합니다.

## 화면 나누기 (2026-12-23)

- 화면 주소: 상품 `#/a4` `#/card` `#/ink` · 가격표 `#/price?item=card` · 안내 `#/guide?tab=faq`(매장·문의 / 자주 묻는 질문 / 후기) · `#/history` · 비회원 주문 조회 `#/order`(메일·문자 링크 `#/o?k=열쇠`) · 문의 게시판 `#/ask` · `#/admin`
- 폰·태블릿(1024px 미만): 아래 고정 메뉴 [주문·가격표·내 주문·안내] + 주문은 한 단계씩(`#/a4?step=2`). 단계 이름은 각 상품 `Page.tsx`의 `STEPS`
- 휴대폰 뒤로가기(`src/lib/nav.ts`): 결제 → 주문 단계 → 첫 화면 → 나가기. 메뉴를 여러 번 눌러도 기록이 쌓이지 않음. 화면 이동은 `location.hash`를 직접 바꾸지 말고 `navigate()`를 씀
- PC: 위쪽 메뉴, 주문은 옵션·견적·주문서를 한 화면에
- 다른 메뉴를 보고 와도 올린 파일·적던 내용이 남고, 로그아웃하면 비웁니다
- 확인: `node scripts/verify-mobile-steps.cjs`

## 비회원 주문 조회 (30차, 2026-12-25)

- 로그인하지 않은 손님이 다른 기기에서도 주문을 봅니다. **주문번호 + 연락처**가 모두 맞거나, 메일의 주문 링크를 누르면 그 주문 **하나만** 하루 동안 열립니다. 이름과 연락처만으로는 열리지 않습니다.
- 조회한 손님이 할 수 있는 일: 진행 상태·사진 보기, 문의 쓰기, 시안 고르기, 결제, [받았어요]. 올린 파일 원본, 다시 주문, 후기, 탈퇴는 주문한 브라우저에서만 됩니다.
- 주문번호·연락처·브라우저 가운데 하나로 15분에 5번 틀리면 잠깁니다. 확인은 DB(`supabase/schema_batch30.sql`)가 합니다.
- 주문번호를 잊으면 주문 때 적은 메일로 다시 보냅니다(10분에 한 통, 하루 세 통). 그 메일로 된 주문이 있는지는 화면에 알리지 않습니다.
- 주문 링크는 아는 사람이면 누구나 열 수 있습니다. 손님 정보를 지울 때(보통 배송 완료 4개월 뒤) 함께 닫힙니다. 사장님 화면에서는 `store.getOrderLink(주문 id)` 로 받습니다.
- 출시 때: `schema_batch30.sql` 실행 → Worker 배포(이 순서). 메일은 `AUTO_MAIL`·`MAIL_ON` 을 켜야 나갑니다. Supabase 의 Anonymous sign-ins 가 켜져 있어야 합니다.
- 확인: `node scripts/verify-guest-order.cjs`(화면), `node scripts/verify-guest-order-db.mjs`(로컬 PostgreSQL)

## 명함 로고 파일 넣기 (2026-12-25)

- PDF·AI(PDF로 읽히는 것)·SVG 로고는 손님 기기 안에서 투명 배경 PNG(긴 쪽 2000px, 둘레 여백 뺌)로 바꿔 시안에 넣습니다(`src/lib/artwork.ts`). 바깥으로 보내지 않습니다.
- 주문에는 바꾼 PNG가 `logo` 1번, 원본이 `logo` 2번으로 올라가고, 관리자 화면에는 "로고"와 "로고 원본"으로 보입니다. 시안 PC는 첫 번째 PNG·JPG를 씁니다.
- SVG의 스크립트·바깥 주소·`@import`는 지우고, 남은 것도 `<img>`로만 열어 실행되지 않습니다.
- EPS, PDF 없이 저장한 AI, 비밀번호 걸린 파일, 여러 쪽 PDF는 "사진이나 PNG로 올려 주세요"라고 알립니다.
- 흐림 안내는 여백을 뺀 로고의 긴 쪽이 `AI_PROOF.logoPrintMm`(30mm) × 300dpi = 약 355px보다 작을 때만 나오고, 막지는 않습니다. 3060이 로고를 더 크게 넣게 되면 이 값을 바꿉니다.
- 로고 안쪽에 갇힌 흰색(O·ㅇ 속, 색 판 위의 흰 글자)이 있으면 색 있는 바탕에 [흰색 비우기]와 [그대로 두기]를 나란히 보여 주고 손님이 고릅니다(`src/lib/logo-white.ts`). 미리 골라 두지 않고, 고르지 않으면 주문으로 넘어가지 않습니다. 갇힌 흰색이 없거나 바깥까지 꽉 찬 색 판·사진이면 묻지 않습니다. 고른 모습이 그대로 투명 PNG로 주문에 들어갑니다.
- 작은 로고 보정: 흐림 안내가 나오는 로고에는 "더 큰 파일이 없으면 보정을 할까요?"라고 묻습니다(`LogoEnhance.tsx`, `src/lib/logo-enhance.ts`). [보정해 보기]를 누를 때만 여백을 자른 로고를 매장 PC(3060)에 보내고, 결과를 원래 로고와 나란히 보여 줍니다. 고르기 전에는 원래 로고 그대로이고, 보정한 로고를 고르면 원래 로고도 원본으로 같이 올라갑니다. 보정은 파일마다 한 번이고, 결과를 보고 원래 로고·보정한 로고·새 파일 올리기 가운데 정합니다(영민님 12-25, 횟수는 보이지 않음). 받은 그림을 원래 크기로 줄여 획 하나 크기의 칸마다 비교해, 글자 하나라도 달라졌으면 쓰지 않습니다. 주문은 막지 않습니다. **3060 연결 전**이라 운영 저장소는 '쉬고 있어요', 데모는 견본입니다.
- 시험: `scripts/verify-logo-file.cjs`, `scripts/verify-logo-white.cjs`, `scripts/verify-logo-enhance.cjs`

## 명함 [QR로 받기] (2026-12-25)

- PC에서 로고·명함 사진·완성된 파일 칸과 꾸미기 화면의 [QR로 받기]를 누르면 QR과 번호가 뜹니다. 휴대폰으로 찍으면 `#/u?k=열쇠` 화면이 설치·로그인 없이 열리고, 보낸 파일이 고른 파일과 똑같이 그 칸에 들어갑니다. 휴대폰으로 홈페이지를 볼 때는 버튼이 없습니다.
- 한 파일 10MB, QR 하나는 15분(`src/config/qr-drop.ts`). 큰 사진은 휴대폰에서 줄이고, PC가 못 여는 HEIC는 JPG로 바꿔 보냅니다. 못 바꾸는 파일은 이유를 알립니다.
- QR 안의 열쇠로는 넣기만 됩니다. 파일은 그 QR을 띄운 화면만 받습니다.
- 켜는 방법은 `worker/README.md` 'QR로 파일 받기'. 시험: `scripts/verify-qr-drop.cjs`

## 명함 만드는 방법 세 가지 (2026-12-25)

- 직접 제작(`draw`) / AI로 만들기(`ai`) / 템플릿 고르기(`template`) — `MakeChoice.tsx`, 이름은 `CARD_MAKE_LABEL`. 완성된 파일은 [직접 제작]에서 올립니다. AI 시안 횟수(3번)는 [AI로 만들기]만 씁니다.
- 템플릿은 `src/lib/card-gallery.ts`의 `GALLERY`, 그림은 `src/lib/card-art.ts`. 모두 직접 그린 것이고 업종 그림만 Phosphor Icons입니다. 업종에 맞는 것부터 보이고, 고르면 적은 글자가 들어가 바로 완성됩니다(`TemplatePicker.tsx`).
- 많이 고른 템플릿이 앞에 옵니다. 본 수·고른 수·주문 수를 로고 그림과 같은 표에 `template-이름`으로 세고(`src/lib/logo-rank.ts`), 업종에 맞는 것 안에서 순위를 매깁니다(`galleryFor`). 처음 보이는 여섯 가운데 마지막 자리는 가장 덜 보인 템플릿입니다. 관리자 화면 [명함 템플릿]에서 횟수를 봅니다. 시험: `node scripts/verify-template-rank.cjs`
- 템플릿을 더할 때는 `worker/src/logo-picks.ts`의 `TEMPLATES`에도 넣고, `node scripts/verify-card-template.cjs`로 긴 글자·로고·두 규격에서 겹치지 않는지 확인합니다.

## 명함 편집 화면

- 화면 `src/products/card/design/`, 틀 `src/lib/card-templates.ts`, 글꼴·색·크기 기준 `src/config/card-design.ts`, 인쇄 PDF `src/lib/card-pdf.ts`
- 화면과 PDF가 같은 글자 외곽선(`src/lib/card-type.ts`)을 써서 자리와 모양이 같습니다. 저장 형식은 [docs/card-design-format.md](docs/card-design-format.md)
- 시험: `node scripts/verify-card-design.cjs`

## 명함 AI가 그린 로고 (2026-12-25, 미리 뽑아 둔 그림)

- 3060이 미리 뽑아 둔 그림 가운데 잘 나온 것만 파일 보관함(R2)에 두고(깃허브에는 넣지 않음, 올리는 방법은 [worker/README.md](worker/README.md) 'AI 로고 그림'), [로고 만들기] 창에서 [AI가 그린 로고 보기]를 누르면 3장씩 바로 보여 줍니다. 처음 + 두 번 더(`LOGO_AI`)이고 남은 횟수를 보여 줍니다. 업종·느낌·색을 바꿔 봐도 한 번이고, 새로고침해도 이어집니다(`src/lib/ai-uses.ts`, 주문을 넣으면 처음부터). 시안 횟수와는 따로입니다. 목록이 비어 있거나 `VITE_FILES_API_URL`이 없으면 이 칸이 보이지 않습니다.
- 누르면 업종 → 그림 느낌 → 색을 한 번에 하나씩 묻습니다(`LogoWizard.tsx`, 느낌·배색 아홉 가지씩). 고른 느낌이 먼저 나오고, '알아서'면 아홉 장이 모두 다른 느낌으로 나옵니다. [이전]과 [알아서 해 주세요]는 늘 보입니다.
- 같은 업종 손님끼리 겹쳐 보이지 않게 그림 차례·색·글꼴을 상호마다 다르게 섞습니다(`src/lib/logo-library.ts`). 상호에 뜻이 있으면(달무늬 → 달) 그 그림도 한 장씩 나옵니다.
- 그림은 색이 세 단계(진한·중간·연한)로 나뉜 작은 PNG라 어떤 배색으로든 바뀝니다(`src/lib/logo-symbol.ts`). 안쪽 흰색은 비우고 [흰 그림]에서만 남깁니다.
- 상호는 앱이 진짜 글꼴로 넣어 한글이 틀리지 않습니다.
- 뽑을 문장: `src/config/logo-prompts.ts`, 목록 만들기: `scripts/make-logo-list.mjs`, 받은 그림 넣기: `scripts/import-logos.py`. 시험: `scripts/verify-logo-ai.cjs`, `scripts/verify-logo-library.mjs`, `scripts/verify-logo-prompts.mjs`

## 명함 추천 뒷면 (2026-12-25)

- 단면을 고른 손님에게 로고(없으면 상호 글자)로 채운 뒷면 3개를 보여 줍니다(`CardBackPicker.tsx`, 그리기는 `src/lib/card-back.ts`). 미리 골라 두지 않고, [이 뒷면 넣기 · 양면 출력으로 변경]을 눌러야 양면이 됩니다. 더해지는 금액은 단추 위에 작은 글씨로 미리 보여 줍니다. 바로 되돌릴 수 있습니다. 로고는 300dpi가 되는 크기까지만 키워 흐려지지 않게 합니다.
- 금액은 새로 정하지 않았습니다. `CARD_PRINT_OPTIONS`의 양면 차액 × 묶음입니다. 시안 횟수는 줄지 않습니다.
- 고른 뒷면은 작업 크기 600dpi 그림으로 role `back` 파일로 올라가고(`schema_batch34.sql`), 시안 PC에는 `back_url`로 넘깁니다. **3060이 이 칸을 읽어야 실제 시안·인쇄 파일에 들어갑니다.**
- 시험: `scripts/verify-card-back.cjs`, `scripts/verify-card-back-db.mjs`

## 명함 [로고 만들기] (2026-12-25)

- 로고가 없는 손님이 명함 주문의 로고 칸에서 바로 만듭니다. 한 번에 3개(글자만 / 첫 글자 / 업종 그림), [다른 로고 보기] 두 번 더, 모두 9개. 남은 횟수는 보여 줍니다(영민님 12-25). 앞에서 본 로고는 그대로 남고, 업종 그림을 바꾸면 '지나간 로고'에 모입니다. 색 바꾸기는 횟수에 안 들어가고, 시안 횟수(3번)도 줄지 않습니다.
- 손님 브라우저 안에서 그립니다(외부 서비스·비용 없음). 결과는 배경이 투명한 PNG(긴 변 2000px)이고, 올린 로고 파일과 똑같이 저장되어 3060 시안에 들어갑니다.
- 같은 상호·업종이면 늘 같은 9개, 상호가 다르면 글꼴·모양·배치가 다르게 섞입니다.
- 횟수·색·업종 낱말과 그림은 `src/config/logo-maker.ts`, 모양 틀은 `src/lib/logo-maker.ts`. 글꼴 목록은 `src/lib/logo-draw.ts` `FACES`: 한글 8가지, 영어만 있는 이름 9가지, 한자가 든 이름 3가지(Pretendard 에는 한자가 없어 Noto Sans/Serif KR·Yuji Syuku). 글꼴(OFL 1.1)·그림(Phosphor Icons, MIT) 고지는 `public/licenses/logo-fonts-icons.txt`
- 확인: `node scripts/verify-logo-maker.cjs`

## 2026-11-29 4차 일괄 수정 (1~10번)

| 항목 | 내용 |
| --- | --- |
| ① 여유 제작 특가 재통합 | `여유 제작 특가` 독립 탭(`#/eco`)을 없애고 **A4 흑백 출력 화면의 출고 옵션**으로 되돌렸습니다. 고르면 **배송비(포장·배송비)를 뺀 출력비+제본비에서 10%** 할인하고 영업일 4일 이내 출고합니다. 견적 요약·접수증에 할인 줄과 기준이 표시됩니다 |
| ② 고품질 레이저 | A4 흑백 설명·단가표·첫 화면에 **`고품질 레이저 방식`** 문구를 넣었습니다 |
| ③ 페이지 수 직접 입력 | PDF는 업로드 즉시 페이지 수가 자동 입력되고 **`직접 입력` 체크박스**를 켜야 고칠 수 있습니다 (자동 인식 중에는 입력 잠김) |
| ④ 거래처명 삭제 | 명함 화면·설명·단가표·시안 요청서·코드 주석·빌드 산출물 어디에도 거래처명이 남지 않도록 전부 지우고 `전문 인쇄소 대표 규격` 같은 일반 표현으로 바꿨습니다 (검증 스크립트가 0건 확인) |
| ⑤ 택배 배송 | 명함 `인쇄소 직배송` 문구를 **`택배 배송`(3,000원)** 으로 통일했습니다 |
| ⑥ 영문명 입력 | 명함 정보에 **`영문명 입력` 체크박스 + 입력칸**을 넣고 견적 요약·접수증·관리자 시안 요청서에 함께 기록합니다 |
| ⑦ 시안 요청·확인 흐름 | 관리자 주문 상세에서 **[시안 제작 요청]**(요청서 복사 + 상태 전환) → **[시안 등록]**(파일 등록, 고객 비공개) → **[확인 · 고객 링크 발송]** 순서. 사장님이 [확인]을 눌러야만 고객 `내 주문 이력`에 시안 미리보기와 확정 버튼이 열립니다 |
| ⑧ 탭 이름 | `무한잉크 출력` → **`잉크 방식`** (상단·모바일 탭·제목·단가표·접수증 모두) |
| ⑨ 색상 3종 + 혼합 자동 판별 | 단가표에 **흑백 양면 35원**까지 표시하고, `컬러` · `흑백` · `혼합` 3개 메뉴를 제공합니다. 혼합은 PDF를 pdf.js로 페이지별 렌더링해 RGB를 검사(미세 색 오차 보정)하고 컬러·흑백 쪽수를 합산하며, 직접 입력으로 고칠 수 있습니다. **“자동 판별된 컬러·흑백 페이지 기준으로 인쇄·정산됨을 확인하고 동의합니다”** 체크 전에는 주문이 접수되지 않습니다 |
| ⑩ 잉크 방식 제본 | `스프링` 제본(와이어·무선 제본은 받지 않음)을 추가하고 A4 흑백과 같은 금액(1,500원~)을 적용합니다. 견적·접수증에 제본비가 함께 계산됩니다 |

### 잉크 방식 단가 (임시)

| 구분 | 단면 | 양면 | 기준 |
| --- | --- | --- | --- |
| 컬러 | 100원 | 90원 | 문서 전체 컬러 |
| 흑백 | 40원 | 35원 | 문서 전체 흑백 |
| 혼합 | 자동 | 자동 | 컬러 쪽수 × 컬러 단가 + 흑백 쪽수 × 흑백 단가 (양면은 양면 단가) |

## 2026-11-29 3차 일괄 수정 (1~8번)

| 항목 | 내용 |
| --- | --- |
| ① A4 흑백 전용 | A4 출력 옵션에서 컬러 선택을 없애고 단가표에서도 컬러 단가·행·문구를 모두 삭제. **단면 50원 · 양면 40원**만 남았습니다 |
| ② 계산기 안 상품 전환 제거 | 4개 상품 계산기·페이지 어디에도 다른 상품으로 넘어가는 전환 탭/버튼이 없습니다. 한 상품 페이지는 자기 옵션·단가표·설명만 그립니다 |
| ③ (4차에서 재통합) 여유 제작 특가 분리 | A4 화면 중간의 여유특가 배너·출고 속도 선택을 걷어내고 **`여유 제작 특가` 독립 탭**(`#/eco`)으로 분리. A4 흑백 인쇄비 10% 할인 · 영업일 4일 이내 출고 기준 유지 |
| ④ 방문 수령 포장재 | 방문 수령을 고르면 **`박스 있음 (+1,000원)` / `박스 없음 (0원)`** 드롭박스가 견적 요약과 주문서에 나오고, 고른 값이 합계에 들어갑니다 (기본: 박스 있음) |
| ⑤ 명함 인쇄 2종 | 명함 인쇄 옵션을 **단면 컬러 / 양면 컬러** 두 가지만 남겼습니다. 1도(흑백) 옵션·차액 삭제 |
| ⑥ 명함 정보 확장 | **업종 · 회사/브랜드 대략적인 설명 · 원하는 명함 분위기**(5종 드롭박스 + 직접 입력)를 추가하고, 견적 요약·접수증·관리자 **[시안 요청서]** 에 함께 기록합니다 |
| ⑦ 명함 직배송 전용 | 명함에서 방문 수령을 없애고 **인쇄소 직배송 3,000원**만 표시합니다 (포장재비 없음) |
| ⑧ 무한잉크 출력 신설 | **`무한잉크 출력` 독립 탭**(`#/ink`) — 안료(피그먼트) 잉크 특징(번짐 적음·선명한 발색·내수성/보존성) 설명 + 컬러/흑백 × 단면/양면 계산기·단가표. 단가는 `src/config/inkjet.ts` 에 분리 |

### 무한잉크 출력 단가 (임시)

| 구분 | 단면 | 양면 | 기준 |
| --- | --- | --- | --- |
| 컬러 | 100원 | 90원 | 문서 전체 컬러 |
| 흑백 | 40원 | 35원 | 문서 전체 흑백 |


## 2026-11-28 2차 일괄 수정 (1~3번)

| 항목 | 내용 |
| --- | --- |
| ① 메뉴별 완전 독립 | 상품마다 폴더 하나(`src/products/print/`, `src/products/card/`)가 **탭 문구 · 상품 설명 · 자동 견적 계산기 · 옵션 화면 · 단가표 · 페이지**를 각자 가집니다. 새 메뉴는 폴더 + `registry.ts` 한 줄로 붙습니다. 다른 상품 옵션·문구는 섞이지 않습니다 |
| ② 긴 스크롤 혼합 제거 | 한 번에 한 상품 페이지만 마운트됩니다. A4를 고르면 A4 소개·견적·단가표·주문만, 명함을 고르면 명함 것만 보입니다 (A4 화면에 있던 명함 단가 요약 제거, 옵션 카드의 상품 전환 버튼 제거) |
| ③ 명함 규격 2종 | 대표 규격 **90×50mm(표준 · 작업 92×52mm)** · **86×52mm(카드형/미니 · 작업 88×54mm)** 두 가지만 제공. 규격에 따른 추가 금액 없음(임시 단가), 주문·접수증·시안 요청서에 고른 규격이 기록됩니다 |

## 2026-11-27 일괄 반영 내용

| 항목 | 내용 |
| --- | --- |
| **상품별 탭·페이지** | 상단 탭이 **A4 출력·제본 / 명함 / 내 주문 이력 / 관리자** 4개. 상품마다 전용 페이지(`#/a4`, `#/card`)에 소개·옵션·단가표·주문 흐름이 따로 있습니다 |
| 코드 3단 분리 | `src/config/`(단가·제본·택배비·주문상태·명함·상품 페이지) · `src/lib/storage/`(저장소 어댑터) · `src/components/`(화면) |
| 주문 상태 | **접수됨 → 인쇄중 → 완료 → 출고 → 배송 완료** (5단계) |
| 결제 후 노출 | 주문은 결제(입금 신청)를 마친 시점에만 생성 → 사장님 목록에는 결제 완료 건만. 미결제·작성 중 이탈 건은 저장조차 되지 않음 |
| 입금 확인 | 주문별 `입금 대기 / 입금 확인 완료` + 확인 시각 저장 (`payment_confirmed_at`) |
| 방문 수령 보관 사진 | 주문별 최대 2장 업로드/삭제, 손님 내 주문 이력에서 확인 |
| 주문 메시지 | 손님 ↔ 사장님 짧은 메모를 `order_id`·`customer_id` 에 묶어 보존 |
| 택배비 | 기본 택배비 4,000원 + 박스·포장재비 1,000원 = **5,000원** (방문 수령 0원, 퀵 착불, 반값택배 제주·섬 점포 +1,700원) |
| 알뜰 출고 | 영업일 4일 이내 **출고** 기준 · **인쇄비 10% 자동 할인** · 관리자 출고마감일 배지 |
| 명함 | 코팅·비코팅·수입지 200매 15,000원(임시) · 90×50mm · 문구 입력·파일 업로드 · 오픈 특가 배지 |
| 첫 화면 공지 | 오픈 인사 팝업 + 알뜰 출고 배너 + `오늘 하루 보지 않기` · `알뜰 출고 바로 견적` |
| 고객 DB | 전체 고객 목록 + 이름/연락처/고객 ID 검색 + 누적 주문·총 결제·최근 주문일 + 클릭 시 전체 이력 |
| 매출 대시보드 | 일/주/월/연/기간 지정 · 총 결제금액·주문량·평균 객단가 · 요일·시간대 추이 · 옵션 조합 순위 |
| 리뷰 | 배송 완료 주문에만 별점(1~5)·한줄 후기·사진 · 메인 평균 별점 노출 · 관리자 답글/숨김 |
| FAQ·카톡 | 제작 기간·파일 형식·택배비·보관 사진·개인정보 접이식 FAQ + 카카오톡 채널 문의 버튼(링크 전 자리) |
| 탈퇴 | 내 주문 이력에서 회원 탈퇴 — 이름·연락처·주소·PDF·보관 사진·메시지 즉시 파기, 거래 기록(이름·연락처·주소)만 따로 5년 보관 |
| 보안 | 최소 수집(주민번호·카드번호 미수집) · 출고·배송 완료 4개월 뒤 PDF 원본 자동 파기 · 동의 체크 필수 · 사장님 계정 + MFA 설계 |

## 실행

```bash
export PATH=/workspace/.tools/node/bin:$PATH
cd /workspace/copybox-app
npm install
npm run dev        # 개발 서버 (127.0.0.1:5175/)
npm run build      # tsc --noEmit + vite build
npm run preview    # 빌드 미리보기 (127.0.0.1:4175/)
```

검증(Playwright, 모바일 360·390px / 데스크톱 1280px / 콘솔 에러 0):

```bash
export LD_LIBRARY_PATH=/workspace/.tools/chrome/lib
npm run build
python3 scripts/verify_copybox_batch4.py          # 4차 1~10번 (여유특가 재통합·레이저·직접입력·명함 영문/시안 흐름·잉크 방식 3종·제본)
```

현재 기준 검증은 `verify_copybox_batch4.py` 하나입니다. 거래처명·개인정보 노출 검사는 `COPYBOX_BANNED_NAMES='이름1,이름2'` 환경변수로 넘깁니다(공개 저장소에 이름을 적지 않기 위해).

## 구조 (3단 분리)

```
copybox-app/
  src/
    products/                # ── 상품 모듈 (메뉴 하나 = 폴더 하나)
      registry.ts            #   상품 등록부 — 새 메뉴는 여기에 한 줄 (탭·주소·푸터가 따라옴)
      types.ts               #   ProductMeta · QuoteView · ProductPageProps 계약
      draft-store.ts         #   탭을 오가도 상품별 옵션이 남는 보관소
      shared/                #   상품과 무관한 공통 부품(견적 요약·주문 폼·접수증·단계 이동)
      print/                 #   A4 흑백 출력·제본: config(설명) · quote(계산기) · OptionsPanel · PriceSection · Page
      card/                  #   명함: config · quote · OptionsPanel(규격 2종·정보 확장) · PriceSection · Page
      ink/                   #   안료 잉크(옛 이름 잉크 방식): config · quote · OptionsPanel(혼합 판별) · PriceSection · Page
      eco/                   #   여유 제작 특가: config · quote(10% 할인) · OptionsPanel · PriceSection · Page
    config/                  # ── 설정·규칙층 (가격은 여기만 고치면 됩니다)
      pricing.ts             #   A4 흑백 50/40(흑백 전용) · 제본 3종 · 한도
      inkjet.ts              #   안료 잉크 컬러 100/90 · 섞인 흑백 쪽 40/35 · 컬러 쪽 기준 안내. 일반 A4 용지만
      delivery.ts            #   택배 4,000 + 포장 1,000 · 방문 수령 박스 1,000 · 명함 배송 3,000 · 여유특가 10% · 영업일 계산 · 4개월 파기
      status.ts              #   주문 상태 5단계 · 입금 상태 · 결제 수단
      business-card.ts       #   명함 규격 2종(90×50·86×52) · 지류 5종 · 면·도수 4종 · 200매 단가
      store.ts               #   매장 정보(샘플) · 공지/배너 문구 · FAQ
      index.ts
    lib/
      quote.ts               #   주문에 박제하는 견적 기록 형식 (Quote)
      storage/               # ── 저장소 어댑터 (환경설정만으로 전환)
        types.ts             #   Customer/Order/PickupPhoto/OrderMessage/Review + CopyboxStore
        demo.ts              #   localStorage 시안 모드 (v2 → v3 자동 마이그레이션)
        supabase.ts          #   Supabase REST (R2 경로만 저장)
        index.ts             #   VITE_SUPABASE_* 유무로 demo ↔ supabase 선택
      order.ts / describe.ts / image.ts / auth.ts / format.ts / routing.ts
    components/              # ── 화면층 (상품과 무관한 화면)
      Header                 #   상단 탭 — 상품 등록부 순서를 그대로 따름
      BottomNav              #   폰·태블릿 아래 메뉴
      PriceView / GuideView  #   가격표 화면 / 안내 화면(매장·질문·후기)
      Uploader               #   파일 올리기 (print/card 문구만 다름)
      NoticePopup            #   공지 팝업(오늘 하루 보지 않기)
      HistorySection         #   내 주문 이력(보관 사진·메시지·리뷰·탈퇴)
      Reviews                #   별점·후기·관리자 답글/숨김
      FaqSection / StoreInfo
      AdminSection           #   관리자 탭 컨테이너
      admin/AdminOrders      #   주문·입금·상태·보관 사진·메시지
      admin/AdminCustomers   #   고객 DB + 전체 이력
      admin/AdminDashboard   #   매출·주문 대시보드
      PickupPhotos / OrderMessages / StatusBadge
    App.tsx                  # 해시 라우팅·상품 전환·손님 세션·관리자 데이터
  supabase/schema.sql        # 카피박스 전용 스키마 v3 (공부 체크 앱과 완전 분리)
  scripts/verify_copybox_batch4.py # 4차 1~10번 검증
  scripts/preview_server.py      # dist 를 /copybox-app/ 으로 서빙하는 테스트 서버
```

## 새 메뉴(상품) 추가하는 법

1. `src/config/pricing.ts` 의 `ProductKind` 와 `PRODUCT_LABEL` 에 새 상품 id 추가
2. `src/products/<새 메뉴>/` 폴더에 이 다섯 파일을 만든다
   - `config.ts` — 탭 이름·해시 주소·상품 설명(히어로 문구·특징·3단계)
   - `quote.ts` — 그 메뉴만의 옵션 타입 · 기본값 · 자동 견적 계산기 (`Quote` + `QuoteView`)
   - `OptionsPanel.tsx` — 옵션 화면
   - `PriceSection.tsx` — 단가표
   - `Page.tsx` — 위를 조립한 페이지 (공통 부품은 `products/shared/` 재사용)
3. `src/products/registry.ts` 의 `PRODUCT_MODULES` 에 `{ meta, Page }` 한 줄 추가

탭·해시 라우트·헤더·푸터·상품별 해시 주소가 등록부를 따라 자동으로 늘어나고,
각 메뉴의 견적·설명은 그 폴더 안에서만 관리되어 다른 상품과 섞이지 않습니다.

## 저장소 전환 (시안 ↔ 운영)

`.env` 에 아래 두 값을 넣으면 `lib/storage/supabase.ts` 가 선택되고, 없으면 localStorage 시안 모드입니다.

```
VITE_SUPABASE_URL=https://<프로젝트>.supabase.co
VITE_SUPABASE_ANON_KEY=<공개 키 sb_publishable_…>
```

- **Supabase(무료 500MB)** — 손님·주문·상태·메시지·리뷰·파일 경로(메타데이터)만 저장
- **Cloudflare R2(무료 10GB · 전송료 0원)** — 인쇄 PDF 원본·보관 사진 저장, Worker 서명 URL로만 접근
- 손님 파일(한 개 최대 **200MB**)은 주문 확정 뒤 브라우저 → R2 로 바로 올라가고(서명 URL), Worker 가 크기를 확인한 뒤
  `order_files` 에 주문자·주문과 연결해 기록합니다. 경로는 `orders/<customer_id>/<order_number>/…` 이고 DB도 이 규칙을 검사합니다.
  `VITE_FILES_API_URL`(파일 Worker 주소)이 없으면 파일 이름·크기·페이지 수만 기록합니다. 설정 방법은 `worker/README.md`.
- **DB 전체 백업**: 매장 PC가 매일 새벽 NAS에 저장(14일 보관), 더블클릭으로 직접 백업·되살리기 → `tools/db-backup/README.md`.
- **주문·결제 사본**: 주문이 생기거나 바뀌면 1분 안에 Cloudflare D1에 하나 더 보관, 백업 뒤에 빠진 주문 되살리기 → `worker/README.md`.
- 사장님 **[백업] 탭**: 주문 내역 CSV·JSON, 기간별 손님 파일 일괄 받기.
- 시안에서는 보관 사진·리뷰 사진을 브라우저에서 축소해 data URL 로 저장합니다(`lib/image.ts`).

## 개인정보·보안 기준

- **최소 수집**: 이름·연락처·이메일·(택배일 때) 주소만. 주민번호·생년월일·카드번호는 받지 않습니다(결제는 계좌이체·카카오페이 → 추후 PG).
- **동의 필수**: 주문 화면의 개인정보 수집·이용 동의 체크박스가 없으면 결제 단계로 넘어가지 않습니다.
- **PDF 자동 파기**: 출고·배송 완료로 바뀌면 `pdf_purge_at = +4개월`이 잡히고, 손님·사장님 화면에 파기 예정일이 표시됩니다.
  `copybox_purge_due_pdfs()` 가 파기 대상을 돌려주고, R2 Worker 가 실제 파일을 지웁니다.
- **탈퇴**: 이름·연락처·주소·PDF·보관 사진·메시지 즉시 파기, 거래 기록(이름·연락처·주소)만 전자상거래법에 따라 `trade_records` 로 옮겨 5년 보관.
- **관리자 인증**: 단순 PIN 대신 사장님 계정 인증 + **MFA(TOTP)** + `staff_members` 권한 검증 + RLS.
  운영 모드에서는 `#/admin` 이 사장님 로그인 화면부터 열립니다(시안 모드는 이 브라우저 데이터만 보이므로 바로 열림).

## 토스페이먼츠 결제창 (지금은 시험용)

- 주문을 저장한 뒤 토스 통합결제창(`src/lib/payment.ts`)을 엽니다. 창을 닫거나 실패하면 접수증·내 주문의 [결제하기]로 다시 엽니다.
- 키: `VITE_TOSS_CLIENT_KEY`(비우면 토스 공식 샘플에 공개됐던 시험용 키. 토스가 막으면 개발자센터에서 받은 `test_ck_` 키로 바꿉니다). **시크릿 키는 앱에 넣지 않습니다.**
- 승인: 결제창에서 돌아오면 홈페이지가 Worker `/pay/confirm` 을 부르고, Worker 가 주문 금액을 맞춰 본 뒤 토스에 승인을 부탁합니다. 승인돼야 '결제 완료'가 되고, 그 전 주문('미결제')은 사장님 목록·메일·첫 주문 자리·3060 작업에 들어가지 않습니다. 자세한 것은 worker/README.md.
- DB·Worker 가 연결되지 않은 빌드에서는 승인하지 않습니다. 이때 실제(`live_`) 키를 넣으면 결제창이 열리지 않습니다.
- `VITE_` 값에 비밀 키(`test_sk_`·`live_sk_`·`sb_secret_` 등)를 넣으면 빌드가 멈춥니다.
- 카드 입력칸을 직접 만들지 않습니다(Cloudflare 무료 약관, 카드 정보 미수집 원칙).
- 이용약관·배송·취소·환불: `#/terms`, `#/terms?tab=refund` · 문구는 `src/config/terms.ts` (가격·택배비를 바꾸면 여기도 같이)
- 확인: `node scripts/verify-payment.cjs`(가짜 결제창으로 우리 화면), `node scripts/verify-toss-return.cjs`(돌아온 뒤 승인 화면), `node scripts/verify-toss-window.cjs`(진짜 토스 결제창이 뜨는지, 인터넷 필요)

## 우편번호 찾기·내 주소

- 주문서의 [우편번호 찾기]는 카카오 우편번호 서비스(무료, 키 없음)를 주문서 안에 펼칩니다(`src/lib/postcode.ts`). 열리지 않으면 주소를 직접 적습니다. 아래 'Powered by kakao' 표기는 가리지 않습니다.
- 주문 주소는 `(10364) 도로명 주소 상세 주소` 한 줄로 저장합니다. 반값택배는 GS25 점포 이름, 방문 수령은 빈 값.
- '내 주소'는 손님이 [내 주소로 저장]을 눌렀을 때만 그 브라우저에 남고(`src/lib/address-book.ts`), ✕·로그아웃·탈퇴로 지워집니다. 서버로 보내지 않습니다.
- 첫 주문 할인은 우편번호를 빼고 주소를 비교합니다 → `schema_batch20.sql` 을 `schema_batch19.sql` 다음에 실행.
- 확인: `node scripts/verify-address.cjs`

## 주문 정보 보관 동의·자동 파기

- 손님이 (선택) 보관에 동의하면 마지막 주문일부터 3년, 아니면 출고·배송 완료 4개월 뒤에 이름·연락처·이메일·주소·요청사항·명함 정보를 지웁니다. 취소한 주문은 14일, 결제하지 않은 주문은 30일 뒤.
- 주문번호·상품·금액·날짜는 전자상거래법에 따라 5년, 문의 글은 3년 남깁니다. 결제한 주문의 이름·연락처·주소는 지울 때 `trade_records` 로 옮겨 5년 뒤 지웁니다. 앱에서는 읽을 수 없고, 확인할 일이 있으면 Supabase 대시보드에서만 봅니다.
- 지우기: Worker 가 매일 새벽 `copybox_purge_due_personal_info()`(최신: `schema_batch33.sql`)를 부릅니다. **Worker 를 새로 배포하기 전에 `schema_batch33.sql` 까지 먼저 실행**합니다.
- 기간·문구: `src/config/retention.ts` · DB 함수 · 처리방침 세 곳을 함께 고칩니다. 시안(데모) 모드는 손님 브라우저에만 저장하므로 자동으로 지우지 않습니다.
- 3년이 되기 30일 전에 손님께 메일로 한 번 알립니다(`schema_batch22.sql`, `worker/src/info-notice.ts`). Worker 의 `AUTO_MAIL` 이 `on` 이고 `RESEND_API_KEY`·`MAIL_FROM` 이 있을 때만 보냅니다. 이메일이 없는 손님은 내 주문 화면의 날짜로만 봅니다. 시험: `scripts/verify-info-notice.mjs`
- 재주문용 파일·시안: 손님이 정보 보관과 파일 보관에 모두 동의하면 [보관]이 켜진 채 시작해 마지막 주문 3년 뒤까지 두고(사장님이 끌 수 있음) 손님 정보와 함께 지웁니다. 탈퇴하면 바로 지웁니다(`schema_batch25.sql`·`schema_batch33.sql`). 동의 문구는 `src/config/consents.ts`.
- 사장님이 [출고]나 [배송 완료]를 눌러야 4개월이 시작됩니다.
- 정보를 지운 손님은 지난 주문을 알아볼 수 없어 첫 주문 할인을 다시 받을 수 있습니다(50가족 한도는 그대로).
- 시험: `scripts/verify-retention-db.mjs`(로컬 PostgreSQL)

## 제주·섬 추가 요금 (32차)

- 우체국 창구 등기소포는 제주도 육지와 같은 요금, GS25 반값택배는 제주·울릉도·연평도·백령도 점포만 +1,700원입니다(2026-12-25 공식 화면 확인, 주소는 `src/config/delivery.ts`).
- 점포 이름에 제주·서귀포·울릉·연평·백령이 있으면 저절로 더하고 DB도 확인합니다. 이름에 안 드러나는 점포는 손님이 체크합니다.
- `supabase/schema_batch32.sql` 은 24차 뒤에 실행합니다. 24차를 다시 실행했으면 32차와 33차도 다시 실행하세요.
- `supabase/schema_batch35.sql` 은 33차 뒤에 실행합니다. 안료 잉크 혼합 주문의 컬러 쪽 번호와 손님이 흑백으로 뽑기로 한 쪽 번호를 저장합니다.
- `supabase/schema_batch38.sql` 은 37차 뒤에 실행합니다. 후기를 쓴 손님에게 주는 사진 명함: 받은 후기인지 DB가 정해 공개 화면에 표시합니다. 그림은 손님 기기에서 만들고(`src/lib/photo-card.ts`), 휴대폰은 바로 저장, PC는 QR(`#/p?k=열쇠`)로 휴대폰에 옮깁니다. QR은 `worker/README.md` 'QR로 파일 받기'와 같은 서버를 씁니다.
- `supabase/schema_batch36.sql` 은 35차 뒤에 실행합니다. 끝난 주문 파일을 3060·NAS에 보관하고 R2에서 지우는 장부입니다(`docs/order-file-vault-api.md`).
- `supabase/schema_batch37.sql` 은 36차 뒤에 실행합니다. 3060이 만든 시안·인쇄 파일과 손님 정보도 기간이 끝나면 지우라고 알립니다. 9차·21차·33차·36차를 다시 실행하면 37차도 다시 실행합니다.
- `supabase/schema_batch43.sql` 은 41차(와 42차) 뒤에 실행합니다. 손님이 시안을 기다릴 때 보는 진행 상태(게이지·앞에 기다리는 손님 수)와, 확정한 시안이 용지와 안 맞을 때 다시 고르기입니다. Worker·홈페이지보다 먼저 실행합니다. 시험: `scripts/verify-proof-progress.mjs`(문구·Worker), `scripts/verify-proof-progress-db.mjs`(로컬 PostgreSQL), `scripts/verify-proof-progress.cjs`(화면).
- `supabase/schema_batch44.sql` 은 43차 뒤, 45차(결제·환불)보다 먼저 실행합니다. Worker·홈페이지보다도 먼저입니다. 8차·9차·37차·43차를 다시 실행하면 44차도 다시 실행합니다.
- `supabase/schema_batch45.sql` 은 44차(취소할 수 있는 때) 뒤에 실행합니다. 새 온라인 주문이 '미결제'로 시작하고, 토스 승인·환불 기록(`order_payments`)이 생깁니다. Worker·홈페이지보다 먼저 실행합니다. 시험: `scripts/verify-toss-approve.mjs`(로컬 PostgreSQL), `scripts/verify-toss-return.cjs`(화면).

## 접수와 취소 (44차)

- 사장님이 관리자 화면에서 [접수]를 눌러야 인쇄 파일이 나옵니다. 모든 상품이 같습니다. 접수 전에는 파일 받기·백업 목록이 막히고(`src/config/accept.ts`, 화면과 Worker가 같이 씀), AI 명함의 인쇄 파일 작업도 접수할 때 3060에 맡깁니다.
- 시안을 만드는 상품은 시안을 만드는 데 손님 파일이 필요해서, 시안을 확정한 뒤부터 접수할 때까지만 막습니다.
- 손님은 접수 전이면 [주문 취소]로 바로 취소하고, 접수 뒤에는 [취소 요청]을 한 번 보냅니다. 사장님이 받아 주거나 거절합니다. 만들 수 없는 주문과 카피박스 잘못은 접수 뒤에도 사장님이 취소할 수 있습니다.
- 바로 취소할 수 있는지는 DB `copybox_cancel_block` 과 앱 `src/lib/cancel.ts` 두 곳이 같은 규칙입니다. 실제 취소와 환불은 Worker `/orders/cancel`(45차)이 합니다.
- 시험: `scripts/verify-accept-cancel-db.mjs`(로컬 PostgreSQL), `scripts/verify-accept-cancel.cjs`(화면), `scripts/verify-file-vault.mjs`(파일 잠금).

### 안료 잉크 인쇄용 파일
- 손님이 [흑백으로 뽑기]를 고르거나 본문 PDF가 여러 개면, 관리 화면을 열어 둔 브라우저가 인쇄용 PDF를 미리 만듭니다(`src/lib/print-file/`). 새로 고치면 다시 만들고, 서버에는 올리지 않습니다.
- 고른 쪽만 흑백 그림(600dpi, 사진이 많으면 300~400dpi)으로 바꾸고 나머지 쪽은 원본을 그대로 둡니다. PDFium 과 pdf.js 두 프로그램으로 쪽수·글자·그림·색을 원본과 비교해, 하나라도 다르면 파일을 내주지 않고 [원본 받기]를 권합니다.
- 컬러 쪽 번호와 쪽수는 손님 브라우저가 적어 보낸 값이라, 관리 화면이 원본의 색 있는 쪽을 다시 셉니다(`order-check.ts`, 혼합 주문 모두). 원본이 주문서보다 많으면 크게 알리고 인쇄용 파일을 내주지 않습니다.
- 글꼴이 파일 안에 없거나 암호가 걸린 PDF는 바꾸지 않습니다. 손님 화면에서도 고를 때 막습니다.
- 확인: `node scripts/verify-print-file.cjs`(일부러 망가뜨린 파일 잡기, 4분쯤), `node scripts/verify-gray-pages.cjs`(손님 화면부터 관리 화면까지).

## 제본·표지·포장·무게 (24차)

금액이 걸린 값은 앱과 DB(`schema_batch24.sql`)를 **함께** 고칩니다.

- 한 권 최대 162장: `src/config/pricing.ts` 의 `BINDING_BOOK_MAX` 와 `copybox_binding_volumes()`. 손님이 [한 권으로 만들기]를 고르면 링 한계(크리스탈링 252장, 와이어링 225장)까지 한 권입니다. 나눌 쪽은 `orders.volume_ends`, 메모는 요청 사항 앞에 붙습니다.
- 표지: 일반 종이 80g / 아트지 200g, 단면 / 양면. 단가는 `src/config/cover.ts` 와 `copybox_cover_price()`.
- 무게 여유 8%: `src/config/delivery.ts` 의 `marginPercent` 와 `copybox_parcel_basis()`.
- 방문 수령 포장: 처음은 [포장 없이](0원), 고르면 택배와 같은 포장비(봉투 800원, 상자마다 1,000원).
- 완성 사진 5장, [찾으러 오세요 알리기]: 문구는 `src/lib/ready-notice.ts`. 자동으로 보내지 않고 문자 앱을 열거나 복사만 합니다. 캐비닛 위치·비밀번호는 저장하지 않습니다. 사진 올린 시각·알린 시각·받은 시각만 주문에 남습니다.
- 제본 실물 사진: `src/assets/binding/` 에 `coil.jpg`·`wire.jpg` 를 넣고 배포하면 그림 대신 사진이 나옵니다.
- 시험: `scripts/verify-print-options.cjs`, `scripts/verify-pickup-confirm.cjs`(화면), `scripts/verify-first-order-db.mjs`(앱과 DB 금액 비교)

## 파일 저작권 확인

- 파일을 올리면 파일 칸 맨 아래 [필수] 체크를 해야 다음 단계와 주문으로 넘어갑니다. 문구와 버전은 `src/config/copyright.ts`, 책임 조항은 `src/config/terms.ts` 의 '이용자가 올린 파일'입니다. 문구를 고치면 버전 날짜도 바꿉니다.
- 체크한 시각은 DB가 찍어 `orders.copyright_confirmed_at`·`copyright_version` 에 남깁니다(`schema_batch23.sql`). 체크 없는 주문에는 DB가 손님 파일을 붙이지 않습니다. **앱을 Supabase 에 연결하기 전에 먼저 실행**합니다.
- 시험: `scripts/verify-copyright.cjs`(화면), `scripts/verify-copyright-db.mjs`(로컬 PostgreSQL)

## 첫 주문 할인 켜기 (지금은 꺼짐)

출력·제본비 10,000원 이상이면 2,000원, 가족마다 첫 주문 한 번, 처음 50가족까지. `schema_batch19.sql` 을 실행해도 꺼진 채로 들어갑니다.

- 켜기: Supabase SQL Editor 에서 `update public.first_order_promo set enabled = true;` (끄기는 `false`). 앱을 다시 배포할 필요 없이 바로 바뀝니다.
- 켜기 전에: 시험 주문을 지우거나 취소하고(지난 주문·50가족에 셈), 개인정보 처리방침의 이용 목적에 '첫 주문 할인 중복 확인(연락처·배송지)'을 넣습니다.
- 몇 가족이 썼는지: `select count(*) from public.orders where first_order_discount and status <> 'canceled';`
- 숫자를 바꾸면 `src/config/first-order.ts` 와 DB `copybox_first_order_basis()` 를 함께 고칩니다.
- 시험: `scripts/verify-first-order.cjs`(화면), `scripts/verify-first-order-db.mjs`(로컬 PostgreSQL)

## Supabase 적용 순서

1. 카피박스 전용 Supabase 프로젝트 생성 → **빈 새 프로젝트**면 `node scripts/build-db-setup.mjs 저장할파일.sql` 로 전체를 한 파일로 묶어 한 번에 실행합니다
   (중간에 실패하면 전부 되돌아갑니다. 시험: `scripts/verify-db-setup.mjs`). 이미 쓰는 DB에는 새로 생긴 차수만 번호 순서로 실행합니다.
   `supabase/schema.sql` → `supabase/schema_batch4.sql` → `supabase/schema_batch5.sql` → `supabase/schema_batch6.sql` → `supabase/schema_batch7.sql`
   - `schema_batch5.sql` 은 새 주문 금액을 DB가 단가표로 다시 계산해 검증하고(위조 방지), 결제·시안 상태를 초기값으로 고정합니다.
   - `schema_batch7.sql` 은 여러 파일 한 권(본문 순서)·표지 따로(본문과 같은 장당 단가)·스프링 제본만 받도록 검증을 바꿉니다.
   - **단가를 바꾸면** `src/config/*` 와 `copybox_validate_new_order()`(가장 최근 것은 `schema_batch24.sql`) 숫자를 함께 고쳐야 합니다.
2. Authentication > Sign In / Providers 에서 **Anonymous sign-ins 켜기** — 비회원 손님은 주문 직전에 익명 계정이 자동으로 만들어집니다
   (같은 기기·브라우저에서 주문 이력이 이어짐). 남용 방지를 위해 Rate limits·CAPTCHA 도 켜 두세요.
3. Authentication > Users 에서 사장님 이메일·비밀번호 계정을 만들고 `staff_members` 에 등록 → `#/admin` 에서 그 계정으로 로그인. **MFA(TOTP)** 권장
4. Cloudflare R2 + 파일 Worker 배포(`worker/README.md`) → `supabase/schema_batch6.sql` 실행 → `VITE_FILES_API_URL` 설정
   (카카오·네이버·구글 로그인은 추후)
   나머지 `schema_batch8.sql` 부터는 번호 순서대로 모두 실행합니다. `schema_batch12.sql` 은 DB 백업 기록용(`tools/db-backup/README.md`), `schema_batch13.sql` 은 주문 사본용(`worker/README.md`)입니다.
5. 앱 환경변수(`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_FILES_API_URL`) 설정 후 배포. 로그인 토큰을 환경변수로 넣지 마세요(공개 사이트에 그대로 노출됩니다).
   - Supabase **Settings > API Keys** 의 공개 키(`sb_publishable_…`)를 `VITE_SUPABASE_ANON_KEY` 에 넣습니다. 비밀 키(`sb_secret_…`)는 Worker 에만 넣습니다.
     예전 `anon`·`service_role` 키는 2027년 초에 없어지니 새로 넣지 않습니다. 시험: `scripts/verify-supabase-keys.mjs`
   - 손님에게 열기 전에는 Cloudflare Pages 의 **Preview** 환경변수에만 넣습니다. Production 에 넣으면 copybox.newdnp.com 이 바로 실제 주문을 받습니다.

6. **개인정보 처리방침(`#/privacy`) 맞추기**: `src/config/privacy.ts` 의 `DB_REGION` 을 채우고, 주문 사본(D1)·메일(Resend)을 켤 때 `ORDER_COPY_ON`·`MAIL_ON` 을 `true` 로. 토스페이먼츠·택배사·명함 인쇄소도 쓰기 전에 추가합니다.

## 시안에서 아직 비어 있는 값 (실제 정보 대기)

- 실제 매장 정보(주소·전화·영업시간·카카오톡 채널): `src/config/store.ts` 의 `STORE`
- 스프링 사이즈별 세부 단가표: `src/config/pricing.ts` 의 `BINDING_OPTIONS`
- 카피박스 전용 Supabase 키·R2 버킷: `.env`
