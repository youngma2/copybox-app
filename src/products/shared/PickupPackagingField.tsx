import { PICKUP_PACKAGING_OPTIONS, type PickupPackaging } from '../../config/delivery';

/**
 * 방문 수령 포장재 드롭박스 — 박스 있음(+1,000원) / 박스 없음(0원).
 * 방문 수령을 고른 상품(A4 흑백 출력 · 무한잉크 · 여유 제작 특가)에서만 보입니다.
 * 견적 요약과 주문서 두 곳에 놓이므로 scope 로 id 를 나눕니다.
 */
export default function PickupPackagingField({
  value,
  onChange,
  scope = 'summary',
  dense = false,
  hint = true,
}: {
  value: PickupPackaging;
  onChange: (next: PickupPackaging) => void;
  scope?: 'summary' | 'order';
  dense?: boolean;
  /** 안내 문구를 숨깁니다(견적 요약처럼 바로 위에 같은 안내가 있을 때). */
  hint?: boolean;
}) {
  const inputId = `pickup-packaging-select-${scope}`;
  return (
    <div data-testid={`pickup-packaging-${scope}`} className={dense ? 'mt-2' : 'mt-3'}>
      <label htmlFor={inputId} className={`block font-semibold text-ink-700 ${dense ? 'text-[10px]' : 'text-[12px]'}`}>
        포장재
      </label>
      <select
        id={inputId}
        data-testid={`pickup-packaging-select-${scope}`}
        aria-label="방문 수령 포장재"
        value={value}
        onChange={(event) => onChange(event.target.value as PickupPackaging)}
        className="field mt-1 !py-1.5 !text-[12px]"
      >
        {PICKUP_PACKAGING_OPTIONS.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
      {hint && (
        <p className="mt-1 text-[10px] leading-relaxed text-ink-400">
          방문 수령은 배송비 0원이고, 박스를 고르면 포장재비 1,000원이 더해집니다.
        </p>
      )}
    </div>
  );
}
