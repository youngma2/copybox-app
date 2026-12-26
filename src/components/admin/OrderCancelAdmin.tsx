import { useState } from 'react';
import { won } from '../../lib/format';
import { formatOrderDate } from '../../lib/order';
import { CANCEL_REASON_LABEL, cancelBlock, cancelRequestState } from '../../lib/cancel';
import type { CancelReason, OrderWithCustomer } from '../../lib/storage/types';

interface Props {
  order: OrderWithCustomer;
  busy: boolean;
  onCancel: (orderId: string, reason: CancelReason) => void;
  onRefuse: (orderId: string, body: string) => void;
}

function refundText(order: OrderWithCustomer): string {
  return order.paymentStatus === 'confirmed' ? `결제한 ${won(order.totalPrice)}을 모두 환불하고 주문을 취소해요.` : '결제 전 주문이라 환불 없이 주문만 취소해요.';
}

const yes = 'min-h-10 rounded-lg bg-rose-600 px-4 text-[13px] font-bold text-white disabled:opacity-50';
const no = 'min-h-10 rounded-lg border border-ink-200 bg-white px-4 text-[13px] font-semibold text-ink-700 disabled:opacity-50';

/** 손님이 보낸 취소 요청 — 받아 주기 · 거절 */
export function CancelRequestBox({ order, busy, onCancel, onRefuse }: Props) {
  const [step, setStep] = useState<'accept' | 'refuse' | null>(null);
  const [body, setBody] = useState('');
  const state = cancelRequestState(order);
  if (state !== 'waiting' && state !== 'refused') return null;
  if (state === 'refused') {
    return (
      <p data-testid={`admin-cancel-refused-${order.orderNumber}`} className="rounded-lg bg-ink-50 px-3 py-2 text-[12px] leading-relaxed text-ink-600">
        취소 요청을 거절했어요 · {formatOrderDate(order.cancelRefusedAt!)}
        {order.cancelRefusal ? ` · ${order.cancelRefusal}` : ''}
      </p>
    );
  }
  return (
    <div data-testid={`admin-cancel-request-${order.orderNumber}`} className="rounded-xl border-2 border-rose-400 bg-rose-50 px-3.5 py-3">
      <p className="text-[14px] font-extrabold text-rose-800">손님이 취소를 요청했어요</p>
      <p className="mt-1 whitespace-pre-line break-words text-[13px] leading-relaxed text-ink-900">{order.cancelRequest}</p>
      <p className="num mt-0.5 text-[11px] text-ink-500">{formatOrderDate(order.cancelRequestedAt!)}</p>
      {step === null && (
        <div className="mt-2.5 flex gap-2">
          <button type="button" data-testid={`admin-cancel-accept-${order.orderNumber}`} disabled={busy} onClick={() => setStep('accept')} className={yes}>
            받아 주기
          </button>
          <button type="button" data-testid={`admin-cancel-refuse-${order.orderNumber}`} disabled={busy} onClick={() => setStep('refuse')} className={no}>
            거절
          </button>
        </div>
      )}
      {step === 'accept' && (
        <div className="mt-2.5">
          <p className="text-[13px] font-bold text-ink-900">{refundText(order)}</p>
          <div className="mt-2 flex gap-2">
            <button type="button" data-testid={`admin-cancel-accept-yes-${order.orderNumber}`} disabled={busy} onClick={() => onCancel(order.id, 'requested')} className={yes}>
              취소하고 환불하기
            </button>
            <button type="button" onClick={() => setStep(null)} className={no}>
              뒤로
            </button>
          </div>
        </div>
      )}
      {step === 'refuse' && (
        <div className="mt-2.5">
          <label className="block text-[12px] font-bold text-ink-800">
            손님에게 보일 이유 (안 적어도 돼요)
            <textarea
              rows={2}
              maxLength={300}
              value={body}
              data-testid={`admin-cancel-refuse-text-${order.orderNumber}`}
              onChange={(event) => setBody(event.target.value)}
              placeholder="예) 이미 인쇄가 끝났어요."
              className="field mt-1 resize-none !py-2 !text-[13px]"
            />
          </label>
          <div className="mt-2 flex gap-2">
            <button type="button" data-testid={`admin-cancel-refuse-yes-${order.orderNumber}`} disabled={busy} onClick={() => onRefuse(order.id, body)} className={yes}>
              거절하기
            </button>
            <button type="button" onClick={() => setStep(null)} className={no}>
              뒤로
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** 사장님이 먼저 취소할 때 — 이유를 골라야 하고, 접수 뒤에는 카피박스 쪽 이유만 됩니다 */
export function OwnerCancel({ order, busy, onCancel }: Omit<Props, 'onRefuse'>) {
  const [reason, setReason] = useState<CancelReason | null>(null);
  if (order.status === 'canceled') {
    return (
      <p data-testid={`admin-canceled-${order.orderNumber}`} className="rounded-lg bg-ink-50 px-3 py-2 text-[13px] font-semibold text-ink-700">
        취소한 주문이에요{order.cancelReason ? ` · ${CANCEL_REASON_LABEL[order.cancelReason]}` : ''}
      </p>
    );
  }
  const choices: [CancelReason, string][] = [
    ...(cancelBlock(order) ? [] : [['change_mind', '손님이 부탁함'] as [CancelReason, string]]),
    ['rejected', '만들 수 없는 주문'],
    ['fault', '카피박스 잘못 (불량·오타·누락)'],
  ];
  return (
    <details className="rounded-lg border border-ink-100 bg-white px-3 py-2" data-testid={`admin-cancel-${order.orderNumber}`}>
      <summary className="cursor-pointer text-[12px] font-semibold text-ink-600">주문 취소·환불</summary>
      <fieldset className="mt-2 space-y-1.5">
        <legend className="text-[12px] font-bold text-ink-800">취소하는 이유</legend>
        {choices.map(([value, label]) => (
          <label key={value} className="flex min-h-9 items-center gap-2 text-[13px] text-ink-800">
            <input
              type="radio"
              name={`cancel-${order.id}`}
              checked={reason === value}
              data-testid={`admin-cancel-reason-${value}`}
              onChange={() => setReason(value)}
            />
            {label}
          </label>
        ))}
      </fieldset>
      {reason && <p className="mt-1.5 text-[12px] font-semibold text-ink-800">{refundText(order)}</p>}
      <button
        type="button"
        data-testid={`admin-cancel-yes-${order.orderNumber}`}
        disabled={busy || !reason}
        onClick={() => reason && onCancel(order.id, reason)}
        className={`${yes} mt-2`}
      >
        주문 취소하기
      </button>
    </details>
  );
}
