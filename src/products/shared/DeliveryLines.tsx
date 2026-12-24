import { PARCEL_FEE_NOTE, PICKUP_SHORT, type PickupMethod } from '../../config/delivery';
import { won } from '../../lib/format';
import type { ShippingView } from '../types';

/** 옵션 단계의 받는 방법 안내 — 방법마다 이름·기간·금액 한 줄 (고르기는 금액·주문 단계에서) */
export default function DeliveryLines({ methods, shipping }: { methods: PickupMethod[]; shipping: ShippingView }) {
  return (
    <div data-testid="delivery-lines" className="text-[12px] text-ink-600">
      <p className="mb-1.5 text-[13px] font-bold text-ink-800">받는 방법</p>
      <ul className="space-y-1.5">
        {methods.map((method) => {
          const fee = shipping.methodFees?.[method];
          return (
            <li key={method} className="flex justify-between gap-3">
              <span className="min-w-0">
                {PICKUP_SHORT[method]} <span className="text-ink-400">{shipping.methodNotes?.[method]}</span>
              </span>
              {typeof fee === 'number' && <span className="num shrink-0 text-ink-800">{won(fee)}</span>}
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-[11px] leading-relaxed text-ink-400">{PARCEL_FEE_NOTE} 받는 방법은 주문할 때 골라요.</p>
    </div>
  );
}
