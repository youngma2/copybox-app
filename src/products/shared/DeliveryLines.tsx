import { PARCEL_FEE_NOTE, PICKUP_SHORT, type PickupMethod } from '../../config/delivery';
import { won } from '../../lib/format';
import type { ShippingView } from '../types';

/** 옵션 단계의 받는 방법 안내 — 방법마다 이름·기간·금액 한 줄 (고르기는 금액·주문 단계에서) */
export default function DeliveryLines({ methods, shipping }: { methods: PickupMethod[]; shipping: ShippingView }) {
  return (
    <div data-testid="delivery-lines" className="text-[14px] text-ink-600">
      <p className="opt-title mb-1.5">받는 방법</p>
      <ul className="divide-y divide-ink-100 border-t border-ink-100">
        {methods.map((method) => {
          const fee = shipping.methodFees?.[method];
          return (
            <li key={method} className="flex items-center justify-between gap-3 py-3">
              <span className="min-w-0">
                <span className="block text-[15px] font-bold text-ink-900">{PICKUP_SHORT[method]}</span>
                <span className="block text-[13px]">{shipping.methodNotes?.[method]}</span>
              </span>
              {typeof fee === 'number' && <span className="num shrink-0 text-[16px] font-extrabold text-ink-900">{won(fee)}</span>}
            </li>
          );
        })}
      </ul>
      <p className="opt-note mt-2">{PARCEL_FEE_NOTE} 받는 방법은 주문할 때 골라요.</p>
    </div>
  );
}
