import { won } from '../../lib/format';
import {
  INK_BINDING_NOTE,
  INK_COLOR_LABEL,
  INK_FEATURES,
  INK_MIXED_AGREEMENT,
  INK_MIXED_NOTICE,
  INK_MODE_GUIDE,
  INK_NOTICE,
  INK_PAGE_PRICE,
  INK_PRICE_BASIS,
  inkUnitPrice,
} from '../../config/inkjet';
import { BINDING_OPTIONS, bindingTierText } from '../../config/pricing';
import {
  SHIPPING_DETAIL,
  SHIPPING_EXTRA_NOTE,
  SHIPPING_NOTE,
  SHIPPING_TOTAL,
} from '../../config/delivery';
import type { Sides } from '../../config/pricing';

const PRICE_CELLS: { color: 'color' | 'mono'; sides: Sides; testId: string }[] = [
  { color: 'color', sides: 'single', testId: 'ink-price-color-single' },
  { color: 'color', sides: 'double', testId: 'ink-price-color-double' },
  { color: 'mono', sides: 'single', testId: 'ink-price-mono-single' },
  { color: 'mono', sides: 'double', testId: 'ink-price-mono-double' },
];

/** 잉크 방식 단가표 + 색상 메뉴 3종 + 제본 — 이 화면 전용 */
export default function InkPriceSection() {
  return (
    <section id="price" className="container-page py-14 sm:py-20">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-bold tracking-[0.18em] text-brand-600">PRICE</p>
          <h2 className="mt-2 text-[26px] font-extrabold tracking-tight text-ink-900 sm:text-[32px]">잉크 방식 단가표</h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-600">
            A4 한 가지 규격 · 1페이지(1면) 기준입니다. 컬러·흑백 모두 안료 잉크로 인쇄하고, 양면 단가도 함께 안내합니다.
          </p>
        </div>
        <span className="rounded-full border border-ink-200 bg-white px-3 py-1 text-[11px] font-semibold text-ink-400">
          부가세 포함
        </span>
      </div>

      <div className="mt-6 card overflow-hidden" data-testid="ink-price-table">
        <div className="border-b border-ink-100 px-4 py-3.5 sm:px-5">
          <p className="text-[13px] font-bold text-ink-900">A4 잉크 방식 인쇄 단가</p>
          <p className="mt-0.5 text-[11px] text-ink-400">1페이지 = 1면 · 컬러/흑백 모두 안료(피그먼트) 잉크 · 단면·양면</p>
        </div>
        <div className="grid grid-cols-2 gap-2 p-4 sm:grid-cols-4 sm:gap-3 sm:p-5">
          {PRICE_CELLS.map((cell) => (
            <div
              key={`${cell.color}-${cell.sides}`}
              className={`rounded-xl border p-3 sm:p-4 ${
                cell.color === 'color' ? 'border-brand-200 bg-brand-50/70' : 'border-ink-100 bg-white'
              }`}
            >
              <p className={`text-[11px] font-semibold ${cell.color === 'color' ? 'text-brand-700' : 'text-ink-600'}`}>
                {INK_COLOR_LABEL[cell.color]} · {cell.sides === 'single' ? '단면' : '양면'}
              </p>
              <p data-testid={cell.testId} className="num mt-1 text-[22px] font-extrabold leading-tight text-ink-900 sm:text-[26px]">
                {won(INK_PAGE_PRICE[cell.color][cell.sides])}
              </p>
              <p className={`mt-0.5 text-[10px] ${cell.color === 'color' ? 'text-brand-600' : 'text-ink-400'}`}>페이지당</p>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-ink-100 bg-white px-4 py-3 text-[11px] text-ink-400 sm:px-5">
          <span>· A4 한 가지 규격</span>
          <span>· 안료 잉크</span>
          <span>· 흑백 양면 35원</span>
          <span>· 제본 크리스탈링·와이어링</span>
        </div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        {INK_MODE_GUIDE.map((mode) => (
          <div key={mode.id} className="card min-w-0 p-4 sm:p-5" data-testid={`ink-mode-${mode.id}`}>
            <p className="text-[13px] font-extrabold text-ink-900">색상 메뉴 · {mode.label}</p>
            <p className="mt-1 break-words text-[11px] leading-relaxed text-ink-600">{mode.body}</p>
          </div>
        ))}
      </div>

      <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-[11px] leading-relaxed text-amber-900 sm:p-5">
        <p data-testid="ink-mixed-notice" className="break-words">
          <strong className="font-bold">혼합 자동 판별 안내</strong> — {INK_MIXED_NOTICE}
        </p>
        <p className="mt-1.5 break-words font-semibold">주문 전 “{INK_MIXED_AGREEMENT}”에 체크해야 접수됩니다.</p>
      </div>

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="card min-w-0 p-4 sm:p-5" data-testid="ink-features">
          <h3 className="text-[15px] font-bold tracking-tight text-ink-900">안료(피그먼트) 잉크란</h3>
          <p className="mt-1 text-[11px] leading-relaxed text-ink-500">{INK_NOTICE}</p>
          <ul className="mt-3 divide-y divide-ink-100">
            {INK_FEATURES.map((feature) => (
              <li key={feature.title} className="py-2.5">
                <p className="text-[13px] font-bold text-ink-800">{feature.title}</p>
                <p className="mt-0.5 break-words text-[11px] leading-relaxed text-ink-600">{feature.body}</p>
              </li>
            ))}
          </ul>
        </div>

        <div className="space-y-4">
          <div className="card min-w-0 p-4 sm:p-5">
            <h3 className="text-[14px] font-bold text-ink-900">제본 (A4 흑백과 같은 금액)</h3>
            <ul className="mt-2 divide-y divide-ink-100">
              {BINDING_OPTIONS.map((option) => (
                <li key={option.id} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0">
                    <span className="block text-[12px] font-semibold text-ink-800">{option.label}</span>
                    {option.tiers.length > 0 && (
                      <span className="block text-[10px] text-ink-400">{bindingTierText(option)}</span>
                    )}
                  </span>
                  <span className="num shrink-0 text-[12px] font-bold text-ink-900">
                    {option.price === 0 ? '0원' : `${won(option.price)}~`}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-2 break-words rounded-lg bg-ink-50 px-3 py-2 text-[10px] leading-relaxed text-ink-600">
              {INK_BINDING_NOTE}
            </p>
          </div>

          <div className="card min-w-0 p-4 max-lg:hidden sm:p-5" data-testid="ink-price-basis">
            <h3 className="text-[14px] font-bold text-ink-900">단가를 정한 기준</h3>
            <ul className="mt-2 space-y-1.5 text-[11px] leading-relaxed text-ink-600">
              {INK_PRICE_BASIS.map((line) => (
                <li key={line} className="break-words">
                  · {line}
                </li>
              ))}
            </ul>
          </div>

          <div className="card min-w-0 p-4 sm:p-5">
            <h3 className="text-[14px] font-bold text-ink-900">택배비 (포장 포함)</h3>
            <ul className="mt-3 space-y-2 text-[12px]">
              {SHIPPING_DETAIL.map((row) => (
                <li key={row.label} className="flex items-center justify-between gap-2">
                  <span className="min-w-0 text-ink-600">
                    {row.label}
                    <span className="block text-[10px] text-ink-400">{row.note}</span>
                  </span>
                  <span className="num shrink-0 font-semibold text-ink-900">{won(row.value)}</span>
                </li>
              ))}
              <li className="flex items-center justify-between gap-2 border-t border-dashed border-ink-200 pt-2">
                <span className="font-bold text-ink-800">합계</span>
                <span className="num text-[15px] font-extrabold text-ink-900">{won(SHIPPING_TOTAL)}</span>
              </li>
            </ul>
            <p className="mt-2.5 break-words text-[10px] leading-relaxed text-ink-400">{SHIPPING_EXTRA_NOTE} 퀵은 착불입니다.</p>
            <p className="mt-1 break-words text-[10px] leading-relaxed text-ink-400">{SHIPPING_NOTE}</p>
          </div>
        </div>
      </div>

      <p className="mt-4 rounded-2xl border border-dashed border-ink-200 bg-white/60 p-4 text-[11px] leading-relaxed text-ink-600">
        견적서·접수증·단가표가 같은 단가를 씁니다. 지금은 임시 단가이며, 프린터 기종을 정한 뒤{' '}
        <strong className="font-semibold text-ink-800">컬러 단면 {won(inkUnitPrice('color', 'single'))} · 양면{' '}
        {won(inkUnitPrice('color', 'double'))} · 흑백 단면 {won(inkUnitPrice('mono', 'single'))} · 양면{' '}
        {won(inkUnitPrice('mono', 'double'))}</strong>
        를 기준으로 조정합니다. 모든 주문은 택배(포장 포함 {won(SHIPPING_TOTAL)})로 보내 드립니다.
      </p>
    </section>
  );
}
