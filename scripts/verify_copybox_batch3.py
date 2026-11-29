"""카피박스 3차 일괄 수정 1~8번 검증.

① A4 출력 흑백 전용 (옵션·단가표에서 컬러 삭제)
② 계산기 안의 타 상품 전환 탭/버튼 완전 제거 (4개 상품 완전 독립)
③ 여유 제작 특가를 A4 중간에서 빼고 별도 탭으로 분리
④ 방문 수령 포장재 드롭박스 (박스 있음 +1,000원 / 박스 없음 0원)
⑤ 명함 인쇄 옵션 단면 컬러 / 양면 컬러 2종
⑥ 명함 정보에 업종 · 회사/브랜드 설명 · 원하는 분위기(5종+직접 입력), 시안 요청서 반영
⑦ 명함 방문 수령 제거 (인쇄소 직배송 3,000원 전용)
⑧ 무한잉크 출력 독립 탭 (안료 잉크 설명 + 컬러/흑백 단가)

사용법:
    python3 verify_copybox_batch3.py [BASE_URL]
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


def text(page, selector: str) -> str:
    return page.inner_text(selector)


server = None
if '127.0.0.1:4199' in BASE:
    from preview_server import serve

    server = serve()

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])

    # ==================================================================
    # 구조 검증 (소스)
    # ==================================================================
    print('--- ② 구조 검증 (소스) ---', flush=True)
    registry = (SRC / 'products' / 'registry.ts').read_text()
    for product in ('print', 'card', 'ink', 'eco'):
        folder = SRC / 'products' / product
        check(f'구조 · {product} 폴더 분리', folder.is_dir())
        for name in ('config.ts', 'quote.ts', 'OptionsPanel.tsx', 'PriceSection.tsx', 'Page.tsx'):
            check(f'구조 · {product}/{name} 있음', (folder / name).is_file())
    check(
        '구조 · 등록부에 4개 상품 등록(탭이 목록을 따라감)',
        all(name in registry for name in ('printModule', 'cardModule', 'inkModule', 'ecoModule')),
    )
    check('② 구조 · 예전 여유특가 공용 컴포넌트(EcoPromo) 제거', not (SRC / 'components' / 'EcoPromo.tsx').exists())
    check('⑧ 구조 · 무한잉크 단가 config 분리(config/inkjet.ts)', (SRC / 'config' / 'inkjet.ts').is_file())

    print_quote = (SRC / 'products' / 'print' / 'quote.ts').read_text()
    print_panel = (SRC / 'products' / 'print' / 'OptionsPanel.tsx').read_text()
    print_price = (SRC / 'products' / 'print' / 'PriceSection.tsx').read_text()
    card_quote = (SRC / 'products' / 'card' / 'quote.ts').read_text()
    card_config = (SRC / 'config' / 'business-card.ts').read_text()
    print_options_block = print_quote.split('interface PrintOptions')[1].split('}')[0]
    card_options_block = card_quote.split('interface CardOptions')[1].split('}')[0]
    check('① 구조 · PrintOptions 에 color 없음', 'color' not in print_options_block, print_options_block.strip()[:60])
    check('① 구조 · A4 단가표 소스에 컬러 단가 없음', 'COLOR' not in print_price and '컬러' not in print_price)
    check('① 구조 · A4 옵션 소스에 컬러 선택 없음', "value === 'color'" not in print_panel and 'colorOptions' not in print_panel)
    check('② 구조 · PrintOptions 에 명함 옵션 없음', 'cardPaper' not in print_options_block)
    check('② 구조 · CardOptions 에 A4 옵션 없음', 'sides' not in card_options_block and 'pages' not in card_options_block)
    check('⑦ 구조 · CardOptions 에 pickup 없음(직배송 전용)', 'pickup' not in card_options_block)
    check('⑤ 구조 · 명함 인쇄 옵션 2종만', "id: 'single4'" in card_config and "id: 'double4'" in card_config)
    check('⑤ 구조 · 단면1도/양면1도 제거', "'single1'" not in card_config and "'double1'" not in card_config)
    check('⑥ 구조 · 명함 정보에 업종·브랜드 설명·분위기', all(k in card_config for k in ('industry', 'brandDescription', 'mood')))
    check('⑥ 구조 · 분위기 5종 + 직접 입력', card_config.count("label: '") >= 5 and 'CARD_MOOD_CUSTOM' in card_config)
    check('⑥ 구조 · 시안 요청서에 업종·분위기 포함', '업종:' in (SRC / 'lib' / 'card-proof.ts').read_text())
    check('④ 구조 · 방문 수령 포장재 설정(1,000원)', 'PICKUP_PACKAGING_FEE = 1000' in (SRC / 'config' / 'delivery.ts').read_text())
    inkjet = (SRC / 'config' / 'inkjet.ts').read_text()
    check('⑧ 구조 · 무한잉크 컬러/흑백 단가 분리', 'mono:' in inkjet and 'color:' in inkjet and 'INK_PAGE_PRICE' in inkjet)
    check('⑧ 구조 · 안료 잉크 특징 문구', '안료' in inkjet and '내수성' in inkjet)

    # ==================================================================
    # 1280 데스크톱 — 4개 상품 페이지
    # ==================================================================
    print('--- 1280px 4개 상품 ---', flush=True)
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

    tabs = [page.inner_text(f'[data-testid=tab-{t}]').strip() for t in ('print', 'card', 'ink', 'eco', 'history', 'admin')]
    check(
        '탭 6개 · 상품 4 + 이력 + 관리자',
        tabs == ['A4 흑백 출력', '명함', '무한잉크 출력', '여유 제작 특가', '내 주문 이력', '관리자'],
        str(tabs),
    )
    check('첫 화면 = A4 상품 페이지만 마운트', count(page, '[data-testid=product-page-print]') == 1)
    check('A4 페이지 해시 #/a4', page.evaluate('location.hash') == '#/a4')

    # ---------------- ① A4 흑백 전용 ----------------
    check('① A4 · 흑백 전용 표시', page.is_visible('[data-testid=print-color-locked]'))
    check('① A4 · 색상 선택 버튼 없음', count(page, '[data-testid=color-mono]') == 0 and count(page, '[data-testid=color-color]') == 0)
    check('① A4 · 옵션에 컬러 문구 없음', '컬러' not in text(page, '#quote'))
    check('① A4 · 단가표에 컬러 없음', '컬러' not in text(page, '#price'))
    check('① A4 · 단가표 컬러 단가 행 없음', count(page, '[data-testid=price-color-single]') == 0 and count(page, '[data-testid=price-color-double]') == 0)
    check('A4 · 흑백 단면 50원/양면 40원 표시', '50원' in text(page, '#price') and '40원' in text(page, '#price'))
    overflow(page, '1280px · A4 페이지 오버플로 없음')

    # ---------------- ② 페이지 안에 상품 전환 없음 ----------------
    for label in ('A4', '명함', '무한잉크', '여유특가'):
        pass
    check('② A4 · 페이지 안에 상품 탭/전환 버튼 없음', count(page, 'main [data-testid^=tab-]') == 0 and count(page, 'main [data-testid^=mtab-]') == 0)
    check('② A4 · 페이지 안 상품 이동 링크 없음', count(page, 'main a[href^="#/"]') == 0)

    # ---------------- ③ A4 중간의 여유특가 제거 ----------------
    check('③ A4 · 여유특가 배너 없음', count(page, '[data-testid=eco-banner]') == 0)
    check('③ A4 · 출고 속도(여유특가) 선택 없음', count(page, '[data-testid=speed-eco]') == 0 and count(page, '[data-testid=speed-normal]') == 0)
    check('③ A4 · #eco 섹션 없음', count(page, '#eco') == 0)
    check('③ A4 · 견적 영역에 여유특가 문구 없음', '여유 제작 특가' not in text(page, '#quote'))
    check('③ A4 · 단가표에 여유특가 표 없음', count(page, '[data-testid=eco-price-table]') == 0)

    # ---------------- ④ 방문 수령 포장재 드롭박스 ----------------
    select_sel = '[data-testid=pickup-packaging-select-summary]'
    check('④ A4 · 방문 수령 시 포장재 드롭박스 표시', count(page, select_sel) == 1)
    labels = page.evaluate(
        "(sel) => Array.from(document.querySelectorAll(sel + ' option')).map((o) => o.textContent.trim())",
        select_sel,
    )
    check('④ 포장재 선택지 2개(박스 있음/없음)', labels == ['박스 있음 (+1,000원)', '박스 없음 (0원)'], str(labels))
    check('④ 기본 포장재 = 박스 있음', page.input_value(select_sel) == 'box')
    check('④ A4 기본 견적 1,050원 (1페이지 50원 + 박스 1,000원)', total(page) == 1050, f'{total(page)}원')

    set_number(page, 'pages-input', '4')
    page.click('[data-testid=sides-double]')
    check('① A4 · 흑백 양면 4페이지 160원 + 박스 1,000원 = 1,160원', total(page) == 1160, f'{total(page)}원')
    page.click('[data-testid=binding-coil]')
    check('A4 · 스프링 더해 2,660원', total(page) == 2660, f'{total(page)}원')

    page.select_option(select_sel, 'none')
    page.wait_for_timeout(200)
    check('④ 박스 없음 → 1,000원 빠져 1,660원', total(page) == 1660, f'{total(page)}원')
    page.select_option(select_sel, 'box')
    page.wait_for_timeout(200)
    check('④ 박스 있음 → 다시 2,660원', total(page) == 2660, f'{total(page)}원')
    check('④ 견적 요약에 포장재 값 표시', '박스 있음' in text(page, "aside[aria-label='예상 견적 요약']"))

    page.click('[data-testid=summary-pickup-delivery]')
    page.wait_for_timeout(250)
    check('④ 택배 선택 시 포장재 드롭박스 숨김', count(page, select_sel) == 0)
    check('A4 · 택배 총액 6,660원 (160 + 1,500 + 5,000)', total(page) == 6660, f'{total(page)}원')
    page.click('[data-testid=summary-pickup-store]')
    page.wait_for_timeout(250)
    check('④ 방문 수령 복귀 시 2,660원', total(page) == 2660, f'{total(page)}원')

    # ---------------- ⑧ 무한잉크 출력 ----------------
    page.click('[data-testid=tab-ink]')
    page.wait_for_timeout(600)
    dismiss_notice(page)
    check('⑧ 무한잉크 탭 → 무한잉크 페이지', count(page, '[data-testid=product-page-ink]') == 1 and count(page, '[data-testid=product-page-print]') == 0)
    check('⑧ 무한잉크 해시 #/ink', page.evaluate('location.hash') == '#/ink')
    check('⑧ 무한잉크 견적 제목', '무한잉크 실시간 견적' in text(page, '#quote'))
    hero_ink = text(page, '[data-testid=product-hero-ink]')
    check('⑧ 안료(피그먼트) 잉크 설명', '안료' in hero_ink and '피그먼트' in hero_ink)
    features = text(page, '[data-testid=ink-features]')
    check('⑧ 번짐·내수성·보존성 설명', all(word in features for word in ('번지지', '내수성', '보존성')))
    check('⑧ 컬러/흑백 선택 있음', count(page, '[data-testid=ink-color-color]') == 1 and count(page, '[data-testid=ink-color-mono]') == 1)
    ink_prices = {
        key: text(page, f'[data-testid=ink-price-{key}]')
        for key in ('color-single', 'color-double', 'mono-single', 'mono-double')
    }
    check(
        '⑧ 무한잉크 단가 4종 (컬러 100/90 · 흑백 40/35)',
        ink_prices == {'color-single': '100원', 'color-double': '90원', 'mono-single': '40원', 'mono-double': '35원'},
        str(ink_prices),
    )
    check('⑧ 단가 기준(시장 조사·원가) 설명', '시세' in text(page, '[data-testid=ink-price-basis]'))
    check('⑧ 무한잉크는 제본 옵션 없음', count(page, '[data-testid=binding-coil]') == 0)
    check('⑧ 무한잉크 기본 = 컬러 단면', page.get_attribute('[data-testid=ink-color-color]', 'aria-pressed') == 'true')
    check('⑧ 무한잉크 기본 견적 1,100원 (100 + 박스 1,000)', total(page) == 1100, f'{total(page)}원')
    set_number(page, 'ink-pages-input', '3')
    check('⑧ 컬러 단면 3페이지 300원 + 1,000원 = 1,300원', total(page) == 1300, f'{total(page)}원')
    page.click('[data-testid=ink-sides-double]')
    check('⑧ 컬러 양면 3페이지 270원 + 1,000원 = 1,270원', total(page) == 1270, f'{total(page)}원')
    page.click('[data-testid=ink-color-mono]')
    check('⑧ 흑백 양면 3페이지 105원 + 1,000원 = 1,105원', total(page) == 1105, f'{total(page)}원')
    check('② 무한잉크 · 페이지 안에 상품 전환 없음', count(page, 'main [data-testid^=tab-]') == 0 and count(page, 'main a[href^="#/"]') == 0)
    overflow(page, '1280px · 무한잉크 페이지 오버플로 없음')
    scroll_to(page, '#quote')
    page.screenshot(path=str(DOWNLOADS / 'copybox-batch3-ink-1280.png'))

    # ---------------- ③ 여유 제작 특가 탭 ----------------
    page.click('[data-testid=tab-eco]')
    page.wait_for_timeout(600)
    dismiss_notice(page)
    check('③ 여유특가 탭 → 여유특가 페이지', count(page, '[data-testid=product-page-eco]') == 1 and count(page, '[data-testid=product-page-ink]') == 0)
    check('③ 여유특가 해시 #/eco', page.evaluate('location.hash') == '#/eco')
    check('③ 여유특가 견적 제목', '여유 제작 특가 실시간 견적' in text(page, '#quote'))
    check('③ 여유특가 A4 전용 요소 없음', count(page, '[data-testid=pages-input]') == 0 and count(page, '[data-testid=sides-single]') == 0)
    check('③ 할인 줄 표시', count(page, '[data-testid=discount-row]') == 1)
    check('③ 인쇄비 10% 할인 문구', '10% 할인' in text(page, '#quote'))
    check('③ 여유특가 단가 45원/36원', text(page, '[data-testid=eco-price-mono-single]') == '45원' and text(page, '[data-testid=eco-price-mono-double]') == '36원')
    check('③ 영업일 4일 기준 안내', '영업일 4일' in text(page, '#quote'))
    check('③ 여유특가 기본 견적 1,045원 (50 - 5 + 박스 1,000)', total(page) == 1045, f'{total(page)}원')
    set_number(page, 'eco-pages-input', '4')
    page.click('[data-testid=eco-sides-double]')
    page.click('[data-testid=eco-binding-coil]')
    check('③ 여유특가 4페이지 양면 스프링 2,644원 (160 - 16 + 1,500 + 1,000)', total(page) == 2644, f'{total(page)}원')
    check('③ 여유특가 포장재 드롭박스', count(page, '[data-testid=pickup-packaging-select-summary]') == 1)
    page.select_option('[data-testid=pickup-packaging-select-summary]', 'none')
    page.wait_for_timeout(200)
    check('③ 포장재 없음 → 1,644원', total(page) == 1644, f'{total(page)}원')
    check('② 여유특가 · 페이지 안에 상품 전환 없음', count(page, 'main [data-testid^=tab-]') == 0 and count(page, 'main a[href^="#/"]') == 0)
    overflow(page, '1280px · 여유특가 페이지 오버플로 없음')
    scroll_to(page, '#quote')
    page.screenshot(path=str(DOWNLOADS / 'copybox-batch3-eco-1280.png'))

    # ---------------- ⑤⑥⑦ 명함 ----------------
    page.click('[data-testid=tab-card]')
    page.wait_for_timeout(600)
    dismiss_notice(page)
    check('명함 탭 → 명함 페이지', count(page, '[data-testid=product-page-card]') == 1 and count(page, '[data-testid=product-page-eco]') == 0)
    check('명함 해시 #/card', page.evaluate('location.hash') == '#/card')
    options_scope = 'section[aria-labelledby=card-options-title]'
    print_ids = page.evaluate(
        """(sel) => Array.from(document.querySelectorAll(sel + ' [data-testid^=card-print-]'))
            .filter((el) => el.tagName === 'BUTTON').map((el) => el.getAttribute('data-testid'))""",
        options_scope,
    )
    check('⑤ 명함 인쇄 옵션 2개', print_ids == ['card-print-single4', 'card-print-double4'], str(print_ids))
    check('⑤ 단면 컬러/양면 컬러 표기', '단면 컬러' in text(page, options_scope) and '양면 컬러' in text(page, options_scope))
    check('⑤ 흑백(1도) 옵션 없음', '1도' not in text(page, options_scope) and '흑백' not in text(page, options_scope))

    check('⑥ 업종 입력란', count(page, '[data-testid=card-info-industry]') == 1)
    check('⑥ 회사/브랜드 설명 입력란', count(page, '[data-testid=card-info-brand-description]') == 1)
    check('⑥ 원하는 분위기 드롭박스', count(page, '[data-testid=card-info-mood]') == 1)
    mood_options = page.evaluate(
        "() => Array.from(document.querySelectorAll('[data-testid=card-info-mood] option')).map((o) => o.textContent.trim())"
    )
    check(
        '⑥ 분위기 5종 + 직접 입력',
        mood_options[1:6]
        == [
            '깔끔·정돈된 분위기',
            '차분·신뢰감 있는 분위기',
            '따뜻·친근한 분위기',
            '고급·모던한 분위기',
            '화려·개성 있는 분위기',
        ]
        and '직접 입력' in mood_options,
        str(mood_options),
    )
    page.select_option('[data-testid=card-info-mood]', label='화려·개성 있는 분위기')
    page.wait_for_timeout(200)
    check('⑥ 분위기 선택이 주문 요약에 반영', '화려·개성 있는 분위기' in text(page, '#order'))
    page.select_option('[data-testid=card-info-mood]', label='직접 입력')
    page.wait_for_timeout(150)
    check('⑥ 직접 입력 선택 시 입력란 표시', count(page, '[data-testid=card-info-mood-custom]') == 1)
    page.fill('[data-testid=card-info-mood-custom]', '한지 느낌의 은은한 베이지')
    page.fill('[data-testid=card-info-industry]', '건축 설계')
    page.fill('[data-testid=card-info-brand-description]', '주거·상가 설계를 하는 5인 규모 사무소')
    page.wait_for_timeout(200)
    order_text = text(page, '#order')
    check(
        '⑥ 업종·설명이 주문 요약에 반영',
        '업종' in order_text and '건축 설계' in order_text and '주거·상가 설계를 하는 5인 규모 사무소' in order_text,
    )

    # ⑦ 명함은 직배송만
    check('⑦ 명함 · 방문 수령 버튼 없음', count(page, '[data-testid=summary-pickup-store]') == 0 and count(page, '[data-testid=pickup-store]') == 0)
    check('⑦ 명함 · 직배송 버튼만', count(page, '[data-testid=summary-pickup-delivery]') == 1)
    check('⑦ 명함 · 방문 수령 0원 문구 없음', '방문 수령 0원' not in text(page, '#quote') and '방문 수령 0원' not in text(page, '#price'))
    check('⑦ 명함 · 배송비 3,000원', '3,000원' in text(page, "aside[aria-label='예상 견적 요약']"))
    check('⑦ 명함 기본 견적 18,000원 (15,000 + 3,000)', total(page) == 18000, f'{total(page)}원')
    check('⑦ 명함 · 포장재 드롭박스 없음', count(page, '[data-testid^=pickup-packaging]') == 0)
    page.click('[data-testid=card-print-double4]')
    check('⑤ 양면 컬러 24,000원 (21,000 + 3,000)', total(page) == 24000, f'{total(page)}원')
    check('② 명함 · 페이지 안에 상품 전환 없음', count(page, 'main [data-testid^=tab-]') == 0 and count(page, 'main a[href^="#/"]') == 0)
    overflow(page, '1280px · 명함 페이지 오버플로 없음')
    scroll_to(page, '#quote')
    page.screenshot(path=str(DOWNLOADS / 'copybox-batch3-card-1280.png'))

    # ---------------- 명함 주문 → 접수증·관리자 시안 요청서 ----------------
    scroll_to(page, '#order')
    page.fill('[data-testid=order-name]', '박분위')
    page.fill('[data-testid=order-phone]', '01088889999')
    page.fill('[data-testid=order-email]', 'mood@example.com')
    page.fill('[data-testid=order-address]', '경기 고양시 일산동구 중앙로 100')
    page.click('[data-testid=order-agree]')
    page.click('[data-testid=submit-order]')
    page.wait_for_selector('[data-testid=payment-step]', timeout=8000)
    page.click('[data-testid=confirm-payment]')
    page.wait_for_selector('[data-testid=receipt]', timeout=10000)
    card_no = text(page, '[data-testid=receipt-order-no]').strip()
    check('명함 접수번호 형식', bool(re.fullmatch(r'CB-\d{6}-\d{6}', card_no)), card_no)
    check('⑦ 명함 접수증 24,000원', text(page, '[data-testid=receipt-total]').strip() == '24,000원')
    receipt_text = text(page, '[data-testid=receipt]')
    check('⑦ 접수증에 인쇄소 직배송 배송비', '배송비 (인쇄소 직배송)' in receipt_text)
    check('⑥ 접수증에 업종·분위기', '업종 건축 설계' in receipt_text and '한지 느낌의 은은한 베이지' in receipt_text)

    page.click('[data-testid=tab-admin]')
    page.wait_for_selector(f'[data-testid=admin-card-proof-{card_no}]', timeout=8000)
    page.wait_for_timeout(300)
    page.click(f'[data-testid=admin-request-spec-{card_no}]')
    page.wait_for_timeout(400)
    spec = page.evaluate('() => navigator.clipboard.readText()')
    check('⑥ 시안 요청서에 업종', '업종: 건축 설계' in spec)
    check('⑥ 시안 요청서에 회사/브랜드 설명', '회사/브랜드 설명: 주거·상가 설계를 하는 5인 규모 사무소' in spec)
    check('⑥ 시안 요청서에 원하는 분위기', '원하는 명함 분위기: 한지 느낌의 은은한 베이지' in spec)
    check('⑦ 시안 요청서에 인쇄소 직배송', '수령: 인쇄소 직배송' in spec)
    check('⑤ 시안 요청서 인쇄 = 양면 컬러', '인쇄: 양면 컬러' in spec)

    page.click('[data-testid=tab-history]')
    page.wait_for_selector(f'[data-testid=card-proof-{card_no}]', timeout=8000)
    check('명함 주문이 내 주문 이력에 표시', card_no in text(page, '[data-testid=history-list]'))
    check('명함 시안 확인 패널 표시(시안 준비 중)', '시안 준비 중' in text(page, f'[data-testid=card-proof-{card_no}]'))
    check(
        '시안이 없으면 확정 버튼은 잠김(확정 전 인쇄 방지 유지)',
        page.locator(f'[data-testid=card-proof-confirm-{card_no}]').is_disabled(),
    )

    # 시안 업로드 → 고객 확정 회귀 (관리자 → 이력)
    page.click('[data-testid=tab-admin]')
    page.wait_for_selector(f'[data-testid=admin-card-proof-{card_no}]', timeout=8000)
    page.set_input_files(f'[data-testid=admin-proof-upload-{card_no}]', str(PROOF_IMAGE))
    page.wait_for_timeout(2500)
    page.click('[data-testid=tab-history]')
    page.wait_for_timeout(600)
    page.wait_for_selector(f'[data-testid=card-proof-confirm-{card_no}]', timeout=8000)
    check(
        '시안 업로드 후 확정 버튼 활성',
        not page.locator(f'[data-testid=card-proof-confirm-{card_no}]').is_disabled(),
    )
    page.click(f'[data-testid=card-proof-confirm-{card_no}]')
    page.wait_for_timeout(200)
    page.click(f'[data-testid=card-proof-confirm-yes-{card_no}]')
    page.wait_for_timeout(800)
    check('명함 시안 확정(OK) 기록', page.locator('[data-testid=card-proof-confirmed]').count() >= 1)

    # ---------------- 여유특가 주문 → 접수증 할인 ----------------
    page.click('[data-testid=tab-eco]')
    page.wait_for_timeout(500)
    dismiss_notice(page)
    scroll_to(page, '#order')
    page.click('[data-testid=order-agree]')
    page.click('[data-testid=submit-order]')
    page.wait_for_selector('[data-testid=payment-step]', timeout=8000)
    page.click('[data-testid=confirm-payment]')
    page.wait_for_selector('[data-testid=receipt]', timeout=10000)
    eco_no = text(page, '[data-testid=receipt-order-no]').strip()
    eco_receipt = text(page, '[data-testid=receipt]')
    check('③ 여유특가 접수증 1,644원', text(page, '[data-testid=receipt-total]').strip() == '1,644원', eco_no)
    check('③ 여유특가 접수증에 할인 줄', '여유 제작 특가' in eco_receipt and '-16원' in eco_receipt)
    check('③ 여유특가 접수증에 제본·포장재 구분', '포장재비 (방문 수령 박스)' not in eco_receipt and '방문 수령' in eco_receipt)
    ctx.close()

    # ==================================================================
    # 모바일 390 · 360 — 4개 상품 페이지 오버플로·탭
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
        mtabs = [mpage.inner_text(f'[data-testid=mtab-{t}]').strip() for t in ('print', 'card', 'ink', 'eco', 'history', 'admin')]
        check(f'{width}px · 모바일 탭 6개', mtabs == ['A4 흑백', '명함', '무한잉크', '여유특가', '주문 이력', '관리자'], str(mtabs))
        overflow(mpage, f'{width}px · A4 페이지 오버플로 없음')
        for section in ('#quote', '#price', '#store', '#order'):
            scroll_to(mpage, section)
            overflow(mpage, f'{width}px · A4 {section} 오버플로 없음')
        scroll_to(mpage, '#quote')
        check(f'{width}px · A4 포장재 드롭박스', mpage.locator('[data-testid=pickup-packaging-select-summary]').count() == 1)
        for tab, label, sections in (
            ('card', '명함', ('#quote', '#price', '#order')),
            ('ink', '무한잉크', ('#quote', '#price', '#order')),
            ('eco', '여유특가', ('#quote', '#price', '#order')),
        ):
            mpage.click(f'[data-testid=mtab-{tab}]')
            mpage.wait_for_timeout(700)
            mpage.evaluate('window.scrollTo({top: 0, behavior: "instant"})')
            mpage.wait_for_timeout(200)
            overflow(mpage, f'{width}px · {label} 페이지 오버플로 없음')
            for section in sections:
                scroll_to(mpage, section)
                overflow(mpage, f'{width}px · {label} {section} 오버플로 없음')
        scroll_to(mpage, '#quote')
        mpage.screenshot(path=str(DOWNLOADS / f'copybox-batch3-mobile-{width}.png'))
        mctx.close()

    browser.close()

# ======================================================================
# 빌드 산출물 개인정보 0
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
