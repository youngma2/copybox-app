import { useEffect, useState } from 'react';
import { clamp } from '../../config/pricing';
import { IconMinus, IconPlus } from '../../components/Icons';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  sub?: string;
}

/** 두세 개 중 하나 고르는 버튼 묶음 — 상품 옵션 화면 공통 */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  testIdPrefix,
  columns,
}: {
  label: string;
  options: SegmentedOption<T>[];
  value: T;
  onChange: (next: T) => void;
  testIdPrefix: string;
  columns: string;
}) {
  return (
    <div role="group" aria-label={label} className={`grid gap-2 ${columns}`}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected}
            data-testid={`${testIdPrefix}-${option.value}`}
            onClick={() => onChange(option.value)}
            className={`min-h-[64px] min-w-0 px-2 py-2.5 text-center ${selected ? 'pick-on' : 'pick'}`}
          >
            <span className="block truncate text-[16px] font-extrabold">{option.label}</span>
            {option.sub ? (
              <span className={`mt-0.5 block truncate text-[13px] ${selected ? 'text-white' : 'text-ink-600'}`}>
                {option.sub}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/** 수량 입력 — -/＋ 버튼과 직접 입력 */
export function Stepper({
  value,
  min,
  max,
  step = 1,
  onChange,
  label,
  testId,
  unit = '페이지',
  disabled = false,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (next: number) => void;
  label: string;
  testId: string;
  unit?: string;
  /** 읽기 전용 — 자동 인식된 값을 그대로 쓸 때 */
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  function commit(next: number) {
    const clamped = clamp(next, min, max);
    onChange(clamped);
    setDraft(String(clamped));
  }

  return (
    <div className={`flex w-full items-center rounded-full bg-soft p-2 focus-within:ring-2 focus-within:ring-brand-500 ${disabled ? 'opacity-70' : ''}`}>
      <button
        type="button"
        aria-label={`${label} 줄이기`}
        onClick={() => commit(value - step)}
        disabled={disabled || value <= min}
        className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white text-brand-600 transition hover:bg-brand-100 disabled:opacity-40"
      >
        <IconMinus className="h-4 w-4" />
      </button>
      <div className="flex min-w-0 flex-1 items-baseline justify-center gap-1">
        <input
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          value={draft}
          aria-label={label}
          data-testid={testId}
          disabled={disabled}
          onChange={(event) => {
            const digits = event.target.value.replace(/[^0-9]/g, '');
            setDraft(digits);
            if (digits === '') return;
            const parsed = Number(digits);
            if (parsed >= min && parsed <= max) onChange(parsed);
          }}
          onBlur={() => {
            if (draft === '') {
              commit(value);
              return;
            }
            commit(Number(draft));
          }}
          className="num w-14 bg-transparent text-center text-[20px] font-extrabold text-ink-900 outline-none"
        />
        <span className="text-[14px] font-medium text-ink-600">{unit}</span>
      </div>
      <button
        type="button"
        aria-label={`${label} 늘리기`}
        onClick={() => commit(value + step)}
        disabled={disabled || value >= max}
        className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white text-brand-600 transition hover:bg-brand-100 disabled:opacity-40"
      >
        <IconPlus className="h-4 w-4" />
      </button>
    </div>
  );
}
