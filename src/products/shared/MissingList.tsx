import { useEffect, useRef } from 'react';

export interface MissingItem {
  id: string;
  label: string;
  consent?: boolean;
  onFix: () => void;
}

/** [결제하기] 바로 밑 — 빠진 필수 칸과 동의. 누르면 그 자리로 가고, 다 채우면 사라집니다. */
export default function MissingList({ items, shown }: { items: MissingItem[]; shown: number }) {
  const box = useRef<HTMLDivElement>(null);
  // 누를 때마다 아래 고정 막대에 가리지 않게 화면 가운데로 옵니다.
  useEffect(() => {
    if (shown > 0) box.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [shown]);

  if (shown === 0 || items.length === 0) return null;
  return (
    <div ref={box} role="alert" data-testid="order-missing" className="mt-3 rounded-xl border-2 border-rose-500 bg-rose-50 px-4 py-3">
      <p className="text-[15px] font-extrabold text-rose-700">
        {items.every((item) => item.consent) ? '필수 항목에 동의해 주세요' : '빠진 곳을 확인해 주세요'}
      </p>
      <ul className="mt-1.5 divide-y divide-rose-200">
        {items.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              data-testid={`missing-${item.id}`}
              onClick={item.onFix}
              className="flex min-h-11 w-full items-center justify-between gap-3 text-left text-[13px] font-semibold text-rose-700"
            >
              {item.label}
              <span className="shrink-0 underline underline-offset-4">바로 가기</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
