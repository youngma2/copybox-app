import { BINDING_NOTE, BINDING_OPTIONS, type BindingId } from '../../config/pricing';
import { won } from '../../lib/format';
import BindingPicture, { hasBindingDrawing } from './BindingPicture';

/** 제본 고르기 — 모양 그림과 함께 (A4 흑백 · 잉크 공통) */
export default function BindingPicker({
  value,
  testIdPrefix,
  onChange,
}: {
  value: BindingId;
  testIdPrefix: string;
  onChange: (binding: BindingId) => void;
}) {
  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        {BINDING_OPTIONS.map((option) => {
          const selected = option.id === value;
          return (
            <button
              key={option.id}
              type="button"
              aria-pressed={selected}
              data-testid={`${testIdPrefix}-${option.id}`}
              onClick={() => onChange(option.id)}
              className={`min-w-0 rounded-xl border p-1.5 pb-2.5 text-center transition ${
                selected
                  ? 'border-brand-600 bg-brand-50 ring-1 ring-brand-600'
                  : 'border-ink-100 bg-white hover:border-ink-200 hover:bg-ink-50/60'
              }`}
            >
              <BindingPicture id={option.id} />
              <span className={`mt-1.5 block truncate text-[13px] font-bold ${selected ? 'text-brand-700' : 'text-ink-900'}`}>
                {option.label}
              </span>
              <span className={`mt-0.5 block truncate text-[11px] ${selected ? 'text-brand-600' : 'text-ink-600'}`}>
                {option.price === 0 ? '0원' : `${won(option.price)}~`}
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-1.5 text-[11px] leading-relaxed text-ink-600">
        {hasBindingDrawing(BINDING_OPTIONS.map((option) => option.id)) && <span data-testid="binding-drawing-note">이해를 돕는 그림이에요. </span>}
        {BINDING_NOTE}
      </p>
    </>
  );
}
