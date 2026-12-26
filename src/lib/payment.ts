import { ANONYMOUS, loadTossPayments } from '@tosspayments/tosspayments-sdk';
import { FILES_API_URL } from '../config/files';
import { PAYMENT_TEST_MODE, TOSS_CLIENT_KEY } from '../config/payment';
import { isSupabaseConfigured } from '../config/server';
import { productMeta } from '../products/registry';
import type { Order } from './storage/types';

/**
 * 토스페이먼츠 결제창
 *
 * 주문을 먼저 저장한 뒤 결제창을 엽니다(결제하고 돌아올 때 화면이 새로 열려 올린 파일이 사라지기 때문).
 * 결제가 끝나면 토스가 ?pay=success&order=접수번호&paymentKey=…&orderId=…&amount=… 를 붙여 돌려보냅니다.
 *
 * 그 값을 서버(Worker /pay/confirm)로 보내면 서버가 금액을 맞춰 보고 토스에 승인을 부탁합니다. 승인 전에는 돈이 나가지 않습니다.
 * 서버가 연결되지 않은 데모에서는 승인하지 않으므로 시험용 키만 받습니다.
 */

/** 서버가 결제를 승인하는지 (DB와 Worker가 모두 연결됐을 때) */
export const SERVER_APPROVAL = isSupabaseConfigured && Boolean(FILES_API_URL);

/** checking: 묻는 중 · pending: 답이 늦음(서버가 계속 확인) · refunding: 결제됐지만 돌려드림 */
export type PaymentApproval = 'checking' | 'done' | 'pending' | 'refunding' | 'failed';

export type PaymentReturn =
  | { result: 'success'; orderNumber: string; amount: number; paymentKey: string; orderId: string; approval?: PaymentApproval; message?: string }
  | { result: 'fail'; orderNumber: string; canceled: boolean; message: string };

export function canPay(order: Order): boolean {
  return (
    order.paymentStatus !== 'confirmed' &&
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
  if (!PAYMENT_TEST_MODE && !SERVER_APPROVAL) throw new Error('결제 승인 준비가 끝나지 않아 결제창을 열 수 없어요.');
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

/** 승인 답을 받기 전에 새로고침해도 이어서 물어볼 수 있게 이 탭에만 둡니다. */
const PENDING_KEY = 'copybox.payment.pending';

function readPending(): PaymentReturn | null {
  try {
    return JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? 'null') as PaymentReturn | null;
  } catch {
    return null;
  }
}

function keepPending(value: PaymentReturn | null) {
  try {
    if (value) sessionStorage.setItem(PENDING_KEY, JSON.stringify(value));
    else sessionStorage.removeItem(PENDING_KEY);
  } catch {
    /* 저장이 막힌 브라우저 — 새로고침하면 서버의 1분 예약이 맞춥니다. */
  }
}

/** 앱을 그리기 전에 한 번 — 결제창에서 돌아온 값을 읽고 주소에서 지웁니다. */
export function readPaymentReturn() {
  const params = new URLSearchParams(window.location.search);
  const result = params.get('pay');
  const orderNumber = params.get('order') ?? '';
  if (result !== 'success' && result !== 'fail') {
    if (SERVER_APPROVAL) returned = readPending();
    return;
  }
  returned =
    result === 'success'
      ? {
          result,
          orderNumber,
          amount: Number(params.get('amount')),
          paymentKey: params.get('paymentKey') ?? '',
          orderId: params.get('orderId') ?? '',
          ...(SERVER_APPROVAL ? { approval: 'checking' as const } : {}),
        }
      : {
          result,
          orderNumber,
          canceled: params.get('code') === 'PAY_PROCESS_CANCELED' || params.get('code') === 'USER_CANCEL',
          message: params.get('message') ?? '',
        };
  if (SERVER_APPROVAL) keepPending(returned.result === 'success' ? returned : null);
  window.history.replaceState(null, '', `${window.location.pathname}#/history?order=${encodeURIComponent(orderNumber)}`);
}

export function paymentReturn(): PaymentReturn | null {
  return returned;
}

/** 서버에 승인을 부탁합니다. 같은 결제를 여러 번 보내도 한 번만 승인됩니다. */
async function askApproval(paid: PaymentReturn & { result: 'success' }): Promise<{ approval: PaymentApproval; message?: string }> {
  try {
    const response = await fetch(`${FILES_API_URL}/pay/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paymentKey: paid.paymentKey, orderId: paid.orderId, amount: paid.amount }),
    });
    const body = (await response.json()) as { result?: PaymentApproval; message?: string; error?: string };
    if (response.ok && body.result) return { approval: body.result, message: body.message };
    // 결제 값이 잘못된 때만 실패입니다. 나머지는 결제됐는지 아직 모르는 것입니다.
    return response.status === 400 ? { approval: 'failed', message: body.error } : { approval: 'pending' };
  } catch {
    return { approval: 'pending' };
  }
}

/** 결제창에서 돌아온 결제를 끝맺습니다. 답이 늦으면 몇 번 더 묻고, 바뀔 때마다 onChange 로 알립니다. */
export async function settleReturn(paid: PaymentReturn, onChange: (value: PaymentReturn) => void): Promise<void> {
  if (paid.result !== 'success' || !paid.approval) return;
  for (let tries = 0; tries < 6; tries += 1) {
    if (tries > 0) await new Promise((next) => setTimeout(next, 5000));
    const answer = await askApproval(paid);
    onChange({ ...paid, ...answer });
    if (answer.approval !== 'pending') {
      keepPending(null);
      return;
    }
  }
}
