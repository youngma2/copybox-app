import { won } from '../../lib/format';
import { MAX_COPIES, MAX_PAGES, MIN_COPIES, MIN_PAGES, PAPER_NOTE, SIDES_LABEL, type Sides } from '../../config/pricing';
import { INK_COLOR_LABEL, INK_FEATURES, inkUnitPrice, type InkColor } from '../../config/inkjet';
import { SHIPPING_TOTAL } from '../../config/delivery';
import { Segmented, Stepper, type SegmentedOption } from '../shared/Fields';
import type { InkOptions } from './quote';

/** 무한잉크 출력 옵션 — 안료 잉크 컬러/흑백 값만 있습니다. */
export default function InkOptionsPanel({
  value,
  pagesAuto,
  fileName,
  onChange,
}: {
  value: InkOptions;
  pagesAuto: boolean;
  fileName: string | null;
  onChange: (patch: Partial<InkOptions>) => void;
}) {
  const colorOptions: SegmentedOption<InkColor>[] = (['color', 'mono'] as InkColor[]).map((color) => ({
    value: color,
    label: INK_COLOR_LABEL[color],
    sub: `${won(inkUnitPrice(color, 'single'))}/페이지`,
  }));

  const sideOptions: SegmentedOption<Sides>[] = (['single', 'double'] as Sides[]).map((sides) => ({
    value: sides,
    label: SIDES_LABEL[sides],
    sub: `${won(inkUnitPrice(value.color, sides))}/페이지`,
  }));

  return (
    <section className="card" aria-labelledby="ink-options-title">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-100 px-4 py-4 sm:px-5 md:px-6">
        <div className="flex items-center gap-2.5">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-50 text-brand-600">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <path d="M7 9V4h10v5" />
              <rect x="4" y="9" width="16" height="7" rx="2" />
              <path d="M7 16h10v4H7z" />
            </svg>
          </span>
          <h3 id="ink-options-title" className="text-[15px] font-bold tracking-tight text-ink-900">
            무한잉크 인쇄 옵션
          </h3>
        </div>
        <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-bold text-brand-700">안료 잉크</span>
      </div>

      <div className="space-y-5 px-4 py-5 sm:px-5 md:px-6 md:py-6">
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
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
              <span className="text-[13px] font-bold text-ink-800">색상</span>
              <span className="text-[10px] font-medium text-ink-400">컬러 / 흑백</span>
            </div>
            <Segmented
              label="색상"
              testIdPrefix="ink-color"
              columns="grid-cols-2"
              value={value.color}
              options={colorOptions}
              onChange={(color) => onChange({ color })}
            />
            <p className="mt-1.5 text-[10px] text-ink-400">
              {value.color === 'color' ? '4색 안료 잉크로 사진·도표 색을 맑게' : '검정 안료 잉크로 또렷하게'}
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
              testId="ink-pages-input"
            />
            <p className="mt-1.5 truncate text-[10px] text-ink-400">
              {fileName ? `${fileName} · 1페이지 = 1면` : '파일을 올리면 자동으로 채워져요'}
            </p>
          </div>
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
            A4 {INK_COLOR_LABEL[value.color]} {SIDES_LABEL[value.sides]} · 페이지{' '}
            {value.sides === 'double' ? Math.ceil(value.pages / 2) : value.pages}장 × {value.copies}부
            <br />
            무한잉크 출력은 낱장으로 나갑니다 (제본 없음)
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
              <li key={feature.title}>· <strong className="font-semibold text-ink-800">{feature.title}</strong> — {feature.body}</li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
