import { won } from '../../lib/format';
import type { Quote } from '../../lib/quote';
import {
  BINDING_NOTE,
  BINDING_OPTIONS,
  MAX_COPIES,
  MIN_COPIES,
  PAPER_NOTE,
  a4MonoUnitPrice,
  SIDES_LABEL,
  type BindingId,
  type Sides,
} from '../../config/pricing';
import { ORDER_PICKUP_METHODS, DELIVERY_SPEED_OPTIONS, type DeliverySpeed } from '../../config/delivery';
import { Segmented, Stepper, type SegmentedOption } from '../shared/Fields';
import PagesField from '../shared/PagesField';
import DeliveryLines from '../shared/DeliveryLines';
import PaperField from '../shared/PaperField';
import BindingSplitField, { type FileRange } from '../shared/BindingSplitField';
import type { ShippingView } from '../types';
import type { PrintOptions } from './quote';

/** A4 흑백 출력 옵션 — 이 화면에는 A4 흑백 값만 있습니다(컬러 없음). */
export default function PrintOptionsPanel({
  value,
  quote,
  shipping,
  files,
  pagesAuto,
  fileName,
  onChange,
}: {
  value: PrintOptions;
  quote: Quote;
  shipping: ShippingView;
  /** 본문 파일이 여러 개일 때 파일마다의 쪽 범위 */
  files: FileRange[];
  pagesAuto: boolean;
  fileName: string | null;
  onChange: (patch: Partial<PrintOptions>) => void;
}) {
  const sideOptions: SegmentedOption<Sides>[] = (['single', 'double'] as Sides[]).map((sides) => ({
    value: sides,
    label: SIDES_LABEL[sides],
    sub: `${won(a4MonoUnitPrice(sides, value.paper))}/페이지`,
  }));

  const speedOptions: SegmentedOption<DeliverySpeed>[] = DELIVERY_SPEED_OPTIONS.map((option) => ({
    value: option.id,
    label: option.id === 'eco' ? '알뜰 출고' : '일반 출고',
    sub: option.id === 'eco' ? '영업일 4일 · 10% 할인' : '영업일 1~2일',
  }));

  return (
    <section className="card" aria-labelledby="print-options-title">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-100 px-4 py-4 max-lg:hidden sm:px-5 md:px-6">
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
          <div className="max-lg:hidden">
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

          <div className="max-lg:hidden">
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

          <PagesField
            pages={value.pages}
            manual={value.pagesManual}
            auto={pagesAuto}
            hasFile={fileName !== null}
            onPages={(pages) => onChange({ pages })}
            onManual={(pagesManual) => onChange({ pagesManual })}
          />

          <PaperField
            value={value.paper}
            priceText={(paper) => `${won(a4MonoUnitPrice(value.sides, paper))}/페이지`}
            onChange={(paper) => onChange({ paper })}
          />

          <div>
            <p className="mb-2 text-[13px] font-bold text-ink-800">부수</p>
            <Stepper
              value={value.copies}
              min={MIN_COPIES}
              max={MAX_COPIES}
              onChange={(copies) => onChange({ copies })}
              label="부수"
              testId="copies-input"
              unit="부"
            />
            <p className="mt-1.5 text-[11px] text-ink-500">제본비는 부수마다 더해져요.</p>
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
          <BindingSplitField
            quote={quote}
            value={value}
            files={files}
            onChange={onChange}
          />
        </div>

        <div className="h-px bg-ink-100" />

        <div data-testid="print-speed-options">
          <p className="mb-2 text-[13px] font-bold text-ink-800">출고</p>
          <Segmented
            label="출고 속도"
            testIdPrefix="speed"
            columns="grid-cols-2"
            value={value.speed}
            options={speedOptions}
            onChange={(speed) => onChange({ speed })}
          />
          <p className="mt-1.5 rounded-lg bg-mint/5 px-2.5 py-2 text-[12px] leading-relaxed text-ink-600">
            {value.speed === 'eco'
              ? '영업일 4일 이내에 출고하는 대신 출력·제본비를 10% 깎아 드려요. 택배비와 포장비는 할인되지 않아요.'
              : '영업일 1~2일 안에 출고해요.'}
          </p>
        </div>

        <div className="h-px bg-ink-100" />

        <DeliveryLines methods={ORDER_PICKUP_METHODS} shipping={shipping} />
      </div>
    </section>
  );
}
