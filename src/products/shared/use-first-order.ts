import { useCallback, useEffect, useState } from 'react';
import { FIRST_ORDER_REJECTED } from '../../config/first-order';
import { store } from '../../lib/storage';
import type { Customer, Order } from '../../lib/storage/types';

/** 지금 이 손님에게 첫 주문 할인을 보여 줄지. 마지막 확인은 주문을 저장할 때 저장소(DB)가 합니다. */
export function useFirstOrderOffer(customer: Customer | null, receipt: Order | null) {
  const [open, setOpen] = useState(false);
  const [rejected, setRejected] = useState(false);
  const customerId = customer?.id;
  const receiptId = receipt?.id;

  useEffect(() => {
    let alive = true;
    store
      .isFirstOrderOpen()
      .catch(() => false)
      .then((next) => {
        if (alive) setOpen(next);
      });
    return () => {
      alive = false;
    };
  }, [customerId, receiptId]);

  /** 저장이 거절되면 할인을 뺀 금액으로 바꿔, 손님이 확인하고 다시 누르게 합니다. */
  const guard = useCallback(async (submit: () => Promise<void>) => {
    try {
      await submit();
    } catch (error) {
      if (error instanceof Error && error.message.includes(FIRST_ORDER_REJECTED)) {
        setRejected(true);
        throw new Error(FIRST_ORDER_REJECTED);
      }
      throw error;
    }
  }, []);

  return { open: open && !rejected, guard };
}
