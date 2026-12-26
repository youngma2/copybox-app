import { useState } from 'react';
import { needsProof, proofProductName } from '../../config/goods';
import type { OrderWithCustomer } from '../../lib/storage/types';

/** [접수] — 이때부터 인쇄 파일이 나오고 손님이 바로 취소할 수 없습니다 (config/accept.ts) */
export default function OrderAccept({ order, busy, onAccept }: { order: OrderWithCustomer; busy: boolean; onAccept: () => void }) {
  const [asking, setAsking] = useState(false);
  const waitingProof = needsProof(order.product) && order.proofStatus !== 'confirmed';
  const unpaid = order.paymentStatus !== 'confirmed';
  return (
    <div data-testid={`admin-accept-box-${order.orderNumber}`} className="rounded-xl border-2 border-brand-500 bg-brand-50/60 px-3.5 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0 flex-1 basis-[200px]">
          <p className="text-[14px] font-extrabold text-ink-900">접수 전이에요</p>
          <p className="mt-0.5 text-[12px] leading-relaxed text-ink-700">
            {waitingProof
              ? `손님이 ${proofProductName(order.product)} 시안을 확정하면 접수할 수 있어요.`
              : '접수하면 인쇄 파일을 받을 수 있어요. 그 전에는 손님이 바로 취소할 수 있어요.'}
          </p>
        </div>
        {!asking && (
          <button
            type="button"
            data-testid={`admin-accept-${order.orderNumber}`}
            disabled={busy || waitingProof}
            onClick={() => setAsking(true)}
            className="min-h-11 shrink-0 rounded-xl bg-brand-600 px-6 text-[14px] font-extrabold text-white transition hover:bg-brand-700 disabled:opacity-40"
          >
            접수
          </button>
        )}
      </div>
      {asking && (
        <div className="mt-2.5 rounded-lg border border-brand-200 bg-white px-3 py-2.5">
          <p className="text-[13px] font-bold text-ink-900">이 주문을 접수할까요?</p>
          <p className="mt-0.5 text-[12px] leading-relaxed text-ink-700">
            접수한 뒤에는 되돌릴 수 없고, 손님은 취소 요청만 보낼 수 있어요.
          </p>
          {unpaid && (
            <p data-testid="admin-accept-unpaid" className="mt-1 text-[12px] font-bold text-rose-700">
              아직 결제를 확인하지 않은 주문이에요. 결제부터 확인해 주세요.
            </p>
          )}
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              data-testid={`admin-accept-yes-${order.orderNumber}`}
              disabled={busy}
              onClick={onAccept}
              className="min-h-10 rounded-lg bg-brand-600 px-4 text-[13px] font-bold text-white disabled:opacity-50"
            >
              접수하기
            </button>
            <button type="button" onClick={() => setAsking(false)} className="min-h-10 rounded-lg border border-ink-200 bg-white px-4 text-[13px] font-semibold text-ink-700">
              아니요
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
