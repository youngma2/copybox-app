/**
 * 토스페이먼츠 결제 승인·취소 (45차)
 *
 * 카드 번호는 토스 결제창에서만 받습니다. 여기서는 토스가 준 결제 열쇠(paymentKey)로 승인·조회·취소만 합니다.
 * 답을 못 받은 결제는 '실패'로 단정하지 않고 남겨 두었다가 1분 예약이 토스에 물어 맞춥니다.
 * 형식: https://docs.tosspayments.com/reference
 */
import { HttpError } from './http-error';
import type { Rpc } from './mirror';

export interface PaymentEnv {
  /** 토스 시크릿 키 (wrangler secret put TOSS_SECRET_KEY) — 없으면 결제를 받지 않습니다. */
  TOSS_SECRET_KEY?: string;
}

const API = 'https://api.tosspayments.com/v1/payments';
/** 토스 안내: 결제 API 는 길게 걸릴 수 있음. 넘으면 답을 모르는 것으로 두고 나중에 맞춥니다. */
const TIMEOUT_MS = 25_000;
/** 환불이 이만큼 안 되면 사장님께 메일 한 통 */
const ALERT_ATTEMPTS = 5;

interface TossPayment {
  status: string;
  totalAmount: number;
  orderId: string;
  method: string | null;
  approvedAt: string | null;
  receipt: { url: string } | null;
}

type Answer = { ok: true; payment: TossPayment } | { ok: false; status: number; code: string; message: string };

export interface PaymentRow {
  id: string;
  order_id: string;
  payment_key: string;
  toss_order_id: string;
  amount: number;
  status: 'confirming' | 'done' | 'failed' | 'canceling' | 'canceled';
  cancel_reason: string | null;
  attempts: number;
}

export type PayResult = { result: 'done' | 'pending' | 'refunding' } | { result: 'failed'; message: string };

/** 답이 없거나(시간 초과·끊김) 토스 쪽 오류면 status 0 또는 5xx 로 돌려줍니다. */
async function toss(env: PaymentEnv, path: string, body?: unknown, idempotencyKey?: string): Promise<Answer> {
  let response: Response;
  try {
    response = await fetch(`${API}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        Authorization: `Basic ${btoa(`${env.TOSS_SECRET_KEY}:`)}`,
        'Content-Type': 'application/json',
        ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return { ok: false, status: 0, code: 'NO_ANSWER', message: '토스가 답하지 않음' };
  }
  const data = (await response.json().catch(() => null)) as (TossPayment & { code?: string; message?: string }) | null;
  if (response.ok && data) return { ok: true, payment: data };
  return { ok: false, status: response.ok ? 0 : response.status, code: data?.code ?? 'UNKNOWN', message: data?.message ?? '' };
}

/** 토스가 확실히 답한 것(4xx). 진행 중(409)·너무 잦음(429)·열쇠 문제(401·403)는 결제가 안 된 증거가 아닙니다. */
const isFirm = (answer: Answer & { ok: false }) => answer.status >= 400 && answer.status < 500 && ![401, 403, 409, 429].includes(answer.status);

const errorText = (answer: Answer & { ok: false }) => `${answer.code} ${answer.message}`.trim();

const lookUp = (env: PaymentEnv, row: PaymentRow) => toss(env, `/${encodeURIComponent(row.payment_key)}`);

async function finish(rpc: Rpc, row: PaymentRow, payment: TossPayment | null, error?: string): Promise<PaymentRow['status']> {
  return rpc<PaymentRow['status']>('copybox_payment_finish', payment
    ? {
        p_id: row.id, p_ok: true, p_total: payment.orderId === row.toss_order_id ? payment.totalAmount : -1, p_method: payment.method,
        p_receipt_url: payment.receipt?.url ?? null, p_approved_at: payment.approvedAt,
      }
    : { p_id: row.id, p_ok: false, p_error: error ?? null });
}

/** 승인을 부탁하고 답에 맞춰 적습니다. 모르면 'confirming' 그대로 둡니다. */
async function settleConfirm(env: PaymentEnv, rpc: Rpc, row: PaymentRow): Promise<{ status: PaymentRow['status']; message?: string }> {
  const answer = await toss(env, '/confirm', { paymentKey: row.payment_key, orderId: row.toss_order_id, amount: row.amount }, `${row.id}-confirm-${row.attempts}`);
  if (answer.ok && answer.payment.status === 'DONE') return { status: await finish(rpc, row, answer.payment) };

  // 거절이든 모르는 답이든, 실제로 결제됐는지 토스에 다시 물어보고 정합니다.
  const now = await lookUp(env, row);
  if (now.ok && now.payment.status === 'DONE') return { status: await finish(rpc, row, now.payment) };
  const error = answer.ok ? `상태 ${answer.payment.status}` : errorText(answer);
  const ended = now.ok ? ['ABORTED', 'EXPIRED', 'CANCELED', 'PARTIAL_CANCELED'].includes(now.payment.status) : now.status === 404;
  if (ended || (!answer.ok && isFirm(answer) && now.ok)) {
    return { status: await finish(rpc, row, null, error), message: answer.ok ? '' : answer.message };
  }
  await rpc('copybox_payment_error', { p_id: row.id, p_error: error });
  return { status: 'confirming' };
}

/** 전액 취소. 이미 취소된 결제면 된 것으로 봅니다. */
async function settleRefund(env: PaymentEnv, rpc: Rpc, row: PaymentRow): Promise<boolean> {
  const answer = await toss(env, `/${encodeURIComponent(row.payment_key)}/cancel`, { cancelReason: row.cancel_reason ?? '주문 취소' }, `${row.id}-cancel-${row.attempts}`);
  let done = answer.ok && answer.payment.status === 'CANCELED';
  if (!done) {
    const now = await lookUp(env, row);
    done = now.ok && now.payment.status === 'CANCELED';
  }
  if (done) await rpc('copybox_refund_done', { p_id: row.id });
  else await rpc('copybox_payment_error', { p_id: row.id, p_error: answer.ok ? `상태 ${answer.payment.status}` : errorText(answer) });
  return done;
}

function needKey(env: PaymentEnv): void {
  if (!env.TOSS_SECRET_KEY) throw new HttpError(503, '결제 준비가 끝나지 않았어요. 잠시 뒤 다시 해 주세요.');
}

/** 결제창에서 돌아온 결제 승인. 로그인이 끊겨도 결제가 버려지지 않게 로그인 없이 받고, 손님 정보는 돌려주지 않습니다. */
export async function confirmPayment(env: PaymentEnv, rpc: Rpc, body: { paymentKey?: unknown; orderId?: unknown; amount?: unknown }): Promise<PayResult> {
  const { paymentKey, orderId, amount } = body;
  if (typeof paymentKey !== 'string' || !/^[\w-]{1,200}$/.test(paymentKey) || typeof orderId !== 'string' || !/^[A-Za-z0-9_=-]{6,64}$/.test(orderId) || !Number.isSafeInteger(amount) || (amount as number) > 2_000_000_000) {
    throw new HttpError(400, '결제 정보가 맞지 않아요.');
  }
  needKey(env);
  const begun = await rpc<{ state: string; id?: string; amount?: number; toss_order_id?: string; message?: string | null }>('copybox_payment_begin', {
    p_toss_order_id: orderId, p_payment_key: paymentKey, p_amount: amount as number,
  });
  let status = begun.state;
  let message = begun.state === 'refused' ? begun.message : '';
  if (begun.state === 'go') {
    // 1분 예약이나 다른 창과 겹치지 않게 이 결제를 집어 갑니다.
    const [row] = await rpc<PaymentRow[]>('copybox_payment_due', { p_limit: 1, p_id: begun.id! });
    if (!row) return { result: 'pending' };
    const settled = await settleConfirm(env, rpc, row);
    status = settled.status;
    message = settled.message;
  }
  if (status === 'done') return { result: 'done' };
  if (status === 'confirming') return { result: 'pending' };
  if (status === 'canceling' || status === 'canceled') return { result: 'refunding' };
  return { result: 'failed', message: message || '결제가 되지 않았어요. 다시 결제해 주세요.' };
}

/** 주문 취소. asUser 는 부른 사람의 토큰으로 DB 함수를 부릅니다(권한과 취소할 수 있는 때는 DB가 봅니다). */
export async function cancelOrder(env: PaymentEnv, rpc: Rpc, asUser: Rpc, body: { orderId?: unknown; reason?: unknown }): Promise<{ refund: 'done' | 'pending' | 'none' }> {
  if (typeof body.orderId !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.orderId)) throw new HttpError(400, '주문을 다시 골라 주세요.');
  const { payment_id, waiting } = await asUser<{ payment_id: string | null; waiting: boolean }>('copybox_cancel_order', {
    p_order_id: body.orderId, p_reason: typeof body.reason === 'string' ? body.reason.slice(0, 40) : 'change_mind',
  });
  if (!payment_id) return { refund: waiting ? 'pending' : 'none' };
  if (!env.TOSS_SECRET_KEY) return { refund: 'pending' };
  try {
    const [row] = await rpc<PaymentRow[]>('copybox_payment_due', { p_limit: 1, p_id: payment_id });
    return { refund: row && (await settleRefund(env, rpc, row)) ? 'done' : 'pending' };
  } catch (error) {
    // 주문은 이미 취소됐습니다. 환불은 1분 예약이 이어서 합니다.
    console.error('환불을 바로 못 함', error instanceof Error ? error.message : error);
    return { refund: 'pending' };
  }
}

/** 1분 예약 — 답을 못 받은 승인과 환불을 맞춥니다. */
export async function settlePayments(env: PaymentEnv, rpc: Rpc, alertOwner: (subject: string, text: string) => Promise<unknown>): Promise<void> {
  if (!env.TOSS_SECRET_KEY) return;
  const rows = await rpc<PaymentRow[]>('copybox_payment_due', { p_limit: 10 });
  for (const row of rows) {
    try {
      const open = row.status === 'canceling' ? !(await settleRefund(env, rpc, row)) : (await settleConfirm(env, rpc, row)).status === 'confirming';
      if (open && row.attempts === ALERT_ATTEMPTS) {
        await alertOwner(
          `[카피박스] ${row.status === 'canceling' ? '환불' : '결제 확인'}이 안 되고 있어요`,
          `결제번호 ${row.toss_order_id}, ${row.amount.toLocaleString('ko-KR')}원이에요.\n계속 다시 해 보고 있어요. 토스페이먼츠 상점관리자에서 이 결제의 상태를 확인해 주세요.`,
        );
      }
    } catch (error) {
      console.error('결제 맞추기 실패', row.id, error instanceof Error ? error.message : error);
    }
  }
}
