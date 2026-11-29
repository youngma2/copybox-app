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
import { SHIPPING_TOTAL } from '../../config/delivery';
import { Segmented, Stepper, type SegmentedOption } from '../shared/Fields';
import type { PrintOptions } from './quote';

/** A4 흑백 출력 옵션 — 이 화면에는 A4 흑백 값만 있습니다(컬러 없음). */
export default function PrintOptionsPanel({
  value,
  pagesAuto,
  fileName,
  onChange,
}: {
  value: PrintOptions;
  pagesAuto: boolean;
  fileName: string | null;
  onChange: (patch: Partial<PrintOptions>) => void;
}) {
  const sideOptions: SegmentedOption<Sides>[] = (['single', 'double'] as Sides[]).map((sides) => ({
    value: sides,
    label: SIDES_LABEL[sides],
    sub: `${won(a4MonoUnitPrice(sides))}/페이지`,
  }));

  return (
    <section className="card" aria-labelledby="print-options-title">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-100 px-4 py-4 sm:px-5 md:px-6">
        <div className="flex items-center gap-2.5">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-50 text-brand-600">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <path d="M5 7h14M5 12h14M5 17h9" />
            </svg>
          </span>
          <h3 id="print-options-title" className="text-[15px] font-bold tracking-tight text-ink-900">
            A4 흑백 인쇄 옵션
          </h3>
        </div>
        <p className="text-[11px] text-ink-400">바꾸는 즉시 견적이 다시 계산돼요</p>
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
              data-testid="print-color-locked"
              aria-label="색상 흑백 전용"
              className="flex items-center justify-between rounded-xl border border-brand-600 bg-brand-50 px-3 py-2.5 ring-1 ring-brand-600"
            >
              <span className="text-sm font-bold text-brand-700">흑백</span>
              <span className="text-[10px] font-semibold text-brand-600">검정 토너로 출력</span>
            </div>
            <p className="mt-1.5 text-[10px] text-ink-400">A4 출력은 흑백만 운영합니다.</p>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[13px] font-bold text-ink-800">인쇄 방식</span>
              <span className="text-[10px] font-medium text-ink-400">단면 / 양면</span>
            </div>
            <Segmented
              label="인쇄 방식"
              testIdPrefix="sides"
              columns="grid-cols-2"
              value={value.sides}
              options={sideOptions}
              onChange={(sides) => onChange({ sides })}
            />
            <p className="mt-1.5 text-[10px] text-ink-400">
              양면은 종이 {value.sides === 'double' ? Math.ceil(value.pages / 2) : value.pages}장으로 인쇄돼요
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
              testId="pages-input"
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
                  data-testid={`binding-${option.id}`}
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
              testId="copies-input"
              unit="부"
            />
          </div>
          <p className="max-w-full text-[10px] leading-relaxed text-ink-400">
            A4 흑백 {SIDES_LABEL[value.sides]} · 페이지{' '}
            {value.sides === 'double' ? Math.ceil(value.pages / 2) : value.pages}장 × {value.copies}부
            <br />
            제본비는 부수마다 한 번씩 더해져요
          </p>
        </div>

        <div className="grid gap-2 text-[11px] leading-relaxed text-ink-600 sm:grid-cols-2">
          <p className="rounded-lg bg-ink-50/80 px-3 py-2">
            <strong className="font-semibold text-ink-800">방문 수령</strong> · 배송비 0원, 박스 선택 시 포장재비 1,000원
          </p>
          <p className="rounded-lg bg-brand-50/60 px-3 py-2">
            <strong className="font-semibold text-brand-700">택배</strong> · 기본 택배비 4,000원 + 포장재비 1,000원 ={' '}
            {won(SHIPPING_TOTAL)}
          </p>
        </div>
      </div>
    </section>
  );
}
