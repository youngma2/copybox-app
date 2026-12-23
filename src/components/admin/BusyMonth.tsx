import { MONTHLY_ORDER_ALERT, monthOrderCount } from '../../lib/order';
import type { OrderWithCustomer } from '../../lib/storage/types';

/** 관리자 어느 탭에서나 보이는 안내 — 한 달 주문이 30건을 넘으면 택배사 계약을 알아볼 때 */
export function BusyMonthAlert({ orders }: { orders: OrderWithCustomer[] }) {
  const count = monthOrderCount(orders);
  if (count <= MONTHLY_ORDER_ALERT) return null;
  return (
    <p role="status" data-testid="busy-month-alert" className="mt-3 rounded-xl border border-brand-100 bg-brand-50 px-3 py-2.5 text-[12px] font-bold leading-relaxed text-brand-700">
      이번 달 주문이 {count}건으로 {MONTHLY_ORDER_ALERT}건을 넘었어요. 대한통운 같은 택배사와 계약을 알아볼 때예요.
    </p>
  );
}
