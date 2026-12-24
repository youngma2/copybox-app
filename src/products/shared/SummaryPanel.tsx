import type { ReactNode } from 'react';
import { COLOR_NOTE } from '../../config/store';
import { vatSplitText, won } from '../../lib/format';
import { PICKUP_SHORT, type PickupMethod } from '../../config/delivery';
import type { UploadedFileMeta } from '../../components/Uploader';
import type { QuoteLine, QuoteView } from '../types';
import { IconArrowRight, IconClock, IconFile, IconPrinter, IconShield } from '../../components/Icons';

/** 자동 견적 요약 카드 — 상품 모듈이 만든 숫자(QuoteView)만 그립니다. */
export default function SummaryPanel({
  view,
  pickup,
  file,
  onOrder,
  onChangePickup,
  pickupExtra,
}: {
  view: QuoteView;
  pickup: PickupMethod;
  file: UploadedFileMeta | null;
  onOrder: () => void;
  onChangePickup: (pickup: PickupMethod) => void;
  /** 방문 수령일 때 포장 고르기 */
  pickupExtra?: ReactNode;
}) {
  const isDelivery = pickup !== 'store';
  const pickupOptions: PickupMethod[] = view.pickupOptions.length > 0 ? view.pickupOptions : ['store', 'delivery'];

  return (
    <aside className="lg:sticky lg:top-24" aria-label="예상 견적 요약">
      <div className="overflow-hidden rounded-3xl bg-white shadow-lift">
        <div className="flex items-start justify-between gap-3 bg-ink-900 px-5 py-4 text-white">
          <div>
            <p className="text-[11px] font-medium text-white/50">예상 견적 · {view.productName}</p>
            <p className="mt-0.5 text-[15px] font-bold">실시간 자동 계산</p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[10px] font-bold text-white/90">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
            LIVE
          </span>
        </div>

        <div className="px-5 py-5">
          <div className="flex items-center gap-2.5 rounded-xl border border-ink-100 bg-ink-50/60 px-3 py-2.5">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white text-brand-600 shadow-card">
              <IconFile className="h-4 w-4" />
            </span>
            {file ? (
              <div className="min-w-0">
                <p className="truncate text-[12px] font-bold text-ink-900" title={file.name}>
                  {file.name}
                </p>
                <p className="text-[10px] text-ink-400">
                  {file.autoDetected ? `${file.pages}페이지 자동 인식` : '파일 접수 완료'}
                </p>
              </div>
            ) : (
              <p className="text-[11px] leading-relaxed text-ink-400">{view.fileHint}</p>
            )}
          </div>

          <dl className="mt-4 space-y-3">
            {view.lines.map((line) => (
              <Line key={line.label} line={line} />
            ))}
            {view.perCopy && (
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 border-t border-ink-100 pt-3 text-[14px] font-bold text-ink-900" data-testid="per-copy">
                <dt className="num">
                  {view.perCopy.label} {won(view.perCopy.amount)} × {view.perCopy.copies}부
                </dt>
                <dd className="num ml-auto">{won(view.perCopy.amount * view.perCopy.copies)}</dd>
              </div>
            )}
            {view.orderDiscounts?.map((line) => (
              <Line key={line.label} line={line} />
            ))}
            {view.firstOrderHint && (
              <p data-testid="first-order-hint" className="text-[11px] font-medium leading-relaxed text-mint">
                {view.firstOrderHint}
              </p>
            )}

            <div className="rounded-xl border border-ink-100 bg-white px-3 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-ink-800">수령 방법</span>
                <div className="flex gap-1" role="group" aria-label="수령 방법">
                  {pickupOptions.map((method) => {
                    const selected = pickup === method;
                    const unavailable = view.shipping.methodFees?.[method] === null;
                    return (
                      <button
                        key={method}
                        type="button"
                        aria-pressed={selected}
                        disabled={unavailable}
                        title={unavailable ? view.shipping.methodNotes?.[method] : undefined}
                        data-testid={`summary-pickup-${method}`}
                        onClick={() => onChangePickup(method)}
                        className={`rounded-lg px-2 py-1 text-[10px] font-bold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                          selected ? 'bg-brand-600 text-white' : 'bg-paper text-ink-600 hover:bg-brand-50'
                        }`}
                      >
                        {pickupOptions.length > 1 ? PICKUP_SHORT[method] : method === 'store' ? '방문 수령' : '택배'}
                      </button>
                    );
                  })}
                </div>
              </div>
              {isDelivery ? (
                <div className="mt-2 space-y-1 text-[11px]">
                  <div className="flex justify-between gap-2 text-ink-600">
                    <span>{view.shipping.deliveryLabel}</span>
                    <span className="num font-semibold text-ink-800">{won(view.shipping.deliveryFee)}</span>
                  </div>
                  {view.shipping.packagingFee > 0 && (
                    <div className="flex justify-between gap-2 text-ink-600">
                      <span>{view.shipping.packagingLabel}</span>
                      <span className="num font-semibold text-ink-800">{won(view.shipping.packagingFee)}</span>
                    </div>
                  )}
                  <p className="pt-0.5 text-[10px] leading-relaxed text-ink-400">{view.shipping.summaryNote}</p>
                </div>
              ) : (
                <div className="mt-2 space-y-1 text-[11px]">
                  <div className="flex justify-between gap-2 text-ink-600">
                    <span>택배비 (방문 수령)</span>
                    <span className="num font-semibold text-ink-800">{won(view.shipping.deliveryFee)}</span>
                  </div>
                  {view.shipping.packagingFee > 0 && (
                    <div className="flex justify-between gap-2 text-ink-600">
                      <span>{view.shipping.packagingLabel}</span>
                      <span className="num font-semibold text-ink-800">{won(view.shipping.packagingFee)}</span>
                    </div>
                  )}
                  {pickupExtra}
                </div>
              )}
            </div>
          </dl>

          <div className="mt-4 border-t border-dashed border-ink-200 pt-4">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-[12px] font-semibold text-ink-600">총 예상 금액</p>
              </div>
              <p
                data-testid="total-amount"
                data-total={view.total}
                className="num shrink-0 text-[32px] font-black leading-none tracking-[-0.03em] text-ink-900"
              >
                {won(view.total)}
              </p>
            </div>
            <p data-testid="total-vat" className="num mt-2 text-right text-[11px] text-ink-600">
              {vatSplitText(view.total)}
            </p>
          </div>

          <div className="mt-3 flex items-start gap-2 rounded-xl bg-mint/5 px-3 py-2.5 text-[10px] leading-relaxed text-ink-600">
            <IconClock className="mt-px h-3.5 w-3.5 shrink-0 text-mint" />
            <p>
              <strong className="font-bold text-mint">{view.lead.headline}</strong>
              <br />
              {view.lead.body}
            </p>
          </div>

          {view.hasColor && (
            <p data-testid="color-note" className="mt-3 rounded-xl bg-ink-50 px-3 py-2.5 text-[12px] leading-relaxed text-ink-600">
              {COLOR_NOTE}
            </p>
          )}

          <button type="button" data-testid="goto-order" onClick={onOrder} className="btn-sun mt-4 w-full !py-4 !text-base max-lg:hidden">
            이 견적으로 주문 접수
            <IconArrowRight className="h-4 w-4" />
          </button>

          <div className="mt-3 flex items-start gap-1.5 text-[10px] leading-relaxed text-ink-400">
            <IconShield className="mt-px h-3.5 w-3.5 shrink-0 text-ink-400" />
            <p>파일은 브라우저 안에서만 확인하며, 주민번호·카드번호는 받지 않습니다.</p>
          </div>
        </div>
      </div>

      <div className="mt-3 flex items-center gap-2 rounded-xl border max-lg:hidden border-ink-100 bg-white/70 px-3.5 py-2.5 text-[11px] text-ink-600">
        <IconPrinter className="h-4 w-4 shrink-0 text-ink-400" />
        <p>
          출력 후 <strong className="font-semibold text-ink-800">1부씩 검수</strong>하고, 문제가 있으면 다시 출력해 드려요.
        </p>
      </div>
    </aside>
  );
}

function Line({ line }: { line: QuoteLine }) {
  const discount = line.tone === 'discount';
  return (
    <div className="flex items-start justify-between gap-3" data-testid={line.testId}>
      <dt className="min-w-0">
        <span className={`text-[13px] font-bold ${discount ? 'text-mint' : 'text-ink-900'}`}>{line.label}</span>
        <span className="num mt-0.5 block text-[12px] leading-relaxed text-ink-600">{line.detail}</span>
      </dt>
      <dd className={`num shrink-0 text-[13px] font-semibold ${discount ? 'text-mint' : 'text-ink-900'}`}>
        {discount ? '-' : ''}
        {won(line.amount)}
      </dd>
    </div>
  );
}
