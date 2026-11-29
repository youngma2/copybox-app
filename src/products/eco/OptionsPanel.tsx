import { won } from '../../lib/format';
import {
  BINDING_NOTE,
  BINDING_OPTIONS,
  MAX_COPIES,
  MAX_PAGES,
  MIN_COPIES,
  MIN_PAGES,
  PAPER_NOTE,
  a4MonoUnitPrice,
  SIDES_LABEL,
  type BindingId,
  type Sides,
} from '../../config/pricing';
import { ECO_DISCOUNT_RATE, ECO_DEFINITION, SHIPPING_TOTAL } from '../../config/delivery';
import { Segmented, Stepper, type SegmentedOption } from '../shared/Fields';
import { ECO_UNIT_PRICE, type EcoOptions } from './quote';

/** 여유 제작 특가 옵션 — A4 흑백 인쇄비 10% 할인 상품의 값만 있습니다. */
export default function EcoOptionsPanel({
  value,
  pagesAuto,
  fileName,
  onChange,
}: {
  value: EcoOptions;
  pagesAuto: boolean;
  fileName: string | null;
  onChange: (patch: Partial<EcoOptions>) => void;
}) {
  const sideOptions: SegmentedOption<Sides>[] = (['single', 'double'] as Sides[]).map((sides) => ({
    value: sides,
    label: SIDES_LABEL[sides],
    sub: `${won(ECO_UNIT_PRICE[sides])}/페이지`,
  }));

  return (
    <section className="card" aria-labelledby="eco-options-title">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-100 px-4 py-4 sm:px-5 md:px-6">
        <div className="flex items-center gap-2.5">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-mint/10 text-mint">🌿</span>
          <h3 id="eco-options-title" className="text-[15px] font-bold tracking-tight text-ink-900">
            여유 제작 특가 옵션
          </h3>
        </div>
        <span className="rounded-full bg-sun/70 px-2 py-0.5 text-[10px] font-bold text-ink-900">인쇄비 10% 할인</span>
      </div>

      <div className="space-y-5 px-4 py-5 sm:px-5 md:px-6 md:py-6">
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[13px] font-bold text-ink-800">용지 크기</span>
              <span className="text-[10px] font-medium text-ink-400">규격</span>
            </div>
            <div
              data-testid="size-a4"
              aria-label="용지 크기 A4"
              className="flex items-center justify-between rounded-xl border border-brand-600 bg-brand-50 px-3 py-2.5 ring-1 ring-brand-600"
            >
              <span className="text-sm font-bold text-brand-700">A4</span>
              <span className="text-[10px] font-semibold text-brand-600">한 가지 규격</span>
            </div>
            <p className="mt-1.5 text-[10px] text-ink-400">{PAPER_NOTE.A4}</p>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[13px] font-bold text-ink-800">색상</span>
              <span className="text-[10px] font-medium text-ink-400">흑백 전용</span>
            </div>
            <div
              data-testid="eco-color-mono"
              aria-label="색상 흑백"
              className="flex items-center justify-between rounded-xl border border-brand-600 bg-brand-50 px-3 py-2.5 ring-1 ring-brand-600"
            >
              <span className="text-sm font-bold text-brand-700">흑백</span>
              <span className="text-[10px] font-semibold text-brand-600">검정 토너로 출력</span>
            </div>
            <p className="mt-1.5 text-[10px] text-ink-400">여유 제작 특가는 A4 흑백 인쇄에만 적용됩니다.</p>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[13px] font-bold text-ink-800">인쇄 방식</span>
              <span className="text-[10px] font-medium text-ink-400">단면 / 양면</span>
            </div>
            <Segmented
              label="인쇄 방식"
              testIdPrefix="eco-sides"
              columns="grid-cols-2"
              value={value.sides}
              options={sideOptions}
              onChange={(sides) => onChange({ sides })}
            />
            <p className="mt-1.5 text-[10px] text-ink-400">
              단면 {won(a4MonoUnitPrice('single'))} → <strong className="font-bold text-mint">{won(ECO_UNIT_PRICE.single)}</strong> ·
              양면 {won(a4MonoUnitPrice('double'))} →{' '}
              <strong className="font-bold text-mint">{won(ECO_UNIT_PRICE.double)}</strong>
            </p>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-[13px] font-bold text-ink-800">페이지 수</span>
              {pagesAuto ? (
                <span className="rounded-full bg-mint/10 px-2 py-0.5 text-[10px] font-bold text-mint">자동 인식</span>
              ) : (
                <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-600">직접 입력</span>
              )}
            </div>
            <Stepper
              value={value.pages}
              min={MIN_PAGES}
              max={MAX_PAGES}
              onChange={(pages) => onChange({ pages })}
              label="페이지 수"
              testId="eco-pages-input"
            />
            <p className="mt-1.5 truncate text-[10px] text-ink-400">
              {fileName ? `${fileName} · 1페이지 = 1면` : '파일을 올리면 자동으로 채워져요'}
            </p>
          </div>
        </div>

        <div className="h-px bg-ink-100" />

        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[13px] font-bold text-ink-800">제본 방식</span>
            <span className="text-[10px] font-medium text-ink-400">3종 · 1부 기준</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {BINDING_OPTIONS.map((option) => {
              const selected = option.id === value.binding;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={selected}
                  data-testid={`eco-binding-${option.id}`}
                  onClick={() => onChange({ binding: option.id as BindingId })}
                  className={`min-w-0 rounded-xl border px-1.5 py-2.5 text-center transition ${
                    selected
                      ? 'border-brand-600 bg-brand-50 ring-1 ring-brand-600'
                      : 'border-ink-100 bg-white hover:border-ink-200 hover:bg-ink-50/60'
                  }`}
                >
                  <span className={`block truncate text-[13px] font-bold ${selected ? 'text-brand-700' : 'text-ink-900'}`}>
                    {option.label}
                  </span>
                  <span className={`mt-0.5 block truncate text-[10px] ${selected ? 'text-brand-600' : 'text-ink-400'}`}>
                    {option.price === 0 ? '0원' : `${won(option.price)}~`}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="mt-1.5 text-[10px] leading-relaxed text-ink-400">{BINDING_NOTE}</p>
        </div>

        <div className="h-px bg-ink-100" />

        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="w-full sm:w-48">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[13px] font-bold text-ink-800">부수</span>
              <span className="text-[10px] font-medium text-ink-400">같은 내용 몇 부</span>
            </div>
            <Stepper
              value={value.copies}
              min={MIN_COPIES}
              max={MAX_COPIES}
              onChange={(copies) => onChange({ copies })}
              label="부수"
              testId="eco-copies-input"
              unit="부"
            />
          </div>
          <p className="max-w-full text-[10px] leading-relaxed text-ink-400">
            A4 흑백 {SIDES_LABEL[value.sides]} · 페이지{' '}
            {value.sides === 'double' ? Math.ceil(value.pages / 2) : value.pages}장 × {value.copies}부
            <br />
            할인은 인쇄비에만 적용되고, 제본비는 부수마다 한 번씩 더해져요
          </p>
        </div>

        <div className="space-y-1.5 rounded-xl border border-mint/40 bg-mint/5 px-3 py-3 text-[11px] leading-relaxed text-ink-700">
          <p className="font-bold text-mint">🌿 여유 제작 특가는 이렇게 적용됩니다</p>
          <p>· 인쇄비에서 {ECO_DISCOUNT_RATE * 100}%가 자동으로 빠집니다. 제본비·택배비는 그대로입니다.</p>
          <p>· {ECO_DEFINITION}</p>
          <p>· 방문 수령은 배송비 0원, 택배는 기본 택배비 4,000원 + 포장재비 1,000원 = {won(SHIPPING_TOTAL)}입니다.</p>
        </div>
      </div>
    </section>
  );
}
