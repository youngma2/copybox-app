import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { NamedColor } from '../../../config/card-design';

/** 편집 화면의 단추·칸 — 전체 디자인이 정해지면 여기 모양만 바꾸면 됩니다. */

export function ToolButton({
  children,
  onClick,
  active,
  disabled,
  testId,
  label,
  className = '',
}: {
  children: ReactNode;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  testId?: string;
  label?: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={`grid min-h-11 min-w-11 place-items-center rounded-xl border px-3 text-[14px] font-bold disabled:opacity-35 ${
        active ? 'border-brand-600 bg-brand-50 text-brand-700 ring-1 ring-brand-600' : 'border-ink-200 bg-white text-ink-800'
      } ${className}`}
    >
      {children}
    </button>
  );
}

export function Swatches({ label, colors, value, onPick, testId }: { label: string; colors: NamedColor[]; value: string; onPick: (hex: `#${string}`) => void; testId: string }) {
  const custom = !colors.some((row) => row.hex.toLowerCase() === value.toLowerCase());
  return (
    <div>
      <p className="text-[13px] font-bold text-ink-800">{label}</p>
      <div role="radiogroup" aria-label={label} className="mt-1 flex flex-wrap">
        {colors.map((row) => {
          const on = row.hex.toLowerCase() === value.toLowerCase();
          return (
            <button
              key={row.hex}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={row.label}
              title={row.label}
              data-testid={`${testId}-${row.hex.slice(1).toLowerCase()}`}
              onClick={() => onPick(row.hex as `#${string}`)}
              className="grid h-11 w-11 place-items-center"
            >
              <span className={`h-8 w-8 rounded-full border border-ink-200 ${on ? 'ring-2 ring-ink-900 ring-offset-2' : ''}`} style={{ background: row.hex }} />
            </button>
          );
        })}
        <label className="relative grid h-11 min-w-11 cursor-pointer place-items-center px-1.5 text-[13px] font-bold text-ink-700">
          <span className={`rounded-full border px-2.5 py-1 ${custom ? 'border-ink-900 ring-1 ring-ink-900' : 'border-ink-200'}`}>다른 색</span>
          <input
            type="color"
            data-testid={`${testId}-custom`}
            value={value}
            onChange={(event) => onPick(event.target.value as `#${string}`)}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </label>
      </div>
    </div>
  );
}

/** 숫자 칸 — 적는 동안은 그대로 두고, 다 적으면 반영합니다. */
export function NumberBox({ label, unit, value, onCommit, testId }: { label: string; unit: string; value: number; onCommit: (value: number) => void; testId: string }) {
  const [typed, setTyped] = useState<string | null>(null);
  function commit() {
    const next = Number((typed ?? '').replace(',', '.'));
    if (typed?.trim() && Number.isFinite(next) && next !== value) onCommit(next);
    setTyped(null);
  }
  return (
    <label className="flex min-w-0 items-center gap-1.5 text-[13px] font-bold text-ink-800">
      {label}
      <input
        type="text"
        inputMode="decimal"
        data-testid={testId}
        value={typed ?? String(value)}
        onFocus={(event) => event.target.select()}
        onChange={(event) => setTyped(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
        className="num h-11 w-16 rounded-xl border border-ink-200 px-2 text-center text-[16px] font-semibold"
      />
      <span className="font-medium text-ink-600">{unit}</span>
    </label>
  );
}

/** 누르고 있으면 계속 되는 단추 — 조금씩 옮기기·크기 */
export function HoldButton({ label, onStep, testId, children }: { label: string; onStep: () => void; testId: string; children: ReactNode }) {
  const timer = useRef(0);
  const step = useRef(onStep);
  step.current = onStep;
  const stop = () => window.clearTimeout(timer.current);
  useEffect(() => stop, []);
  function start() {
    stop();
    step.current();
    const repeat = (wait: number) => {
      timer.current = window.setTimeout(() => {
        step.current();
        repeat(70);
      }, wait);
    };
    repeat(400);
  }
  return (
    <button
      type="button"
      aria-label={label}
      data-testid={testId}
      onPointerDown={(event) => event.button === 0 && start()}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(event) => event.preventDefault()}
      // 키보드로 누를 때 (손가락·마우스는 위에서 처리)
      onClick={(event) => event.detail === 0 && step.current()}
      className="grid h-11 w-11 shrink-0 touch-manipulation select-none place-items-center rounded-xl border border-ink-200 bg-white text-[18px] font-bold text-ink-800 active:bg-ink-50"
    >
      {children}
    </button>
  );
}
