"""카피박스 4차 빠른 동작 점검 (스모크)."""
from __future__ import annotations

import pathlib
import sys

sys.path.insert(0, '/workspace/copybox-app/scripts')
from playwright.sync_api import sync_playwright  # noqa: E402

CHROME = '/workspace/.tools/chrome/chrome-headless-shell-linux64/chrome-headless-shell'
BASE = (sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:4199/copybox-app/').rstrip('/') + '/'
DIST = pathlib.Path('/workspace/copybox-app/dist')

from preview_server import serve  # noqa: E402

errors: list[str] = []
server = serve() if '127.0.0.1:4199' in BASE else None

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
    ctx = browser.new_context(viewport={'width': 1280, 'height': 900}, permissions=['clipboard-read', 'clipboard-write'])
    page = ctx.new_page()
    page.on('console', lambda m: errors.append(f'{m.type}: {m.text}') if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
    page.goto(BASE, wait_until='networkidle')
    page.wait_for_timeout(900)
    if page.locator('[data-testid=notice-popup]').count():
        page.click('[data-testid=notice-close]')
    print('tabs:', [page.inner_text(f'[data-testid=tab-{t}]') for t in ('print', 'card', 'ink', 'history', 'admin')])
    print('hash:', page.evaluate('location.hash'))
    print('total:', page.get_attribute('[data-testid=total-amount]', 'data-total'))
    print('pages disabled:', page.is_disabled('[data-testid=pages-input]'))
    print('speed options:', page.locator('[data-testid=speed-eco]').count(), page.locator('[data-testid=speed-normal]').count())
    page.click('[data-testid=speed-eco]')
    page.wait_for_timeout(300)
    print('eco total:', page.get_attribute('[data-testid=total-amount]', 'data-total'))
    page.fill('[data-testid=pages-input]', '4') if not page.is_disabled('[data-testid=pages-input]') else None
    page.click('[data-testid=pages-manual]')
    page.fill('[data-testid=pages-input]', '4')
    page.press('[data-testid=pages-input]', 'Tab')
    page.click('[data-testid=binding-coil]')
    page.wait_for_timeout(300)
    print('eco 4p coil total:', page.get_attribute('[data-testid=total-amount]', 'data-total'))

    page.click('[data-testid=tab-ink]')
    page.wait_for_timeout(700)
    if page.locator('[data-testid=notice-popup]').count():
        page.click('[data-testid=notice-close]')
    print('ink title:', page.inner_text('#quote h2'))
    print('ink modes:', page.locator('[data-testid=ink-color-mixed]').count())
    page.click('[data-testid=ink-color-mixed]')
    page.wait_for_timeout(400)
    print('mixed panel:', page.locator('[data-testid=ink-mixed-panel]').count())
    print('mixed total:', page.get_attribute('[data-testid=total-amount]', 'data-total'))
    page.set_input_files('[data-testid=file-input]', '/workspace/copybox-app/scripts/sample-mixed.pdf')
    page.wait_for_timeout(6000)
    print('mixed badge:', page.inner_text('[data-testid=ink-mixed-total]'))
    print('mixed amount:', page.get_attribute('[data-testid=total-amount]', 'data-total'))

    page.click('[data-testid=tab-card]')
    page.wait_for_timeout(600)
    if page.locator('[data-testid=notice-popup]').count():
        page.click('[data-testid=notice-close]')
    page.click('[data-testid=card-english-toggle]')
    page.wait_for_timeout(200)
    print('english input:', page.locator('[data-testid=card-info-english]').count())
    print('vendor in card page:', '성원' in page.inner_text('body'))
    print('delivery label:', '택배 배송' in page.inner_text('body'))
    ctx.close()
    browser.close()

if server:
    server.shutdown()
print('errors:', errors[:6])
