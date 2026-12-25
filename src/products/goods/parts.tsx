import type { ReactNode } from 'react';
import { won } from '../../lib/format';
import { goodsPrice, goodsQtyOptions, type GoodsSpec } from '../../config/goods';

/** 옵션 한 묶음 — 제목과 고르는 칸 */
export function OptionGroup({ title, right, children, note }: { title: string; right?: string; children: ReactNode; note?: ReactNode }) {
  return (
    <div role="group" aria-label={title}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="opt-title">{title}</span>
        {right && <span className="text-[13px] text-ink-600">{right}</span>}
      </div>
      {children}
      {note && <p className="opt-note mt-2">{note}</p>}
    </div>
  );
}

/** 고르는 칸 하나 — 이름·설명·금액 */
export function PickRow({
  on,
  title,
  sub,
  price,
  picture,
  testId,
  onPick,
}: {
  on: boolean;
  title: string;
  sub?: string;
  price?: string;
  picture?: ReactNode;
  testId: string;
  onPick: () => void;
}) {
  return (
    <button type="button" aria-pressed={on} data-testid={testId} onClick={onPick} className={`flex w-full min-w-0 items-center gap-3 px-4 py-3.5 text-left ${on ? 'pick-on' : 'pick'}`}>
      {picture}
      <span className="min-w-0 flex-1">
        <span className="block break-keep text-[16px] font-extrabold">{title}</span>
        {sub && <span className={`mt-0.5 block break-keep text-[13px] leading-snug ${on ? 'text-white' : 'text-ink-600'}`}>{sub}</span>}
      </span>
      {price && <span className="num shrink-0 text-[16px] font-extrabold">{price}</span>}
    </button>
  );
}

/** 지금 고른 것에서 한 칸만 바꿨을 때의 금액 */
export const priceOf = (spec: GoodsSpec) => won(goodsPrice(spec)?.price ?? 0);

/** 수량 — 줄마다 금액과 한 장 값 */
export function QtyPicker({ spec, onPick, note }: { spec: GoodsSpec; onPick: (qty: number) => void; note?: ReactNode }) {
  return (
    <OptionGroup title="수량" note={note}>
      <div className="grid gap-2">
        {goodsQtyOptions(spec).map((qty) => {
          const price = goodsPrice({ ...spec, qty })?.price ?? 0;
          return (
            <PickRow
              key={qty}
              on={spec.qty === qty}
              title={`${qty.toLocaleString('ko-KR')}장`}
              sub={`한 장에 약 ${Math.round(price / qty)}원`}
              price={won(price)}
              testId={`goods-qty-${qty}`}
              onPick={() => onPick(qty)}
            />
          );
        })}
      </div>
    </OptionGroup>
  );
}

/** 글자 넣는 칸 */
export function TextField({
  id,
  label,
  value,
  placeholder,
  onChange,
  rows,
  type = 'text',
  maxLength = 60,
  error,
}: {
  id: string;
  label: string;
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
  /** 여러 줄 칸 */
  rows?: number;
  type?: 'text' | 'tel';
  maxLength?: number;
  error?: string | null;
}) {
  const props = {
    id,
    'data-testid': id,
    value,
    placeholder,
    maxLength,
    'aria-invalid': Boolean(error),
    'aria-describedby': error ? `${id}-error` : undefined,
  };
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[15px] font-bold text-ink-900">
        {label}
      </label>
      {rows ? (
        <textarea {...props} rows={rows} onChange={(event) => onChange(event.target.value)} className="field resize-none" />
      ) : (
        <input {...props} type={type} onChange={(event) => onChange(event.target.value)} className="field" />
      )}
      {error && (
        <p id={`${id}-error`} role="alert" data-testid={`${id}-error`} className="mt-1.5 text-[13px] font-bold text-rose-600">
          {error}
        </p>
      )}
    </div>
  );
}
