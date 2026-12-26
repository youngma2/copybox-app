import { ANONYMOUS, loadTossPayments } from '@tosspayments/tosspayments-sdk';
import { PAYMENT_TEST_MODE, TOSS_CLIENT_KEY } from '../config/payment';
import { productMeta } from '../products/registry';
import type { Order } from './storage/types';

/**
 * 토스페이먼츠 결제창
 *
 * 주문을 먼저 저장한 뒤 결제창을 엽니다(결제하고 돌아올 때 화면이 새로 열려 올린 파일이 사라지기 때문).
 * 결제가 끝나면 토스가 ?pay=success&order=주문번호&paymentKey=…&orderId=…&amount=… 를 붙여 돌려보냅니다.
 *
 * 아직 없는 것: 서버에서 금액을 맞춰 보고 결제를 승인하는 단계(시크릿 키 필요). 승인하지 않은 결제는
 * 돈이 나가지 않으므로, 이 단계를 만들기 전에는 시험용 키만 받습니다.
 */

export type PaymentReturn =
  | { result: 'success'; orderNumber: string; amount: number }
  | { result: 'fail'; orderNumber: string; canceled: boolean; message: string };

export function canPay(order: Order): boolean {
  return (
    order.paymentStatus === 'awaiting_deposit' &&
    order.status !== 'canceled' &&
    order.totalPrice > 0 &&
    (order.paymentMethod === 'card' || order.paymentMethod === 'easy_pay')
  );
}

function returnUrl(result: PaymentReturn['result'], orderNumber: string): string {
  const { origin, pathname } = window.location;
  return `${origin}${pathname}?${new URLSearchParams({ pay: result, order: orderNumber })}`;
}

/** 결제창을 엽니다. 손님이 창을 닫으면 'canceled', 결제하면 화면이 returnUrl 로 옮겨 갑니다. */
export async function openPaymentWindow(order: Order): Promise<'canceled' | 'moved'> {
  if (!PAYMENT_TEST_MODE) throw new Error('결제 승인 준비가 끝나지 않아 결제창을 열 수 없어요.');
  try {
    const toss = await loadTossPayments(TOSS_CLIENT_KEY);
    await toss.payment({ customerKey: ANONYMOUS }).requestPayment({
      method: 'CARD', // 카드와 간편결제를 함께 고르는 통합결제창
      amount: { currency: 'KRW', value: order.totalPrice },
      // 다시 결제할 수 있게 시도마다 다른 번호를 씁니다.
      orderId: `${order.orderNumber}-${Date.now().toString(36)}`,
      orderName: `카피박스 ${productMeta(order.product === 'eco' ? 'print' : order.product).navLabel}`,
      successUrl: returnUrl('success', order.orderNumber),
      failUrl: returnUrl('fail', order.orderNumber),
      card: { flowMode: 'DEFAULT' },
    });
    return 'moved';
  } catch (error) {
    if ((error as { code?: string } | null)?.code === 'USER_CANCEL') return 'canceled';
    throw error;
  }
}

let returned: PaymentReturn | null = null;

/** 앱을 그리기 전에 한 번 — 결제창에서 돌아온 값을 읽고 주소에서 지웁니다. */
export function readPaymentReturn() {
  const params = new URLSearchParams(window.location.search);
  const result = params.get('pay');
  const orderNumber = params.get('order') ?? '';
  if (result !== 'success' && result !== 'fail') return;
  returned =
    result === 'success'
      ? { result, orderNumber, amount: Number(params.get('amount')) }
      : {
          result,
          orderNumber,
          canceled: params.get('code') === 'PAY_PROCESS_CANCELED' || params.get('code') === 'USER_CANCEL',
          message: params.get('message') ?? '',
        };
  window.history.replaceState(null, '', `${window.location.pathname}#/history?order=${encodeURIComponent(orderNumber)}`);
}

export function paymentReturn(): PaymentReturn | null {
  return returned;
}
