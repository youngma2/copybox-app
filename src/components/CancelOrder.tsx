import { useState } from 'react';
import { won } from '../lib/format';
import { cancelBlock, cancelRequestState } from '../lib/cancel';
import type { Order } from '../lib/storage/types';

const outline = 'min-h-11 rounded-xl border border-ink-200 bg-white px-4 text-[13px] font-bold text-ink-700 transition hover:bg-ink-50 disabled:opacity-50';
const danger = 'min-h-11 rounded-xl bg-rose-600 px-4 text-[13px] font-bold text-white disabled:opacity-50';

/** 손님 — 접수 전에는 [주문 취소], 접수 뒤에는 [취소 요청] (규칙은 lib/cancel.ts) */
export default function CancelOrder({
  order,
  onCancel,
  onRequest,
}: {
  order: Order;
  onCancel: (orderId: string) => Promise<void>;
  onRequest: (orderId: string, body: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const paid = order.paymentStatus === 'confirmed';

  async function run(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
      setOpen(false);
    } catch {
      /* 알림은 App 이 띄웁니다 */
    } finally {
      setBusy(false);
    }
  }

  if (order.status === 'canceled') {
    return (
      <div data-testid={`canceled-${order.orderNumber}`} className="rounded-xl bg-ink-50 px-3.5 py-3 text-[13px] leading-relaxed text-ink-700">
        <p className="font-bold text-ink-900">취소한 주문이에요</p>
        {order.cancelReason === 'rejected' && <p>만들 수 없는 주문이라 취소했어요.</p>}
        {order.cancelReason === 'fault' && <p>카피박스 잘못으로 취소했어요. 불편을 드려 죄송합니다.</p>}
        {paid && <p>결제하신 {won(order.totalPrice)}은 결제하신 방법으로 돌려드려요. 카드사에 따라 며칠 걸릴 수 있어요.</p>}
      </div>
    );
  }

  if (!cancelBlock(order)) {
    return (
      <div data-testid={`cancel-box-${order.orderNumber}`} className="rounded-xl border border-ink-100 px-3.5 py-3">
        {open ? (
          <>
            <p className="text-[14px] font-bold text-ink-900">이 주문을 취소할까요?</p>
            <p className="mt-0.5 text-[12px] leading-relaxed text-ink-700">
              {paid ? `결제하신 ${won(order.totalPrice)}을 모두 환불해 드려요. ` : ''}취소한 주문은 되살릴 수 없어요.
            </p>
            <div className="mt-2.5 flex gap-2">
              <button type="button" data-testid={`cancel-yes-${order.orderNumber}`} disabled={busy} onClick={() => void run(() => onCancel(order.id))} className={danger}>
                {busy ? '취소하는 중…' : '주문 취소하기'}
              </button>
              <button type="button" disabled={busy} onClick={() => setOpen(false)} className={outline}>
                아니요
              </button>
            </div>
          </>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="min-w-0 flex-1 basis-[180px] text-[12px] leading-relaxed text-ink-600">매장에서 접수하기 전이라 바로 취소할 수 있어요.</p>
            <button type="button" data-testid={`cancel-${order.orderNumber}`} onClick={() => setOpen(true)} className={outline}>
              주문 취소
            </button>
          </div>
        )}
      </div>
    );
  }

  const state = cancelRequestState(order);
  if (state === null) return null;
  if (state === 'waiting') {
    return (
      <div data-testid={`cancel-waiting-${order.orderNumber}`} className="rounded-xl bg-sun/20 px-3.5 py-3 text-[13px] leading-relaxed text-ink-800">
        <p className="font-bold text-ink-900">취소 요청을 보냈어요</p>
        <p>매장에서 확인하고 있어요. 답이 오기 전까지 주문은 그대로 진행돼요.</p>
      </div>
    );
  }
  if (state === 'refused') {
    return (
      <div data-testid={`cancel-refused-${order.orderNumber}`} className="rounded-xl bg-ink-50 px-3.5 py-3 text-[13px] leading-relaxed text-ink-700">
        <p className="font-bold text-ink-900">취소해 드리지 못했어요</p>
        <p>{order.cancelRefusal || '이미 제작을 시작해 취소가 어려워요.'} 궁금한 점은 문의에 남겨 주세요.</p>
      </div>
    );
  }
  return (
    <div data-testid={`cancel-box-${order.orderNumber}`} className="rounded-xl border border-ink-100 px-3.5 py-3">
      {open ? (
        <>
          <label className="block text-[14px] font-bold text-ink-900">
            취소하시려는 이유를 적어 주세요
            <textarea
              rows={3}
              maxLength={300}
              value={body}
              data-testid={`cancel-request-text-${order.orderNumber}`}
              onChange={(event) => setBody(event.target.value)}
              className="field mt-1.5 resize-none !py-2 !text-[14px] !font-normal"
            />
          </label>
          <p className="mt-1 text-[12px] leading-relaxed text-ink-600">
            이미 제작을 시작해서 취소해 드리지 못할 수 있어요. 요청은 한 번만 보낼 수 있어요.
          </p>
          <div className="mt-2.5 flex gap-2">
            <button
              type="button"
              data-testid={`cancel-request-send-${order.orderNumber}`}
              disabled={busy || !body.trim()}
              onClick={() => void run(() => onRequest(order.id, body))}
              className={danger}
            >
              {busy ? '보내는 중…' : '취소 요청 보내기'}
            </button>
            <button type="button" disabled={busy} onClick={() => setOpen(false)} className={outline}>
              닫기
            </button>
          </div>
        </>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="min-w-0 flex-1 basis-[180px] text-[12px] leading-relaxed text-ink-600">
            매장에서 접수해 만들고 있어요. 취소는 요청하시면 매장에서 보고 답해 드려요.
          </p>
          <button type="button" data-testid={`cancel-request-${order.orderNumber}`} onClick={() => setOpen(true)} className={outline}>
            취소 요청
          </button>
        </div>
      )}
    </div>
  );
}
