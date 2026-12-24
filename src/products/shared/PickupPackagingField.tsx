import { STORE_PICKUP_NOTE, type PickupPackaging } from '../../config/delivery';
import { won } from '../../lib/format';

/** 방문 수령 포장 고르기 — 돈이 붙는 쪽을 미리 골라 두지 않습니다(처음은 포장 없이). */
export default function PickupPackagingField({
  value,
  fee,
  testId,
  onChange,
}: {
  value: PickupPackaging;
  /** 이 주문을 포장할 때 금액 (봉투 또는 상자 수만큼) */
  fee: number;
  /** 견적 카드와 주문서에 함께 있어 이름을 나눕니다 */
  testId: string;
  onChange: (packaging: PickupPackaging) => void;
}) {
  return (
    <div className="mt-2 text-[12px] text-ink-600">
      <p className="mb-1.5 font-semibold text-ink-800">포장</p>
      <div role="radiogroup" aria-label="방문 수령 포장" className="grid grid-cols-2 gap-2">
        {(
          [
            ['none', '포장 없이 받기', 0],
            ['box', '포장해서 받기', fee],
          ] as const
        ).map(([id, label, price]) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={value === id}
            data-testid={`${testId}-${id}`}
            onClick={() => onChange(id)}
            className={`rounded-xl border px-2 py-2 text-center transition ${
              value === id ? 'border-brand-600 bg-brand-50/50 text-brand-700' : 'border-ink-100 bg-white text-ink-800'
            }`}
          >
            <span className="block font-semibold">{label}</span>
            <span className="num block text-[11px]">{won(price)}</span>
          </button>
        ))}
      </div>
      <p className="mt-2 leading-relaxed">{STORE_PICKUP_NOTE}</p>
    </div>
  );
}
