import { won } from '../../lib/format';
import {
  BINDING_NOTE,
  BINDING_OPTIONS,
  MAX_COPIES,
  MAX_PAGES,
  MIN_COPIES,
  MIN_PAGES,
  PAPER_NOTE,
  SIDES_LABEL,
  type BindingId,
  type Sides,
} from '../../config/pricing';
import {
  INK_COLOR_LABEL,
  INK_FEATURES,
  INK_MIXED_AGREEMENT,
  INK_MIXED_NOTICE,
  inkUnitPrice,
  type InkColor,
} from '../../config/inkjet';
import { SHIPPING_TOTAL } from '../../config/delivery';
import { Segmented, Stepper, type SegmentedOption } from '../shared/Fields';
import type { InkOptions } from './quote';

export interface InkScanState {
  status: 'idle' | 'scanning' | 'done' | 'error';
  done: number;
  total: number;
  message?: string;
}

/** 잉크 방식 옵션 — 색상 메뉴 3종(컬러·흑백·혼합)과 제본. */
export default function InkOptionsPanel({
  value,
  pagesAuto,
  fileName,
  scan,
  onRescan,
  onChange,
}: {
  value: InkOptions;
  pagesAuto: boolean;
  fileName: string | null;
  scan: InkScanState;
  onRescan: () => void;
  onChange: (patch: Partial<InkOptions>) => void;
}) {
  const colorOptions: SegmentedOption<InkColor>[] = (['color', 'mono', 'mixed'] as InkColor[]).map((color) => ({
    value: color,
    label: INK_COLOR_LABEL[color],
    sub:
      color === 'color'
        ? `${won(inkUnitPrice('color', 'single'))}/쪽`
        : color === 'mono'
          ? `${won(inkUnitPrice('mono', 'single'))}/쪽`
          : '자동 판별',
  }));

  const sideOptions: SegmentedOption<Sides>[] = (['single', 'double'] as Sides[]).map((sides) => ({
    value: sides,
    label: SIDES_LABEL[sides],
    sub:
      value.color === 'mixed'
        ? `${won(inkUnitPrice('color', sides))} / ${won(inkUnitPrice('mono', sides))}`
        : `${won(inkUnitPrice(value.color === 'mono' ? 'mono' : 'color', sides))}/쪽`,
  }));

  const mixed = value.color === 'mixed';
  const mixedTotal = Math.max(0, value.colorPages) + Math.max(0, value.monoPages);
  const mixedLocked = mixed && pagesAuto && !value.pagesManual;

  return (
    <section className="card" aria-labelledby="ink-options-title">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-100 px-4 py-4 max-lg:hidden sm:px-5 md:px-6">
        <div className="flex items-center gap-2.5">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-50 text-brand-600">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <path d="M7 9V4h10v5" />
              <rect x="4" y="9" width="16" height="7" rx="2" />
              <path d="M7 16h10v4H7z" />
            </svg>
          </span>
          <h3 id="ink-options-title" className="text-[15px] font-bold tracking-tight text-ink-900">
            잉크 방식 인쇄 옵션
          </h3>
        </div>
        <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-bold text-brand-700">안료 잉크</span>
      </div>

      <div className="space-y-5 px-4 py-5 sm:px-5 md:px-6 md:py-6">
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="max-lg:hidden">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[13px] font-bold text-ink-800">용지 크기</span>
              <span className="text-[10px] font-medium text-ink-400">규격</span>
            </div>
            <div
              data-testid="ink-size-a4"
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
              <span className="text-[13px] font-bold text-ink-800">색상 메뉴</span>
              <span className="text-[10px] font-medium text-ink-400">컬러 / 흑백 / 혼합</span>
            </div>
            <Segmented
              label="색상 메뉴"
              testIdPrefix="ink-color"
              columns="grid-cols-3"
              value={value.color}
              options={colorOptions}
              onChange={(color) => onChange({ color })}
            />
            <p className="mt-1.5 text-[10px] leading-relaxed text-ink-400">
              {value.color === 'color'
                ? '문서 전체를 4색 안료 잉크 컬러로 인쇄합니다.'
                : value.color === 'mono'
                  ? '문서 전체를 검정 안료 잉크 흑백으로 인쇄합니다.'
                  : 'PDF 페이지마다 색을 검사해 컬러·흑백 쪽수를 나눠 계산합니다.'}
            </p>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[13px] font-bold text-ink-800">인쇄 방식</span>
              <span className="text-[10px] font-medium text-ink-400">단면 / 양면</span>
            </div>
            <Segmented
              label="인쇄 방식"
              testIdPrefix="ink-sides"
              columns="grid-cols-2"
              value={value.sides}
              options={sideOptions}
              onChange={(sides) => onChange({ sides })}
            />
            <p className="mt-1.5 text-[10px] text-ink-400">
              양면은 종이{' '}
              {(mixed ? mixedTotal : value.pages) > 0
                ? Math.ceil((mixed ? mixedTotal : value.pages) / 2)
                : 0}
              장으로 인쇄돼요
            </p>
          </div>

          {mixed ? (
            <div data-testid="ink-mixed-panel">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-[13px] font-bold text-ink-800">자동 판별 쪽수</span>
                {scan.status === 'scanning' ? (
                  <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-bold text-brand-700">
                    분석 중 {scan.done}/{scan.total}
                  </span>
                ) : mixedLocked ? (
                  <span className="rounded-full bg-mint/10 px-2 py-0.5 text-[10px] font-bold text-mint">자동 판별</span>
                ) : (
                  <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-600">직접 입력</span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <p className="mb-1 text-[10px] font-semibold text-ink-500">컬러 쪽수</p>
                  <Stepper
                    value={value.colorPages}
                    min={0}
                    max={MAX_PAGES}
                    onChange={(colorPages) => onChange({ colorPages })}
                    label="컬러 쪽수"
                    testId="ink-color-pages-input"
                    unit="쪽"
                    disabled={mixedLocked}
                  />
                </div>
                <div>
                  <p className="mb-1 text-[10px] font-semibold text-ink-500">흑백 쪽수</p>
                  <Stepper
                    value={value.monoPages}
                    min={0}
                    max={MAX_PAGES}
                    onChange={(monoPages) => onChange({ monoPages })}
                    label="흑백 쪽수"
                    testId="ink-mono-pages-input"
                    unit="쪽"
                    disabled={mixedLocked}
                  />
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <label htmlFor="ink-pages-manual" className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-ink-700">
                  <input
                    id="ink-pages-manual"
                    data-testid="ink-pages-manual"
                    type="checkbox"
                    checked={value.pagesManual}
                    onChange={(event) => onChange({ pagesManual: event.target.checked })}
                    className="h-3.5 w-3.5 shrink-0 rounded border-ink-200 text-brand-600 focus:ring-brand-500"
                  />
                  직접 입력
                </label>
                <button
                  type="button"
                  data-testid="ink-rescan"
                  onClick={onRescan}
                  disabled={scan.status === 'scanning' || !fileName}
                  className="rounded-lg border border-ink-200 bg-white px-2 py-1 text-[10px] font-bold text-ink-700 transition hover:bg-ink-50 disabled:opacity-40"
                >
                  다시 판별
                </button>
                <span className="num text-[11px] font-bold text-ink-800" data-testid="ink-mixed-total">
                  합계 {mixedTotal}쪽
                </span>
              </div>
              <p className="mt-1.5 text-[10px] leading-relaxed text-ink-400">
                {scan.status === 'error'
                  ? scan.message
                  : fileName
                    ? scan.status === 'done'
                      ? `컬러 ${value.colorPages}쪽 · 흑백 ${value.monoPages}쪽으로 판별했어요. 다르면 직접 입력을 체크해 고쳐 주세요.`
                      : 'PDF를 올리면 페이지별 색을 자동으로 판별합니다.'
                    : 'PDF를 올리면 페이지별 색을 자동으로 판별합니다. PDF가 아니면 직접 입력해 주세요.'}
              </p>
            </div>
          ) : (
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
                testId="ink-pages-input"
              />
              <p className="mt-1.5 truncate text-[10px] text-ink-400">
                {fileName ? `${fileName} · 1페이지 = 1면` : '파일을 올리면 자동으로 채워져요'}
              </p>
            </div>
          )}
        </div>

        {mixed && (
          <p
            data-testid="ink-mixed-notice"
            className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2.5 text-[10.5px] leading-relaxed text-amber-900"
          >
            {INK_MIXED_NOTICE}
            <br />
            <strong className="font-bold">주문 전 “{INK_MIXED_AGREEMENT}”에 체크해야 접수됩니다.</strong>
          </p>
        )}

        <div className="h-px bg-ink-100" />

        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[13px] font-bold text-ink-800">제본 방식</span>
            <span className="text-[10px] font-medium text-ink-400">3종 · 1부 기준 · A4 흑백과 같은 금액</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {BINDING_OPTIONS.map((option) => {
              const selected = option.id === value.binding;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={selected}
                  data-testid={`ink-binding-${option.id}`}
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
              testId="ink-copies-input"
              unit="부"
            />
          </div>
          <p className="max-w-full text-[10px] leading-relaxed text-ink-400">
            A4 {INK_COLOR_LABEL[value.color]} {SIDES_LABEL[value.sides]} · {mixed ? '컬러·흑백 쪽수 합산' : `${value.pages}페이지`} ×{' '}
            {value.copies}부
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

        <div className="rounded-xl border border-brand-100 bg-brand-50/40 px-3 py-3">
          <p className="text-[12px] font-bold text-brand-700">왜 안료 잉크인가요?</p>
          <ul className="mt-1.5 space-y-1 text-[10.5px] leading-relaxed text-ink-600">
            {INK_FEATURES.slice(0, 3).map((feature) => (
              <li key={feature.title}>
                · <strong className="font-semibold text-ink-800">{feature.title}</strong> — {feature.body}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
