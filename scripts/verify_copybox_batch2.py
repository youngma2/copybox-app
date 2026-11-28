"""카피박스 2차 일괄 수정 1~3번 검증.

① 메뉴별(교재·명함) 탭·자동 견적·상품 설명 완전 독립 분리
② 긴 스크롤 혼합 제거 — 선택한 메뉴 내용만 단독 표시
③ 명함 사이즈 성원애드피아 대표 2종(90×50 · 86×52)만 제공

사용법:
    python3 verify_copybox_batch2.py [BASE_URL]
기본값은 dist 를 직접 서빙하는 http://127.0.0.1:4199/copybox-app/ 입니다.
"""

from __future__ import annotations

import pathlib
import re
import sys

sys.path.insert(0, '/workspace/copybox-app/scripts')

from playwright.sync_api import sync_playwright  # noqa: E402

CHROME = '/workspace/.tools/chrome/chrome-headless-shell-linux64/chrome-headless-shell'
DOWNLOADS = pathlib.Path('/workspace/downloads')
PROOF_IMAGE = pathlib.Path('/workspace/copybox-app/scripts/test-photo.png')
SRC = pathlib.Path('/workspace/copybox-app/src')

BASE = (sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:4199/copybox-app/').rstrip('/') + '/'

checks: list[str] = []
failures: list[str] = []


def check(label: str, ok: bool, detail: str = '') -> None:
    checks.append(f"{'PASS' if ok else 'FAIL'} · {label}{(' · ' + detail) if detail else ''}")
    if not ok:
        failures.append(label)
    print(checks[-1], flush=True)


CONSOLE: list[str] = []
BAD: list[str] = []


def attach(page) -> None:
    page.on('console', lambda m: CONSOLE.append(f'{m.type}: {m.text}') if m.type == 'error' else None)
    page.on('pageerror', lambda e: CONSOLE.append(f'pageerror: {e}'))
    page.on('response', lambda r: BAD.append(f'{r.status} {r.url}') if r.status >= 400 else None)


OVERFLOW_JS = """() => ({
  doc: document.documentElement.scrollWidth,
  body: document.body.scrollWidth,
  win: window.innerWidth,
  offenders: Array.from(document.querySelectorAll('*'))
    .filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && (r.right > window.innerWidth + 1 || r.left < -1);
    })
    .slice(0, 5)
    .map((el) => `${el.tagName.toLowerCase()}.${(el.className || '').toString().slice(0, 36)}`)
})"""


def overflow(page, label: str) -> None:
    data = page.evaluate(OVERFLOW_JS)
    ok = data['doc'] <= data['win'] and data['body'] <= data['win']
    check(label, ok, f"doc={data['doc']} body={data['body']} win={data['win']} {data['offenders']}")


def total(page) -> int:
    page.wait_for_timeout(150)
    return int(page.get_attribute('[data-testid=total-amount]', 'data-total') or -1)


def set_number(page, testid: str, value: str) -> None:
    page.fill(f'[data-testid={testid}]', value)
    page.press(f'[data-testid={testid}]', 'Tab')
    page.wait_for_timeout(180)


def scroll_to(page, selector: str) -> None:
    page.evaluate(
        """(sel) => {
            document.documentElement.style.scrollBehavior = 'auto';
            const el = document.querySelector(sel);
            if (!el) return;
            window.scrollTo({top: el.getBoundingClientRect().top + window.scrollY - 70, behavior: 'instant'});
        }""",
        selector,
    )
    page.wait_for_timeout(300)


def dismiss_notice(page) -> None:
    if page.locator('[data-testid=notice-popup]').count() == 0:
        page.wait_for_timeout(700)
    if page.locator('[data-testid=notice-popup]').count() > 0:
        page.click('[data-testid=notice-close]')
        page.wait_for_timeout(250)


def count(page, selector: str) -> int:
    return page.locator(selector).count()


server = None
if '127.0.0.1:4199' in BASE:
    from preview_server import serve

    server = serve()

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])

    # ==================================================================
    # ① 탭·상품 설명 완전 독립 — 구조(파일) 검증
    # ==================================================================
    print('--- ① 구조 검증 (소스) ---', flush=True)
    registry = (SRC / 'products' / 'registry.ts').read_text()
    check('구조 · 상품 등록부 registry.ts 존재', 'PRODUCT_MODULES' in registry)
    for product in ('print', 'card'):
        folder = SRC / 'products' / product
        check(f'구조 · {product} 폴더 분리', folder.is_dir())
        for name in ('config.ts', 'quote.ts', 'OptionsPanel.tsx', 'PriceSection.tsx', 'Page.tsx'):
            check(f'구조 · {product}/{name} 있음', (folder / name).is_file())
    check('구조 · 등록부에 두 상품 등록(탭이 목록을 따라감)', 'printModule' in registry and 'cardModule' in registry)
    check(
        '구조 · 예전 단일 설정(config/products.ts) 제거',
        not (SRC / 'config' / 'products.ts').exists(),
    )
    check(
        '구조 · 예전 혼합 컴포넌트 제거(OptionsCard·PriceTable·SummaryCard·ProductPage)',
        not any(
            (SRC / 'components' / name).exists()
            for name in ('OptionsCard.tsx', 'PriceTable.tsx', 'SummaryCard.tsx', 'ProductPage.tsx', 'OrderSection.tsx')
        ),
    )
    card_quote_src = (SRC / 'products' / 'card' / 'quote.ts').read_text()
    print_quote_src = (SRC / 'products' / 'print' / 'quote.ts').read_text()
    check('구조 · 명함 계산기에 A4 옵션 없음', 'color' not in card_quote_src.split('interface CardOptions')[1].split('}')[0])
    check('구조 · A4 계산기에 명함 옵션 없음', 'cardPaper' not in print_quote_src.split('interface PrintOptions')[1].split('}')[0])

    # ==================================================================
    # 1280 데스크톱 — 두 상품 페이지
    # ==================================================================
    print('--- 1280px 두 상품 페이지 ---', flush=True)
    ctx = browser.new_context(
        viewport={'width': 1280, 'height': 900},
        device_scale_factor=2,
        permissions=['clipboard-read', 'clipboard-write'],
    )
    page = ctx.new_page()
    attach(page)
    page.goto(BASE, wait_until='networkidle')
    page.wait_for_timeout(600)
    dismiss_notice(page)

    tabs = [page.inner_text(f'[data-testid=tab-{t}]').strip() for t in ('print', 'card', 'history', 'admin')]
    check('탭 4개 · 상품 2 + 이력 + 관리자', tabs == ['A4 출력 · 제본', '명함', '내 주문 이력', '관리자'], str(tabs))
    check('첫 화면 = A4 상품 페이지만 마운트', count(page, '[data-testid=product-page-print]') == 1 and count(page, '[data-testid=product-page-card]') == 0)
    check('A4 페이지 해시 #/a4', page.evaluate('location.hash') == '#/a4')

    # --- A4 페이지: A4 내용만 ---
    check('A4 · A4 실시간 견적 제목', 'A4 출력 실시간 견적' in page.inner_text('#quote'))
    check('A4 · A4 단가표', 'A4 인쇄 단가표' in page.inner_text('#price'))
    check('A4 · 여유특가 배너', page.is_visible('[data-testid=eco-banner]'))
    check('A4 · 여유특가 옵션', count(page, '[data-testid=speed-eco]') == 1)
    check('A4 · 옵션에 다른 상품 버튼 없음', count(page, '[data-testid=product-card]') == 0 and count(page, '[data-testid=product-print]') == 0)
    for selector in (
        '[data-testid=card-proof-banner]',
        '[data-testid=card-units-input]',
        '[data-testid=card-paper-snow250]',
        '[data-testid=card-size-standard]',
        '[data-testid=card-price-table]',
        '[data-testid=card-paper-price-list]',
    ):
        check(f'A4 · 명함 요소 없음 ({selector})', count(page, selector) == 0)
    price_text = page.inner_text('#price')
    check('A4 · 단가표에 명함 안내 섞이지 않음', '명함' not in price_text, price_text[:60].replace('\n', ' '))
    check('A4 · 명함 소개 문구 없음', '시안부터 만들어 드립니다' not in page.inner_text('[data-testid=product-hero-print]'))
    overflow(page, '1280px · A4 페이지 오버플로 없음')

    # A4 견적 계산
    page.click('[data-testid=color-mono]')
    set_number(page, 'pages-input', '4')
    page.click('[data-testid=sides-double]')
    check('A4 · 흑백 양면 4페이지 = 160원', total(page) == 160, f'{total(page)}원')
    page.click('[data-testid=binding-coil]')
    check('A4 · 스프링 더해 1,660원', total(page) == 1660, f'{total(page)}원')
    page.click('[data-testid=speed-eco]')
    check('A4 · 여유특가 10% 할인 1,644원', total(page) == 1644, f'{total(page)}원')
    page.click('[data-testid=speed-normal]')

    # --- ② 명함 탭으로 이동: 명함 내용만 ---
    page.click('[data-testid=tab-card]')
    page.wait_for_timeout(600)
    dismiss_notice(page)
    check('② 명함 탭 → 명함 페이지만 마운트', count(page, '[data-testid=product-page-card]') == 1 and count(page, '[data-testid=product-page-print]') == 0)
    check('명함 페이지 해시 #/card', page.evaluate('location.hash') == '#/card')
    check('명함 탭 활성', page.get_attribute('[data-testid=tab-card]', 'aria-current') == 'page')
    check('명함 · 명함 실시간 견적 제목', '명함 실시간 견적' in page.inner_text('#quote'))
    check('명함 · 명함 단가표', '명함 단가표' in page.inner_text('#price'))
    check('명함 · 시안 확인 배너', page.is_visible('[data-testid=card-proof-banner]'))
    check('명함 · 소개 문구가 명함 것', '시안부터 만들어 드립니다' in page.inner_text('[data-testid=product-hero-card]'))
    for selector in (
        '[data-testid=color-mono]',
        '[data-testid=color-color]',
        '[data-testid=sides-single]',
        '[data-testid=binding-coil]',
        '[data-testid=pages-input]',
        '[data-testid=copies-input]',
        '[data-testid=speed-eco]',
        '[data-testid=eco-banner]',
        '[data-testid=eco-price-table]',
    ):
        check(f'명함 · A4 전용 요소 없음 ({selector})', count(page, selector) == 0)
    check('명함 · A4 단가표 없음', 'A4 인쇄 단가표' not in page.inner_text('#price'))
    body_card = page.inner_text('body')
    check('명함 · 여유특가 선택지 없음', '여유 제작 특가 (영업일' not in body_card)
    overflow(page, '1280px · 명함 페이지 오버플로 없음')

    # --- ③ 명함 사이즈 2종 ---
    options_scope = 'section[aria-labelledby=card-options-title]'
    size_buttons = page.locator(f'{options_scope} [data-testid^=card-size-]')
    size_ids = page.evaluate(
        """(sel) => Array.from(document.querySelectorAll(sel + ' [data-testid^=card-size-]'))
            .map((el) => el.getAttribute('data-testid'))""",
        options_scope,
    )
    check('③ 명함 규격 버튼 정확히 2개', size_buttons.count() == 2, str(size_ids))
    check('③ 규격 = standard(90×50) · mini(86×52)', size_ids == ['card-size-standard', 'card-size-mini'], str(size_ids))
    check('③ 90 × 50 mm 표시', '90 × 50 mm' in page.inner_text(options_scope))
    check('③ 86 × 52 mm 표시', '86 × 52 mm' in page.inner_text(options_scope))
    check('③ 다른 규격 없음(90×54·89×50 등)', not any(x in page.inner_text(options_scope) for x in ('90 × 54', '89 × 50', '55 × 90')))
    check('③ 기본 선택 = 표준(90×50)', page.get_attribute('[data-testid=card-size-standard]', 'aria-pressed') == 'true')

    # 기본 금액 (표준)
    check('명함 · 기본 200매 15,000원', total(page) == 15000, f'{total(page)}원')
    summary = page.inner_text("aside[aria-label='예상 견적 요약']")
    check('명함 · 요약에 90 × 50 mm', '90 × 50 mm' in summary)

    # 86×52 선택 → 같은 금액, 규격만 바뀜
    page.click('[data-testid=card-size-mini]')
    page.wait_for_timeout(200)
    check('③ 카드형 선택됨', page.get_attribute('[data-testid=card-size-mini]', 'aria-pressed') == 'true')
    check('③ 카드형 금액 동일(15,000원)', total(page) == 15000, f'{total(page)}원')
    summary = page.inner_text("aside[aria-label='예상 견적 요약']")
    check('③ 요약에 86 × 52 mm 반영', '86 × 52 mm' in summary, summary[:80].replace('\n', ' '))
    check('③ 카드형 안내 88 × 54 mm 작업', '88 × 54 mm' in page.inner_text(options_scope))

    # 명함 금액 계산 (면·도수·지류)
    page.click('[data-testid=card-print-single1]')
    check('명함 · 단면 흑백 11,000원', total(page) == 11000, f'{total(page)}원')
    page.click('[data-testid=card-print-double4]')
    check('명함 · 양면 컬러 21,000원', total(page) == 21000, f'{total(page)}원')
    page.click('[data-testid=card-print-single4]')
    page.click('[data-testid=card-paper-arte310]')
    check('명함 · 아르떼 310g 단면 컬러 24,000원', total(page) == 24000, f'{total(page)}원')
    page.click('[data-testid=card-paper-snow250]')
    scroll_to(page, '#quote')
    page.screenshot(path=str(DOWNLOADS / 'copybox-batch2-card-1280.png'))

    # --- ① 상품별 견적·옵션 독립 (탭 왕복) ---
    page.click('[data-testid=tab-print]')
    page.wait_for_timeout(500)
    check('① A4 탭 복귀 시 A4 옵션 유지(4페이지·양면·스프링)', page.get_attribute('[data-testid=pages-input]', 'value') == '4' or page.input_value('[data-testid=pages-input]') == '4')
    check('① A4 복귀 견적 = 1,660원 (명함 금액과 무관)', total(page) == 1660, f'{total(page)}원')
    check('① A4 복귀 시 명함 요소 없음', count(page, '[data-testid=card-size-standard]') == 0)
    page.click('[data-testid=tab-card]')
    page.wait_for_timeout(500)
    check('① 명함 복귀 시 명함 옵션 유지(86×52)', page.get_attribute('[data-testid=card-size-mini]', 'aria-pressed') == 'true')
    check('① 명함 복귀 견적 = 15,000원', total(page) == 15000, f'{total(page)}원')

    # --- ③ 카드형 주문 → 접수증·관리자 규격 표기 ---
    scroll_to(page, '#order')
    page.fill('[data-testid=order-name]', '박규격')
    page.fill('[data-testid=order-phone]', '01088887777')
    page.fill('[data-testid=order-email]', 'size@example.com')
    page.fill('[data-testid=order-notes]', '카드형 86×52로 부탁드려요.')
    page.click('[data-testid=order-agree]')
    page.click('[data-testid=submit-order]')
    page.wait_for_selector('[data-testid=payment-step]', timeout=8000)
    page.click('[data-testid=confirm-payment]')
    page.wait_for_selector('[data-testid=receipt]', timeout=10000)
    order_no = page.inner_text('[data-testid=receipt-order-no]').strip()
    check('③ 접수번호 형식', bool(re.fullmatch(r'CB-\d{6}-\d{6}', order_no)), order_no)
    check('③ 접수증 금액 15,000원', page.inner_text('[data-testid=receipt-total]').strip() == '15,000원')
    check('③ 접수증에 86 × 52 mm 규격', '86 × 52 mm' in page.inner_text('[data-testid=receipt]'))
    check('② 접수증은 명함 페이지에만 보임', count(page, '[data-testid=product-page-print]') == 0)

    page.click('[data-testid=tab-print]')
    page.wait_for_timeout(500)
    check('② A4 탭에 명함 접수증 따라오지 않음', count(page, '[data-testid=receipt]') == 0)
    page.click('[data-testid=tab-card]')
    page.wait_for_timeout(500)
    check('② 명함 탭으로 돌아오면 접수증 유지', count(page, '[data-testid=receipt]') == 1)

    # 관리자 시안 요청서 규격
    page.click('[data-testid=tab-admin]')
    page.wait_for_selector(f'[data-testid=admin-card-proof-{order_no}]', timeout=8000)
    page.wait_for_timeout(300)
    page.click(f'[data-testid=admin-request-spec-{order_no}]')
    page.wait_for_timeout(400)
    spec = page.evaluate('() => navigator.clipboard.readText()')
    check('③ 시안 요청서에 작업 88×54mm', '작업 사이즈: 88×54mm' in spec, spec[:80].replace('\n', ' '))
    check('③ 시안 요청서에 재단 86×52mm', '재단 사이즈: 86×52mm' in spec)
    page.click('[data-testid=tab-history]')
    page.wait_for_selector(f'[data-testid=card-proof-{order_no}]', timeout=8000)
    check('③ 이력에 86 × 52 mm 규격', '86 × 52 mm' in page.inner_text(f'[data-order-number="{order_no}"]'))

    # --- ② 한 번에 한 상품만 (다른 상품 섹션 없음) ---
    page.goto(BASE + '#/card', wait_until='networkidle')
    page.wait_for_timeout(700)
    dismiss_notice(page)
    section_ids = page.evaluate("() => Array.from(document.querySelectorAll('main section[id]')).map((el) => el.id)")
    check('② 명함 페이지 섹션 = 명함 것만', section_ids == ['top', 'quote', 'price', 'store', 'reviews', 'faq', 'order'], str(section_ids))
    check('② A4 페이지 #eco 섹션 없음', 'eco' not in section_ids)
    page.screenshot(path=str(DOWNLOADS / 'copybox-batch2-card-top.png'))
    ctx.close()

    # ==================================================================
    # 모바일 390 · 360 — 두 상품 페이지 오버플로·탭
    # ==================================================================
    for width, height in ((390, 844), (360, 740)):
        mctx = browser.new_context(
            viewport={'width': width, 'height': height},
            device_scale_factor=2,
            is_mobile=True,
            has_touch=True,
        )
        mpage = mctx.new_page()
        attach(mpage)
        mpage.goto(BASE, wait_until='networkidle')
        mpage.wait_for_timeout(800)
        dismiss_notice(mpage)
        mtabs = [mpage.inner_text(f'[data-testid=mtab-{t}]').strip() for t in ('print', 'card', 'history', 'admin')]
        check(f'{width}px · 모바일 탭 4개', mtabs == ['A4 출력', '명함', '주문 이력', '관리자'], str(mtabs))
        overflow(mpage, f'{width}px · A4 페이지 오버플로 없음')
        for section in ('#quote', '#price', '#store', '#order'):
            scroll_to(mpage, section)
            overflow(mpage, f'{width}px · A4 {section} 오버플로 없음')
        mpage.click('[data-testid=mtab-card]')
        mpage.wait_for_timeout(700)
        mpage.evaluate('window.scrollTo({top: 0, behavior: "instant"})')
        mpage.wait_for_timeout(200)
        overflow(mpage, f'{width}px · 명함 페이지 오버플로 없음')
        for section in ('#quote', '#price', '#order'):
            scroll_to(mpage, section)
            overflow(mpage, f'{width}px · 명함 {section} 오버플로 없음')
        check(f'{width}px · 명함 규격 버튼 2개', mpage.locator('section[aria-labelledby=card-options-title] [data-testid^=card-size-]').count() == 2)
        scroll_to(mpage, '#quote')
        mpage.screenshot(path=str(DOWNLOADS / f'copybox-batch2-card-{width}.png'))
        mctx.close()

    browser.close()

# ======================================================================
# 개인정보 0 — 빌드 산출물
# ======================================================================
dist = pathlib.Path('/workspace/copybox-app/dist')
blob = '\n'.join(path.read_text(errors='ignore') for path in dist.rglob('*') if path.is_file())
for needle in ('김영민', '8651-3966', 'youngma2@naver.com', '010-8651'):
    check(f'빌드 산출물에 "{needle}" 없음', needle not in blob)

print()
print(f'총 {len(checks)}개 · 실패 {len(failures)}개')
if CONSOLE:
    print('콘솔 에러:', CONSOLE[:5])
if BAD:
    print('HTTP 실패:', BAD[:5])
check('콘솔 에러 0', not CONSOLE, str(CONSOLE[:3]))
check('HTTP 4xx·5xx 0', not BAD, str(BAD[:3]))

if server is not None:
    server.shutdown()

sys.exit(1 if failures else 0)
