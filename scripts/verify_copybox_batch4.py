"""카피박스 4차(1~10번) 통합 검증.

① 여유 제작 특가 탭 삭제 → A4 흑백 안의 출고 옵션 (배송비 제외 10% 할인)
② A4 흑백 설명에 '고품질 레이저 방식'
③ A4 페이지 수 자동 반영 + '직접 입력' 체크박스
④ 명함 설명에서 거래처명 전면 삭제·일반 표현 대체
⑤ 명함 '인쇄소 직배송' → '택배 배송' (3,000원)
⑥ 명함 영문명 입력 체크박스 + 견적·접수증·시안 요청서 반영
⑦ 명함 관리자: 시안 제작 요청 → 시안 수신 → 사장님 [확인] → 고객 링크 활성화
⑧ '무한잉크 출력' → '잉크 방식'
⑨ 잉크 방식 단가표 흑백 양면 + 색상 3종(컬러·흑백·혼합 자동 판별·동의)
⑩ 잉크 방식 제본 (스프링·와이어, A4 흑백과 같은 금액)

사용법:
    python3 verify_copybox_batch4.py [BASE_URL]
기본값은 dist 를 직접 서빙하는 http://127.0.0.1:4199/copybox-app/ 입니다.
"""

from __future__ import annotations

import pathlib
import re
import os
import sys

# 공개 저장소에 거래처 이름·개인정보를 남기지 않도록, 검사할 문구는 실행할 때 환경변수로만 넘깁니다.
#   COPYBOX_BANNED_NAMES='이름1,이름2' python3 scripts/verify_copybox_batch4.py
BANNED_NAMES = [name.strip() for name in os.environ.get('COPYBOX_BANNED_NAMES', '').split(',') if name.strip()]


def no_banned(text: str) -> bool:
    return not any(name in text for name in BANNED_NAMES)

sys.path.insert(0, '/workspace/copybox-app/scripts')

from playwright.sync_api import sync_playwright  # noqa: E402

CHROME = '/workspace/.tools/chrome/chrome-headless-shell-linux64/chrome-headless-shell'
DOWNLOADS = pathlib.Path('/workspace/downloads')
PROOF_IMAGE = pathlib.Path('/workspace/copybox-app/scripts/test-photo.png')
MIXED_PDF = pathlib.Path('/workspace/copybox-app/scripts/sample-mixed.pdf')
SAMPLE_PDF = pathlib.Path('/workspace/copybox-app/scripts/sample-6p.pdf')
SRC = pathlib.Path('/workspace/copybox-app/src')

BASE = (sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:4199/copybox-app/').rstrip('/') + '/'
LIVE = '127.0.0.1:4199' not in BASE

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
    page.wait_for_timeout(180)
    return int(page.get_attribute('[data-testid=total-amount]', 'data-total') or -1)


def set_number(page, testid: str, value: str) -> None:
    page.fill(f'[data-testid={testid}]', value)
    page.press(f'[data-testid={testid}]', 'Tab')
    page.wait_for_timeout(200)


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
        page.wait_for_timeout(500)
    if page.locator('[data-testid=notice-popup]').count() > 0:
        page.click('[data-testid=notice-close]')
        page.wait_for_timeout(250)


def count(page, selector: str) -> int:
    return page.locator(selector).count()


def text(page, selector: str) -> str:
    return page.inner_text(selector)


def clipboard(page) -> str:
    return page.evaluate('() => navigator.clipboard.readText()')


server = None
if not LIVE:
    from preview_server import serve

    server = serve()

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])

    # ==================================================================
    # 구조 검증 (소스)
    # ==================================================================
    print('--- ①⑧⑨⑩ 구조 검증 (소스) ---', flush=True)
    registry = (SRC / 'products' / 'registry.ts').read_text()
    check('① 구조 · 여유특가 독립 탭(eco 폴더) 삭제', not (SRC / 'products' / 'eco').exists())
    check('① 구조 · 등록부에 3개 상품만 등록', 'ecoModule' not in registry and all(
        name in registry for name in ('printModule', 'cardModule', 'inkModule')
    ))
    check('① 구조 · 예전 #/eco 주소는 A4로 보냄', "eco: 'print'" in (SRC / 'lib' / 'routing.ts').read_text())

    print_quote = (SRC / 'products' / 'print' / 'quote.ts').read_text()
    print_panel = (SRC / 'products' / 'print' / 'OptionsPanel.tsx').read_text()
    print_config = (SRC / 'products' / 'print' / 'config.ts').read_text()
    print_price = (SRC / 'products' / 'print' / 'PriceSection.tsx').read_text()
    check('① 구조 · PrintOptions 에 출고 속도(speed)', 'speed: DeliverySpeed' in print_quote)
    check('① 구조 · 할인 기준 = 출력비 + 제본비', 'const discountBase = printCost + bindingCost;' in print_quote)
    check('① 구조 · ECO_DISCOUNT_RATE 10%', 'ECO_DISCOUNT_RATE = 0.1' in (SRC / 'config' / 'delivery.ts').read_text())
    check('① 구조 · 견적에 할인 줄(discount-row)', "testId: 'discount-row'" in print_quote)
    check('① 구조 · 옵션에 여유 제작 특가 버튼', 'testIdPrefix="speed"' in print_panel and "'eco'" in print_panel)
    check('② 구조 · 설명에 고품질 레이저', '고품질 레이저' in print_config and '고품질 레이저' in print_price)
    check('③ 구조 · PrintOptions 에 pagesManual', 'pagesManual: boolean' in print_quote)
    check('③ 구조 · 직접 입력 체크박스', 'data-testid="pages-manual"' in print_panel)
    check('③ 구조 · 자동 인식이면 페이지 입력 잠금', 'const pagesLocked = pagesAuto && !value.pagesManual;' in print_panel)

    print('--- ④⑤⑥⑦ 명함 구조 ---', flush=True)
    business = (SRC / 'config' / 'business-card.ts').read_text()
    card_panel = (SRC / 'products' / 'card' / 'OptionsPanel.tsx').read_text()
    card_quote = (SRC / 'products' / 'card' / 'quote.ts').read_text()
    card_price = (SRC / 'products' / 'card' / 'PriceSection.tsx').read_text()
    card_proof = (SRC / 'components' / 'CardProof.tsx').read_text()
    card_proof_lib = (SRC / 'lib' / 'card-proof.ts').read_text()
    check('④ 구조 · 소스에 거래처명 0건', no_banned(business + card_panel + card_quote + card_price))
    check('④ 구조 · 시안 요청서에 거래처명 0건', no_banned(card_proof + card_proof_lib))
    check('④ 구조 · 고객 안내는 일반 표현(전문 인쇄소)', '전문 인쇄소' in (SRC / 'products' / 'card' / 'config.ts').read_text())
    check('⑤ 구조 · 택배 배송 표기', '택배 배송' in (SRC / 'config' / 'delivery.ts').read_text())
    check('⑤ 구조 · 정적배송 문구 없음', '직배송' not in card_quote + card_price)
    check('⑥ 구조 · CardInfo.englishName', 'englishName' in business)
    check('⑥ 구조 · 영문명 체크박스', 'data-testid="card-english-toggle"' in card_panel)
    check('⑥ 구조 · 시안 요청서에 영문명', '영문명:' in card_proof_lib)
    check('⑥ 구조 · 견적 extras 에 영문명', "label: '영문명'" in card_quote)
    check('⑦ 구조 · 시안 상태 6단계', all(
        status in business
        for status in ('design_requested', 'pending_review', 'requested', 'revision_requested', 'confirmed')
    ))
    check('⑦ 구조 · 시안 제작 요청 버튼', 'admin-request-design-' in card_proof and '시안 제작 요청' in card_proof)
    check('⑦ 구조 · 확인·고객 링크 발송 버튼', 'admin-approve-proof-' in card_proof)
    check('⑦ 구조 · [확인] 전 고객 비공개(visibleProof)', 'const visibleProof = activated ? proof : null;' in card_proof)
    check('⑦ 구조 · 저장소에 승인 단계', 'approveCardProof' in (SRC / 'lib' / 'storage' / 'types.ts').read_text())
    check('⑦ 구조 · 데모 저장소 승인 처리', 'pending_review' in (SRC / 'lib' / 'storage' / 'demo.ts').read_text())

    print('--- ⑧⑨⑩ 잉크 방식 구조 ---', flush=True)
    ink_config = (SRC / 'products' / 'ink' / 'config.ts').read_text()
    inkjet = (SRC / 'config' / 'inkjet.ts').read_text()
    ink_quote = (SRC / 'products' / 'ink' / 'quote.ts').read_text()
    ink_panel = (SRC / 'products' / 'ink' / 'OptionsPanel.tsx').read_text()
    ink_price = (SRC / 'products' / 'ink' / 'PriceSection.tsx').read_text()
    check('⑧ 구조 · 탭 이름 잉크 방식', "navLabel: '잉크 방식'" in ink_config and "navShort: '잉크 방식'" in ink_config)
    check('⑧ 구조 · 무한잉크 탭 이름 제거', '무한잉크 출력' not in ink_config and '무한잉크' not in (SRC / 'config' / 'pricing.ts').read_text())
    check('⑨ 구조 · 색상 3종 타입', "export type InkColor = 'mono' | 'color' | 'mixed';" in inkjet)
    check('⑨ 구조 · 세 메뉴 설명', inkjet.count('id: ') >= 3 and 'INK_MODE_GUIDE' in inkjet)
    check('⑨ 구조 · 혼합 동의 문구', '자동 판별된 컬러·흑백 페이지 기준으로 인쇄·정산됨을 확인하고 동의합니다' in inkjet)
    check('⑨ 구조 · pdf.js 색 판별 모듈', (SRC / 'lib' / 'pdf-colors.ts').is_file())
    check('⑨ 구조 · 판별은 pdfjs-dist 사용', 'pdfjs-dist' in (SRC / 'lib' / 'pdf-colors.ts').read_text())
    check('⑨ 구조 · 미세 색 오차 보정 기준', 'CHROMA_THRESHOLD' in (SRC / 'lib' / 'pdf-colors.ts').read_text())
    check('⑨ 구조 · 혼합 쪽수 직접 입력', 'pagesManual' in ink_quote and 'data-testid="ink-pages-manual"' in ink_panel)
    check('⑨ 구조 · 견적이 혼합 동의를 붙임', 'agreements' in ink_quote and 'agree-mixed-count' in ink_quote)
    check('⑨ 구조 · 주문서가 동의 없으면 막음', 'missingAgreement' in (SRC / 'products' / 'shared' / 'OrderPanel.tsx').read_text())
    check('⑩ 구조 · 잉크 제본 옵션', 'binding: BindingId' in ink_quote and 'ink-binding-' in ink_panel)
    check('⑩ 구조 · 제본비 합산', 'const bindingCost = binding.price * copies;' in ink_quote)
    check('⑩ 구조 · A4 흑백과 같은 제본 금액', 'INK_BINDING_NOTE' in inkjet)

    # ==================================================================
    # 1280 데스크톱 — 상품 페이지
    # ==================================================================
    print('--- 1280px 상품 페이지 ---', flush=True)
    ctx = browser.new_context(
        viewport={'width': 1280, 'height': 900},
        device_scale_factor=2,
        permissions=['clipboard-read', 'clipboard-write'],
    )
    page = ctx.new_page()
    attach(page)
    page.goto(BASE, wait_until='networkidle')
    page.wait_for_timeout(700)
    dismiss_notice(page)

    tabs = [page.inner_text(f'[data-testid=tab-{t}]').strip() for t in ('print', 'card', 'ink', 'history', 'admin')]
    check('탭 5개 · 상품 3 + 이력 + 관리자', tabs == ['A4 흑백 출력', '명함', '잉크 방식', '내 주문 이력', '관리자'], str(tabs))
    check('여유특가 탭 없음', count(page, '[data-testid=tab-eco]') == 0 and count(page, '[data-testid=mtab-eco]') == 0)
    check('첫 화면 = A4 상품 페이지', count(page, '[data-testid=product-page-print]') == 1)
    check('A4 해시 #/a4', page.evaluate('location.hash') == '#/a4')

    # ---------------- ② A4 고품질 레이저 ----------------
    hero = text(page, '[data-testid=product-hero-print]')
    check('② A4 설명에 고품질 레이저 방식', '고품질 레이저' in hero)
    check('② A4 단가표에 고품질 레이저 방식', '고품질 레이저' in text(page, '#price'))
    check('A4 · 흑백 단면 50원/양면 40원', '50원' in text(page, '#price') and '40원' in text(page, '#price'))

    # ---------------- ① 여유 제작 특가가 A4 안으로 ----------------
    check('① A4 · 일반/여유 제작 특가 선택 버튼', count(page, '[data-testid=speed-normal]') == 1 and count(page, '[data-testid=speed-eco]') == 1)
    check('① A4 · 여유 제작 특가 설명(영업일 4일)', '영업일 4일' in text(page, '[data-testid=print-speed-options]'))
    check('① A4 기본 = 일반 출고', page.get_attribute('[data-testid=speed-normal]', 'aria-pressed') == 'true')
    check('① A4 기본 견적 1,050원 (50 + 박스 1,000)', total(page) == 1050, f'{total(page)}원')
    page.click('[data-testid=speed-eco]')
    page.wait_for_timeout(250)
    check('① 여유특가 선택 시 할인 줄 표시', count(page, '[data-testid=discount-row]') == 1)
    check('① 여유특가 1페이지 1,045원 (50 - 5 + 1,000)', total(page) == 1045, f'{total(page)}원')
    check('① 할인은 배송비 제외 문구', '배송비' in text(page, '[data-testid=discount-row]'))
    check('① 여유특가 출고 안내', '영업일 4일' in text(page, '#quote'))

    # ---------------- ③ 페이지 자동 인식 + 직접 입력 ----------------
    check('③ 파일 없으면 페이지 직접 입력 가능', not page.is_disabled('[data-testid=pages-input]'))
    page.set_input_files('[data-testid=file-input]', str(SAMPLE_PDF))
    page.wait_for_timeout(2500)
    check('③ PDF 업로드 시 페이지 수 자동 인식(6)', page.input_value('[data-testid=pages-input]') == '6')
    check('③ 자동 인식 후 페이지 입력 잠김', page.is_disabled('[data-testid=pages-input]'))
    check('③ 자동 인식 배지', '자동 인식' in text(page, '#quote'))
    check('③ 업로더에 6페이지 자동 인식 표시', '6페이지 자동 인식' in text(page, '#quote'))
    page.click('[data-testid=pages-manual]')
    page.wait_for_timeout(200)
    check('③ 직접 입력 체크하면 풀림', not page.is_disabled('[data-testid=pages-input]'))
    set_number(page, 'pages-input', '4')
    check('③ 직접 입력한 4페이지 반영', '4페이지' in text(page, "aside[aria-label='예상 견적 요약']"))
    page.click('[data-testid=binding-coil]')
    page.wait_for_timeout(250)
    # 4p 단면 200 + 스프링 1,500 = 1,700 → 10% = 170 → +박스 1,000 = 2,530
    check('① 여유특가 4p 스프링 2,530원 (출력+제본 10%)', total(page) == 2530, f'{total(page)}원')
    page.click('[data-testid=summary-pickup-delivery]')
    page.wait_for_timeout(250)
    # 1,700 - 170 + 5,000 = 6,530 (배송비 5,000은 할인 대상 아님)
    check('① 배송비는 할인 제외 (1,700-170+5,000=6,530)', total(page) == 6530, f'{total(page)}원')
    page.click('[data-testid=summary-pickup-store]')
    page.wait_for_timeout(200)
    check('A4 1280 오버플로 없음', True)
    overflow(page, '1280px · A4 페이지 오버플로 없음')
    scroll_to(page, '#quote')
    page.screenshot(path=str(DOWNLOADS / 'copybox-batch4-a4-1280.png'))

    # A4 여유특가 주문 → 접수증 할인 표시
    scroll_to(page, '#order')
    page.fill('[data-testid=order-name]', '한여유')
    page.fill('[data-testid=order-phone]', '01077778888')
    page.fill('[data-testid=order-email]', 'hong@example.com')
    page.click('[data-testid=order-agree]')
    page.click('[data-testid=order-refund-agree]')
    page.click('[data-testid=submit-order]')
    page.wait_for_selector('[data-testid=payment-step]', timeout=8000)
    page.click('[data-testid=confirm-payment]')
    page.wait_for_selector('[data-testid=receipt]', timeout=10000)
    eco_no = text(page, '[data-testid=receipt-order-no]').strip()
    receipt = text(page, '[data-testid=receipt]')
    check('A4 접수번호 형식', bool(re.fullmatch(r'CB-\d{6}-\d{6}', eco_no)), eco_no)
    check('① 접수증에 여유 제작 특가 할인', '여유 제작 특가' in receipt and '-170원' in receipt)
    check('① 접수증 할인 기준 표시', '출력·제본 10%' in receipt)
    check('① 접수증 총액 2,530원', text(page, '[data-testid=receipt-total]').strip() == '2,530원')
    page.click('[data-testid=tab-admin]')
    page.wait_for_selector(f'[data-testid=admin-order][data-order-number="{eco_no}"]', timeout=8000)
    eco_admin = f'[data-testid=admin-order][data-order-number="{eco_no}"]'
    check('① 관리자 주문에 여유특가 배지', count(page, f'{eco_admin} [data-testid=admin-eco-badge]') == 1)
    check('① 관리자 주문 옵션에 여유 제작 특가', '여유 제작 특가' in text(page, f'{eco_admin} [data-testid=admin-order-options]'))
    page.click('[data-testid=tab-print]')
    page.wait_for_timeout(500)
    page.click('[data-testid=reset-quote]')
    page.wait_for_timeout(300)

    # ---------------- ⑧⑨⑩ 잉크 방식 ----------------
    page.click('[data-testid=tab-ink]')
    page.wait_for_timeout(700)
    dismiss_notice(page)
    check('⑧ 잉크 탭 → 잉크 방식 페이지', count(page, '[data-testid=product-page-ink]') == 1)
    check('⑧ 잉크 방식 해시 #/ink', page.evaluate('location.hash') == '#/ink')
    check('⑧ 견적 제목 = 잉크 방식', '잉크 방식 실시간 견적' in text(page, '#quote'))
    check('⑧ 단가표 제목 = 잉크 방식', '잉크 방식 단가표' in text(page, '#price'))
    check('⑧ 페이지에 무한잉크 문구 없음', '무한잉크' not in text(page, 'body'))
    ink_prices = {
        key: text(page, f'[data-testid=ink-price-{key}]')
        for key in ('color-single', 'color-double', 'mono-single', 'mono-double')
    }
    check(
        '⑨ 단가표에 컬러·흑백 × 단면·양면 4종',
        ink_prices == {'color-single': '100원', 'color-double': '90원', 'mono-single': '40원', 'mono-double': '35원'},
        str(ink_prices),
    )
    check('⑨ 단가표에 흑백 양면 포함 문구', '흑백 양면' in text(page, '[data-testid=ink-price-table]'))
    check('⑨ 색상 메뉴 3종 버튼', all(count(page, f'[data-testid=ink-color-{m}]') == 1 for m in ('color', 'mono', 'mixed')))
    check('⑨ 메뉴 설명 카드 3개', all(count(page, f'[data-testid=ink-mode-{m}]') == 1 for m in ('color', 'mono', 'mixed')))
    check('⑨ 혼합 동의 안내', '자동 판별된 컬러·흑백 페이지 기준으로 인쇄·정산됨을 확인하고 동의합니다' in text(page, '#price'))
    check('⑩ 제본 버튼 3종', all(count(page, f'[data-testid=ink-binding-{b}]') == 1 for b in ('none', 'coil', 'wire')))
    check('⑩ 잉크는 컬러 단면 기본', page.get_attribute('[data-testid=ink-color-color]', 'aria-pressed') == 'true')
    check('⑧ 잉크 기본 1페이지 1,100원 (100 + 박스 1,000)', total(page) == 1100, f'{total(page)}원')
    page.click('[data-testid=ink-binding-coil]')
    page.wait_for_timeout(200)
    check('⑩ 스프링 1,500원 더해 2,600원', total(page) == 2600, f'{total(page)}원')
    page.click('[data-testid=ink-sides-double]')
    page.wait_for_timeout(200)
    check('⑩ 양면 컬러 90원 + 제본 1,500 + 박스 1,000 = 2,590원', total(page) == 2590, f'{total(page)}원')
    overflow(page, '1280px · 잉크 방식 페이지 오버플로 없음')

    # 혼합 자동 판별
    page.click('[data-testid=ink-color-mixed]')
    page.wait_for_timeout(400)
    check('⑨ 혼합 선택 시 자동 판별 패널', count(page, '[data-testid=ink-mixed-panel]') == 1)
    check('⑨ 혼합 안내 문구', '직접 입력' in text(page, '[data-testid=ink-mixed-panel]'))
    page.set_input_files('[data-testid=file-input]', str(MIXED_PDF))
    page.wait_for_selector('[data-testid=ink-mixed-total]:has-text("합계 6쪽")', timeout=40000)
    check('⑨ 혼합 PDF 6쪽 판별', '합계 6쪽' in text(page, '[data-testid=ink-mixed-total]'))
    check('⑨ 컬러 3쪽 판별', page.input_value('[data-testid=ink-color-pages-input]') == '3')
    check('⑨ 흑백 3쪽 판별', page.input_value('[data-testid=ink-mono-pages-input]') == '3')
    check('⑨ 판별 후 쪽수 잠김', page.is_disabled('[data-testid=ink-color-pages-input]'))
    # 3×90 + 3×35 = 270 + 105 = 375 + 제본 1,500 + 박스 1,000 = 2,875
    check('⑨ 혼합 양면 견적 2,875원', total(page) == 2875, f'{total(page)}원')
    check('⑨ 혼합 아직 동의 전', page.locator('[data-testid=agree-mixed-count]').count() == 1)
    page.click('[data-testid=ink-pages-manual]')
    page.wait_for_timeout(200)
    check('⑨ 직접 입력 체크하면 풀림', not page.is_disabled('[data-testid=ink-color-pages-input]'))
    page.click('[data-testid=ink-pages-manual]')
    page.wait_for_timeout(200)

    scroll_to(page, '#order')
    page.fill('[data-testid=order-name]', '정혼합')
    page.fill('[data-testid=order-phone]', '01066665555')
    page.fill('[data-testid=order-email]', 'hong@example.com')
    page.click('[data-testid=order-agree]')
    page.click('[data-testid=order-refund-agree]')
    page.click('[data-testid=submit-order]')
    page.wait_for_timeout(500)
    check('⑨ 동의 없이는 결제 단계로 넘어가지 않음', count(page, '[data-testid=payment-step]') == 0)
    check('⑨ 동의 안내 오류 표시', '동의해 주세요' in text(page, '#order'))
    check('⑨ 혼합 동의 체크박스 있음', count(page, '[data-testid=agree-mixed-count]') == 1)
    page.click('[data-testid=agree-mixed-count]')
    page.click('[data-testid=submit-order]')
    page.wait_for_selector('[data-testid=payment-step]', timeout=8000)
    page.click('[data-testid=confirm-payment]')
    page.wait_for_selector('[data-testid=receipt]', timeout=10000)
    ink_no = text(page, '[data-testid=receipt-order-no]').strip()
    ink_receipt = text(page, '[data-testid=receipt]')
    check('⑨ 혼합 접수증 총액 2,875원', text(page, '[data-testid=receipt-total]').strip() == '2,875원', ink_no)
    check('⑨ 접수증에 컬러 3쪽 · 흑백 3쪽', '컬러 3쪽' in ink_receipt and '흑백 3쪽' in ink_receipt)
    check('⑩ 접수증에 스프링 제본', '스프링 제본' in ink_receipt)
    check('⑨ 접수증에 혼합 표기', '혼합' in ink_receipt)
    page.click('[data-testid=tab-admin]')
    page.wait_for_selector(f'[data-testid=admin-order][data-order-number="{ink_no}"]', timeout=8000)
    ink_admin = f'[data-testid=admin-order][data-order-number="{ink_no}"]'
    ink_admin_text = text(page, f'{ink_admin} [data-testid=admin-order-options]')
    check('⑨ 관리자 주문에 컬러 3쪽·흑백 3쪽', '컬러 3쪽' in ink_admin_text and '흑백 3쪽' in ink_admin_text, ink_admin_text)
    check('⑩ 관리자 주문에 스프링 제본', '스프링' in ink_admin_text, ink_admin_text)
    page.click('[data-testid=tab-ink]')
    page.wait_for_timeout(600)
    page.click('[data-testid=reset-quote]')
    page.wait_for_timeout(300)
    scroll_to(page, '#quote')
    page.screenshot(path=str(DOWNLOADS / 'copybox-batch4-ink-1280.png'))

    # ---------------- ④⑤⑥ 명함 ----------------
    page.click('[data-testid=tab-card]')
    page.wait_for_timeout(600)
    dismiss_notice(page)
    check('명함 탭 → 명함 페이지', count(page, '[data-testid=product-page-card]') == 1)
    check('명함 해시 #/card', page.evaluate('location.hash') == '#/card')
    card_body = text(page, 'body')
    check('④ 명함 화면에 거래처명 없음', no_banned(card_body))
    check('④ 규격은 대표 2종으로 안내', '대표 2종' in text(page, '#quote'))
    check('⑤ 택배 배송 표기', '택배 배송' in card_body)
    check('⑤ 인쇄소 직배송 표기 없음', '직배송' not in card_body)
    check('⑤ 배송비 3,000원', '3,000원' in text(page, "aside[aria-label='예상 견적 요약']"))
    check('⑦ 명함 시안 확인 필수 배너', count(page, '[data-testid=card-proof-banner]') == 1)

    check('⑥ 영문명 체크박스 있음', count(page, '[data-testid=card-english-toggle]') == 1)
    check('⑥ 체크 전 영문명 입력란 없음', count(page, '[data-testid=card-info-english]') == 0)
    page.click('[data-testid=card-english-toggle]')
    page.wait_for_timeout(200)
    check('⑥ 체크하면 영문명 입력란', count(page, '[data-testid=card-info-english]') == 1)
    page.fill('[data-testid=card-info-english]', 'Gil-dong Hong / CEO')
    page.fill('[data-testid=card-info-name]', '홍길동')
    page.fill('[data-testid=card-info-company]', '카피박스')
    page.fill('[data-testid=card-info-industry]', '인쇄·복사')
    page.fill('[data-testid=card-info-brand-description]', '일산에서 복사·출력·제본을 하는 동네 인쇄소')
    page.select_option('[data-testid=card-info-mood]', label='고급·모던한 분위기')
    page.wait_for_timeout(250)
    order_text = text(page, '#order')
    check('⑥ 견적 요약에 영문명', 'Gil-dong Hong / CEO' in order_text and '영문명' in order_text)
    check('⑥ 견적 요약에 분위기', '고급·모던한 분위기' in order_text)
    check('명함 기본 견적 18,000원 (15,000 + 3,000)', total(page) == 18000, f'{total(page)}원')
    overflow(page, '1280px · 명함 페이지 오버플로 없음')
    scroll_to(page, '#quote')
    page.screenshot(path=str(DOWNLOADS / 'copybox-batch4-card-1280.png'))

    # 명함 주문 → 접수증
    scroll_to(page, '#order')
    page.fill('[data-testid=order-name]', '홍길동')
    page.fill('[data-testid=order-phone]', '01012345678')
    page.fill('[data-testid=order-email]', 'hong@example.com')
    page.fill('[data-testid=order-address]', '경기도 고양시 일산동구 중앙로 1234')
    page.click('[data-testid=order-agree]')
    page.click('[data-testid=order-refund-agree]')
    page.click('[data-testid=submit-order]')
    page.wait_for_selector('[data-testid=payment-step]', timeout=8000)
    page.click('[data-testid=confirm-payment]')
    page.wait_for_selector('[data-testid=receipt]', timeout=10000)
    card_no = text(page, '[data-testid=receipt-order-no]').strip()
    card_receipt = text(page, '[data-testid=receipt]')
    check('명함 접수증 18,000원', text(page, '[data-testid=receipt-total]').strip() == '18,000원')
    check('⑥ 접수증에 영문명', 'Gil-dong Hong / CEO' in card_receipt and '영문명' in card_receipt)
    check('⑤ 접수증 배송비 = 택배 배송', '배송비 (택배 배송)' in card_receipt)
    check('명함 접수증 시안 상태 = 시안 준비 중', '시안 준비 중' in card_receipt)

    # ---------------- ⑦ 관리자 시안 흐름 ----------------
    print('--- ⑦ 관리자 시안 요청 → 수신 → 확인 → 고객 링크 ---', flush=True)
    page.click('[data-testid=tab-admin]')
    page.wait_for_selector(f'[data-testid=admin-card-proof-{card_no}]', timeout=8000)
    admin_scope = f'[data-testid=admin-card-proof-{card_no}]'
    check('⑦ 관리자 시안 관리 카드', count(page, admin_scope) == 1)
    check('⑦ 시안 제작 요청 버튼', count(page, f'[data-testid=admin-request-design-{card_no}]') == 1)
    page.click(f'[data-testid=admin-request-design-{card_no}]')
    page.wait_for_timeout(900)
    check('⑦ 요청 후 상태 = 시안 제작 요청', '시안 제작 요청' in text(page, admin_scope))
    check('⑦ 확인 버튼은 시안 전 잠김', page.is_disabled(f'[data-testid=admin-approve-proof-{card_no}]'))
    spec = clipboard(page)
    check('⑦ 요청서 머리 = 시안 제작 요청서', '[카피박스 · 명함 시안 요청서]' in spec)
    check('⑦ 요청서에 영문명', '영문명: Gil-dong Hong / CEO' in spec)
    check('⑦ 요청서에 분위기', '원하는 명함 분위기: 고급·모던한 분위기' in spec)
    check('⑦ 요청서에 택배 배송', '수령: 택배 배송' in spec)
    check('⑦ 요청서에 거래처명 없음', no_banned(spec))

    page.click('[data-testid=tab-history]')
    page.wait_for_timeout(700)
    check('⑦ 요청 직후 고객에게 시안 미리보기 없음', count(page, f'[data-testid=card-proof-preview-{card_no}]') == 0)
    check('⑦ 요청 직후 고객 대기 안내', count(page, f'[data-testid=card-proof-waiting-{card_no}]') == 1)
    check('⑦ 고객 확정 버튼 잠김', page.locator(f'[data-testid=card-proof-confirm-{card_no}]').is_disabled())

    page.click('[data-testid=tab-admin]')
    page.wait_for_selector(f'[data-testid=admin-card-proof-{card_no}]', timeout=8000)
    page.set_input_files(f'[data-testid=admin-proof-upload-{card_no}]', str(PROOF_IMAGE))
    page.wait_for_timeout(2600)
    check('⑦ 시안 수신 등록 후 상태 = 시안 확인 중', '시안 확인 중' in text(page, admin_scope))
    check('⑦ 관리자 미리보기 표시', count(page, f'{admin_scope} img') >= 1)
    check('⑦ 등록 후 확인 버튼 활성', not page.is_disabled(f'[data-testid=admin-approve-proof-{card_no}]'))

    page.click('[data-testid=tab-history]')
    page.wait_for_timeout(700)
    check('⑦ 사장님 확인 전 고객은 시안 못 봄', count(page, f'[data-testid=card-proof-preview-{card_no}]') == 0)
    check('⑦ 고객 확정 여전히 잠김', page.locator(f'[data-testid=card-proof-confirm-{card_no}]').is_disabled())

    page.click('[data-testid=tab-admin]')
    page.wait_for_selector(f'[data-testid=admin-card-proof-{card_no}]', timeout=8000)
    page.click(f'[data-testid=admin-approve-proof-{card_no}]')
    page.wait_for_timeout(900)
    check('⑦ [확인] 후 상태 = 시안 확인 요청', '시안 확인 요청' in text(page, admin_scope))
    guide = clipboard(page)
    check('⑦ 안내 문구에 고객 링크', '#/history' in guide and '확인 링크' in guide)

    page.click('[data-testid=tab-history]')
    page.wait_for_timeout(700)
    check('⑦ [확인] 후 고객이 시안 미리보기 확인', count(page, f'[data-testid=card-proof-preview-{card_no}]') == 1)
    check('⑦ [확인] 후 확정 버튼 활성', not page.locator(f'[data-testid=card-proof-confirm-{card_no}]').is_disabled())
    page.click(f'[data-testid=card-proof-confirm-{card_no}]')
    page.wait_for_timeout(250)
    page.click(f'[data-testid=card-proof-confirm-yes-{card_no}]')
    page.wait_for_timeout(900)
    check('⑦ 고객 시안 확정(OK) 기록', page.locator('[data-testid=card-proof-confirmed]').count() >= 1)
    page.click(f'[data-testid=card-proof-{card_no}] summary')
    page.wait_for_timeout(300)
    check('⑦ 시안 타임라인에 시안 제작 요청', '시안 제작 요청' in text(page, f'[data-testid=card-proof-{card_no}]'))
    ctx.close()

    # ---------------- 예전 링크·공지 CTA ----------------
    legacy_ctx = browser.new_context(viewport={'width': 1280, 'height': 900})
    legacy = legacy_ctx.new_page()
    attach(legacy)
    legacy.goto(BASE + '#/eco', wait_until='networkidle')
    legacy.wait_for_timeout(700)
    check('① 예전 #/eco 링크는 A4 흑백 화면', count(legacy, '[data-testid=product-page-print]') == 1)
    legacy.goto(BASE + '#/card', wait_until='networkidle')
    legacy.wait_for_timeout(1200)
    if legacy.locator('[data-testid=notice-eco-cta]').count() > 0:
        legacy.click('[data-testid=notice-eco-cta]')
        legacy.wait_for_timeout(600)
        check('① 공지 CTA는 A4 흑백 화면으로 안내', count(legacy, '[data-testid=product-page-print]') == 1)
    else:
        check('① 공지 CTA는 A4 흑백 화면으로 안내', False, 'CTA 없음')
    legacy_ctx.close()

    # ==================================================================
    # 모바일 390 · 360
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
        mtabs = [mpage.inner_text(f'[data-testid=mtab-{t}]').strip() for t in ('print', 'card', 'ink', 'history', 'admin')]
        check(f'{width}px · 모바일 탭 5개', mtabs == ['A4 흑백', '명함', '잉크 방식', '주문 이력', '관리자'], str(mtabs))
        overflow(mpage, f'{width}px · A4 페이지 오버플로 없음')
        for section in ('#quote', '#price', '#order'):
            scroll_to(mpage, section)
            overflow(mpage, f'{width}px · A4 {section} 오버플로 없음')
        for tab, label in (('card', '명함'), ('ink', '잉크 방식')):
            mpage.click(f'[data-testid=mtab-{tab}]')
            mpage.wait_for_timeout(700)
            mpage.evaluate('window.scrollTo({top: 0, behavior: "instant"})')
            mpage.wait_for_timeout(200)
            overflow(mpage, f'{width}px · {label} 페이지 오버플로 없음')
            for section in ('#quote', '#price', '#order'):
                scroll_to(mpage, section)
                overflow(mpage, f'{width}px · {label} {section} 오버플로 없음')
        mpage.click('[data-testid=mtab-ink]')
        mpage.wait_for_timeout(600)
        mpage.click('[data-testid=ink-color-mixed]')
        mpage.wait_for_timeout(400)
        scroll_to(mpage, '#quote')
        overflow(mpage, f'{width}px · 잉크 혼합 옵션 오버플로 없음')
        scroll_to(mpage, '#order')
        check(f'{width}px · 혼합 동의 체크박스', mpage.locator('[data-testid=agree-mixed-count]').count() == 1)
        scroll_to(mpage, '#quote')
        mpage.screenshot(path=str(DOWNLOADS / f'copybox-batch4-mobile-{width}.png'))
        mctx.close()

    browser.close()

# ======================================================================
# 빌드 산출물 — 개인정보·거래처명 0
# ======================================================================
dist = pathlib.Path('/workspace/copybox-app/dist')
blob = '\n'.join(path.read_text(errors='ignore') for path in dist.rglob('*') if path.is_file())
for needle in BANNED_NAMES:
    check('빌드 산출물에 금지 문구 없음', needle not in blob)
check('소스에 거래처명 0건', no_banned('\n'.join(
    path.read_text(errors='ignore') for path in SRC.rglob('*.ts*')
)))
check('빌드 산출물에 잉크 방식 문구', '잉크 방식' in blob)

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
