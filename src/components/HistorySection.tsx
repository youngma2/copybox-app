import { goodsLeadLabel, isGoods, needsProof } from '../config/goods';
import { orderFileLabel, sortOrderFiles } from '../lib/order-files';
import FileLink from './FileLink';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AiProofMode } from '../config/ai-proof';
import { won } from '../lib/format';
import { formatOrderDate, formatPhone, pickupText } from '../lib/order';
import { PROVIDER_LABEL, customerCalled } from '../lib/auth';
import { PAYMENT_STATUS_LABEL } from '../config/status';
import { CARD_PROOF } from '../config/business-card';
import { INFO_DROP_LABEL, INFO_KEEP_LABEL, INFO_KEEP_YEARS, INFO_NOTICE_DAYS, infoKeepUntil } from '../config/retention';
import { paymentRecordUntil } from '../config/delivery';
import type { CardProofLog, Customer, Order, Review, StoreMode } from '../lib/storage/types';
import { describeOrderOptions, formatDateLabel } from '../lib/describe';
import StatusBadge, { PaymentBadge } from './StatusBadge';
import { canPay, type PaymentReturn } from '../lib/payment';
import { PAYMENT_TEST_MODE, PAYMENT_WINDOW_NOTE } from '../config/payment';
import OrderMessages from './OrderMessages';
import PickupPhotos from './PickupPhotos';
import { GiftNote, ReviewForm, Stars } from './Reviews';
import { hasCardPicture, photoCardOffered } from '../lib/photo-card-rule';
import { CardProofCustomer } from './CardProof';
import PhotoCard from './PhotoCard';
import CancelOrder from './CancelOrder';
import { IconArrowRight, IconChat, IconRefresh, IconShield, IconUser } from './Icons';

interface HistorySectionProps {
  customer: Customer | null;
  orders: Order[];
  reviews: Review[];
  loading: boolean;
  storeMode: StoreMode;
  onLoginClick: () => void;
  onLogout: () => void;
  onReorder: (order: Order) => void;
  onNewOrder: () => void;
  onDeleteAccount: () => Promise<void>;
  onSaveReview: (order: Order, input: { rating: number; body: string; photoUrl: string | null }) => Promise<void>;
  proofLogs: CardProofLog[];
  busyProofOrderId: string | null;
  onRequestRevision: (orderId: string, body: string) => Promise<void>;
  onConfirmProof: (orderId: string, variant?: number | null, version?: number | null) => Promise<void>;
  onRequestAiRound: (orderId: string, mode: AiProofMode, note: string) => Promise<void>;
  /** 완성 사진 보고 [받았어요] */
  onConfirmPickup: (orderId: string) => Promise<void>;
  /** 접수 전 [주문 취소] */
  onCancelOrder: (orderId: string) => Promise<void>;
  /** 접수 뒤 [취소 요청] */
  onRequestCancel: (orderId: string, body: string) => Promise<void>;
  /** 토스 결제창에서 돌아온 결과 */
  payResult: PaymentReturn | null;
  payingOrderId: string | null;
  onPay: (order: Order) => void;
  /** 로그인 전에 보여 줄 비회원 주문 조회 칸 */
  lookup: ReactNode;
  /** 비회원 조회로 주문 하나만 연 화면 (orders 에 그 주문만 들어 있음) */
  guest?: { onClose: () => void; focusMessages: boolean; onNotice: (message: string) => void };
  onOpenLookup: () => void;
  /** 문의 게시판에서 그 주문의 글 열기 */
  onAsk: (order: Order) => void;
}

/** 결제창에서 돌아온 뒤 안내. 결제 승인(서버) 전이라 성공해도 '결제 완료'로 바꾸지 않습니다. */
/** 결제 결과 안내의 제목·설명과 색 */
function payResultText(result: PaymentReturn, order: Order | undefined): { state: 'success' | 'wait' | 'fail'; title: string; body: string } {
  const again = '주문은 저장돼 있어요. 아래 [결제하기]로 다시 결제할 수 있습니다.';
  if (result.result === 'fail') {
    return result.canceled
      ? { state: 'fail', title: '결제를 취소했어요', body: again }
      : { state: 'fail', title: '결제를 마치지 못했어요', body: [result.message, again].filter(Boolean).join(' ') };
  }
  switch (result.approval) {
    case 'checking':
      return { state: 'wait', title: '결제를 확인하고 있어요', body: '잠시만 기다려 주세요. 화면을 닫지 마세요.' };
    case 'pending':
      return { state: 'wait', title: '결제 확인이 조금 늦어지고 있어요', body: '다시 결제하지 마세요. 확인되면 아래 주문이 [결제 완료]로 바뀝니다.' };
    case 'refunding':
      return { state: 'fail', title: '결제를 취소하고 돌려드리고 있어요', body: '취소된 주문이거나 금액이 달라 결제를 받지 않았어요. 결제한 금액은 모두 돌려드립니다.' };
    case 'failed':
      return { state: 'fail', title: '결제가 되지 않았어요', body: [result.message, order && canPay(order) ? again : ''].filter(Boolean).join(' ') };
    case 'done':
      return PAYMENT_TEST_MODE
        ? { state: 'success', title: `시험 결제를 마쳤어요 · ${won(result.amount)}`, body: PAYMENT_WINDOW_NOTE }
        : { state: 'success', title: `결제를 마쳤어요 · ${won(result.amount)}`, body: '주문이 접수됐어요. 진행 상황은 아래에서 볼 수 있습니다.' };
    default: // 서버가 없는 데모
      return order && order.totalPrice !== result.amount
        ? { state: 'fail', title: '결제 금액이 주문 금액과 달라 결제를 받지 않았어요', body: again }
        : { state: 'success', title: `시험 결제를 마쳤어요 · ${won(result.amount)}`, body: PAYMENT_WINDOW_NOTE };
  }
}

function PayResult({ result, order }: { result: PaymentReturn; order: Order | undefined }) {
  const { state, title, body } = payResultText(result, order);
  return (
    <div
      role="status"
      data-testid="pay-result"
      data-result={state}
      className={`mt-6 break-words rounded-xl border px-4 py-3 text-[13px] leading-relaxed ${
        state === 'fail' ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-brand-200 bg-brand-50 text-brand-700'
      }`}
    >
      <p className="font-bold">{title}</p>
      <p className="mt-0.5 text-[12px]">{body}</p>
    </div>
  );
}

export default function HistorySection({
  customer,
  orders,
  reviews,
  loading,
  storeMode,
  onLoginClick,
  onLogout,
  onReorder,
  onNewOrder,
  onDeleteAccount,
  onSaveReview,
  proofLogs,
  busyProofOrderId,
  onRequestRevision,
  onConfirmProof,
  onRequestAiRound,
  onConfirmPickup,
  onCancelOrder,
  onRequestCancel,
  payResult,
  payingOrderId,
  onPay,
  lookup,
  guest,
  onOpenLookup,
  onAsk,
}: HistorySectionProps) {
  // 알림 메일·알림톡 링크(#/history?order=주문번호) — 그 주문의 시안 화면으로 바로 이동합니다.
  const focusOrder = useMemo(() => {
    const match = /[?&]order=([^&]+)/.exec(typeof window === 'undefined' ? '' : window.location.hash);
    return match ? decodeURIComponent(match[1]) : null;
  }, []);
  useEffect(() => {
    if (!focusOrder || orders.length === 0 || payResult) return; // 결제하고 돌아왔으면 맨 위 결제 결과부터 보이게
    const target = document.querySelector(`[data-order-number="${CSS.escape(focusOrder)}"]`);
    if (!target) return;
    const proof = document.getElementById(`proof-${focusOrder}`) ?? target;
    window.setTimeout(() => proof.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120);
  }, [focusOrder, orders.length, payResult]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const keepUntil = infoKeepUntil(orders);
  const endingSoon = keepUntil !== null && keepUntil.getTime() - Date.now() <= INFO_NOTICE_DAYS * 24 * 60 * 60 * 1000;
  /** 앞선 결제를 확인하는 동안에는 [결제하기]를 숨깁니다 (두 번 결제 방지). */
  const checking = payResult?.result === 'success' && (payResult.approval === 'checking' || payResult.approval === 'pending');
  const paidAmount = orders
    .filter((order) => order.paymentStatus !== 'unpaid' && order.status !== 'canceled')
    .reduce((sum, order) => sum + order.totalPrice, 0);

  async function deleteAccount() {
    setDeleting(true);
    setDeleteError(null);
    try {
      await onDeleteAccount();
      setConfirmDelete(false);
    } catch (caught) {
      setDeleteError(caught instanceof Error ? caught.message : '탈퇴 처리에 실패했어요.');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <section className="container-page py-10 max-lg:pt-3 sm:py-14">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold tracking-[0.18em] text-brand-600">MY ORDERS</p>
          <h1 className="mt-2 text-[26px] font-extrabold tracking-tight text-ink-900 sm:text-[32px]">{guest ? '주문 조회' : '내 주문 이력'}</h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-ink-600">
            {guest
              ? '조회한 주문 하나만 보여 드려요. 여럿이 쓰는 PC라면 다 보신 뒤 [조회 닫기]를 눌러 주세요.'
              : '손님 ID에 묶인 과거 주문을 최신순으로 모았습니다. 궁금한 점은 그 주문의 [이 주문 문의하기]에 남겨 주세요.'}
          </p>
        </div>
        {guest ? (
          <button type="button" data-testid="guest-close" onClick={guest.onClose} className="btn-ghost !px-4 !py-2.5 !text-[13px]">
            조회 닫기
          </button>
        ) : (
          <span className="rounded-full border border-ink-200 bg-white px-3 py-1 text-[11px] font-semibold text-ink-400">
            {storeMode === 'demo' ? '시험 운영 중 · 이 브라우저에만 저장' : '본인만 볼 수 있어요'}
          </span>
        )}
      </div>

      {payResult && <PayResult result={payResult} order={orders.find((row) => row.orderNumber === payResult.orderNumber)} />}

      {!customer && !guest ? (
        <div className="card mt-6 flex flex-col items-center px-5 py-10 text-center">
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-brand-50 text-brand-600">
            <IconUser className="h-6 w-6" />
          </span>
          <h2 className="mt-4 text-[17px] font-extrabold text-ink-900">비회원 주문 조회</h2>
          <p className="mb-5 mt-2 max-w-md text-[13px] leading-relaxed text-ink-600">로그인하지 않고 주문하셨으면 주문번호와 연락처로 볼 수 있어요.</p>
          {lookup}
          <div className="mt-6 flex w-full max-w-xs flex-col gap-2 sm:flex-row sm:justify-center">
            <button type="button" data-testid="history-login" onClick={onLoginClick} className="btn-ghost !py-3">
              간편 로그인
              <IconArrowRight className="h-4 w-4" />
            </button>
            <button type="button" onClick={onNewOrder} className="btn-ghost !py-3">
              새 주문하기
            </button>
          </div>
        </div>
      ) : (
        <>
          {customer && !guest && (
          <div className="card mt-6 p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-brand-50 text-lg font-extrabold text-brand-700">
                  {(customer.name || PROVIDER_LABEL[customer.provider]).slice(0, 1)}
                </span>
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2">
                    <span data-testid="history-customer-name" className="text-[16px] font-extrabold text-ink-900">
                      {customerCalled(customer)}
                    </span>
                    <span className="rounded-full bg-ink-50 px-2 py-0.5 text-[10px] font-bold text-ink-600">
                      {PROVIDER_LABEL[customer.provider]}
                    </span>
                  </p>
                  <p className="num mt-0.5 text-[12px] text-ink-600">{formatPhone(customer.phone)}</p>
                  <p className="mt-1 break-all text-[10px] leading-relaxed text-ink-400">
                    고객 ID <span data-testid="history-customer-id" className="num">{customer.id}</span>
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={onNewOrder} className="btn-ghost !px-3 !py-2 !text-[12px]">
                  새 주문하기
                </button>
                <button type="button" data-testid="history-open-lookup" onClick={onOpenLookup} className="btn-ghost !px-3 !py-2 !text-[12px]">
                  다른 주문 조회
                </button>
                <button
                  type="button"
                  data-testid="history-logout"
                  onClick={onLogout}
                  className="rounded-lg px-2.5 py-2 text-[11px] font-medium text-ink-400 transition hover:bg-ink-50 hover:text-ink-800"
                >
                  로그아웃
                </button>
              </div>
            </div>

            <dl className="mt-4 grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-ink-50/70 px-3 py-2.5">
                <dt className="text-[10px] font-semibold text-ink-400">총 주문</dt>
                <dd data-testid="history-count" className="num mt-0.5 text-[18px] font-extrabold text-ink-900">
                  {orders.length}건
                </dd>
              </div>
              <div className="rounded-xl bg-ink-50/70 px-3 py-2.5">
                <dt className="text-[10px] font-semibold text-ink-400">누적 결제 금액</dt>
                <dd data-testid="history-total" className="num mt-0.5 text-[18px] font-extrabold text-ink-900">
                  {won(paidAmount)}
                </dd>
              </div>
            </dl>

            {keepUntil && (
              <p
                data-testid="history-keep-until"
                className={`mt-3 rounded-xl px-3 py-2.5 text-[12px] leading-relaxed ${endingSoon ? 'bg-amber-50 font-semibold text-amber-800' : 'bg-ink-50/70 text-ink-600'}`}
              >
                보관에 동의하신 주문 정보는 {formatDateLabel(keepUntil.toISOString())}까지 보관하고 그 뒤 지워요. 그 전에 보관에 동의하고 다시 주문하시면
                그날부터 {INFO_KEEP_YEARS}년 더 보관해요.
              </p>
            )}

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ink-100 px-3 py-2.5">
              <p className="flex min-w-0 items-start gap-1.5 text-[10px] leading-relaxed text-ink-500">
                <IconShield className="mt-px h-3.5 w-3.5 shrink-0 text-ink-400" />
                주문 정보와 파일은 {INFO_DROP_LABEL} 지워요. 보관에 동의하셨으면 {INFO_KEEP_LABEL} 뒤에 지우고, 요청하시면 바로 지워 드려요.
              </p>
              <button
                type="button"
                data-testid="history-delete-account"
                onClick={() => setConfirmDelete((current) => !current)}
                className="shrink-0 rounded-lg border border-ink-200 px-2.5 py-1.5 text-[10px] font-semibold text-ink-500 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700"
              >
                회원 탈퇴 · 내 정보 삭제
              </button>
            </div>

            {confirmDelete && (
              <div className="mt-2 rounded-xl border border-rose-200 bg-rose-50/70 px-3 py-3" data-testid="delete-confirm">
                <p className="text-[11.5px] font-bold text-rose-800">정말 탈퇴하시겠어요?</p>
                <ul className="mt-1.5 space-y-0.5 text-[10.5px] leading-relaxed text-rose-700">
                  <li>· 이름·연락처·주소·인쇄 PDF·보관 사진·메시지는 바로 지웁니다.</li>
                  <li>· 재주문용으로 보관하던 파일·시안도 함께 지웁니다.</li>
                  <li>· 결제한 주문의 거래 기록(이름·연락처·주소, 주문번호·상품·금액·일시)만 전자상거래법에 따라 따로 5년 보관하고, 재주문이나 광고에는 쓰지 않습니다.</li>
                  <li>· 보관 만료 예정: {formatDateLabel(paymentRecordUntil(new Date().toISOString()).toISOString())}</li>
                  <li>· 탈퇴 후에는 주문 이력을 다시 볼 수 없습니다.</li>
                </ul>
                {deleteError && <p className="mt-1.5 text-[10px] font-semibold text-rose-700">{deleteError}</p>}
                <div className="mt-2 flex gap-1.5">
                  <button
                    type="button"
                    data-testid="delete-confirm-yes"
                    disabled={deleting}
                    onClick={() => void deleteAccount()}
                    className="rounded-lg bg-rose-600 px-3 py-1.5 text-[11px] font-bold text-white disabled:opacity-60"
                  >
                    {deleting ? '처리 중…' : '탈퇴하고 개인정보 삭제'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-rose-700"
                  >
                    취소
                  </button>
                </div>
              </div>
            )}
          </div>
          )}

          {loading && !guest ? (
            <p className="mt-6 rounded-xl border border-ink-100 bg-white px-4 py-6 text-center text-[12px] text-ink-400">
              주문 이력을 불러오는 중…
            </p>
          ) : orders.length === 0 ? (
            <div className="card mt-4 px-5 py-10 text-center">
              <p className="text-[14px] font-bold text-ink-800">아직 주문 이력이 없어요</p>
              <p className="mt-1.5 text-[12px] text-ink-600">첫 주문을 하시면 이 화면에 주문번호와 옵션이 그대로 쌓입니다.</p>
              <button type="button" onClick={onNewOrder} className="btn-primary mt-4 !py-3">
                견적 내고 주문하기
                <IconArrowRight className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <ul className="mt-4 space-y-3" data-testid="history-list">
              {orders.map((order) => {
                const review = reviews.find((row) => row.orderId === order.id);
                return (
                  <li
                    key={order.id}
                    data-testid="history-order"
                    data-order-number={order.orderNumber}
                    data-focused={focusOrder === order.orderNumber ? 'true' : undefined}
                    className={`card min-w-0 overflow-hidden${focusOrder === order.orderNumber ? ' ring-2 ring-brand-500' : ''}`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2 border-b border-ink-100 px-4 py-3.5 sm:px-5">
                      <div className="min-w-0">
                        <p className="break-all text-[14px] font-extrabold text-ink-900">{order.orderNumber}</p>
                        <p className="num mt-0.5 text-[11px] text-ink-400">{formatOrderDate(order.createdAt)}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {order.deliverySpeed === 'eco' && (
                          <span
                            data-testid="history-eco-badge"
                            className="rounded-full bg-mint/10 px-2 py-1 text-[10px] font-bold text-mint"
                          >
                            🌿 알뜰 출고 · 출고마감 {formatDateLabel(order.dueShipDate)}
                          </span>
                        )}
                        {order.status !== 'canceled' && <PaymentBadge status={order.paymentStatus} />}
                        {canPay(order) && !(checking && payResult?.orderNumber === order.orderNumber) && (
                          <button
                            type="button"
                            data-testid={`history-pay-${order.orderNumber}`}
                            disabled={payingOrderId !== null}
                            onClick={() => onPay(order)}
                            className="rounded-full bg-brand-600 px-2.5 py-1 text-[11px] font-bold text-white disabled:opacity-60"
                          >
                            결제하기
                          </button>
                        )}
                        {(order.paymentStatus !== 'unpaid' || order.status === 'canceled') && <StatusBadge status={order.status} />}
                        {needsProof(order.product) && order.status !== 'canceled' && order.paymentStatus !== 'unpaid' && (
                          <a
                            href={`#/history?order=${encodeURIComponent(order.orderNumber)}`}
                            data-testid={`history-proof-link-${order.orderNumber}`}
                            onClick={(event) => {
                              event.preventDefault();
                              window.history.replaceState(null, '', `#/history?order=${encodeURIComponent(order.orderNumber)}`);
                              document.getElementById(`proof-${order.orderNumber}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                            }}
                            className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                              order.proofStatus === 'requested' ? 'bg-brand-600 text-white' : 'border border-brand-300 bg-white text-brand-700'
                            }`}
                          >
                            {order.proofStatus === 'requested' ? '시안 보기 · 도착' : '시안 보기'}
                          </a>
                        )}
                      </div>
                    </div>

                    <div className="space-y-3 px-4 py-3.5 sm:px-5">
                      <p data-testid="history-order-options" className="break-words text-[12px] font-bold text-ink-800">
                        {describeOrderOptions(order)}
                      </p>
                      {order.cardText && (
                        <p className="break-words whitespace-pre-line rounded-lg bg-sun/10 px-2.5 py-1.5 text-[11px] text-ink-700">
                          명함 문구 · {order.cardText}
                        </p>
                      )}

                      <dl className="grid gap-2 text-[11px] sm:grid-cols-2">
                        <div className="min-w-0 rounded-lg bg-ink-50/70 px-3 py-2">
                          <dt className="font-semibold text-ink-400">요청사항</dt>
                          <dd data-testid="history-order-request" className="mt-0.5 break-words leading-relaxed text-ink-800">
                            {order.customerRequest ?? '없음'}
                          </dd>
                        </div>
                        <div className="min-w-0 rounded-lg bg-ink-50/70 px-3 py-2">
                          <dt className="font-semibold text-ink-400">첨부파일 · 파기 예정</dt>
                          <dd data-testid="history-order-file" className="mt-0.5 break-words leading-relaxed text-ink-800">
                            {guest ? (
                              '올린 파일은 주문하신 휴대폰·PC에서만 볼 수 있어요.'
                            ) : order.files.length > 0 ? (
                              sortOrderFiles(order.files).map((file) => (
                                <FileLink
                                  key={file.id}
                                  file={file}
                                  label={order.files.length > 1 || file.role === 'cover' ? orderFileLabel(file, order.files.filter((row) => row.role === 'cover').length, order.product) : undefined}
                                />
                              ))
                            ) : (
                              '첨부 없음'
                            )}
                            <span className="mt-1 block text-[10px] text-ink-400">
                              {order.pdfPurgeAt
                                ? `${formatDateLabel(order.pdfPurgeAt)} 원본 자동 파기 예정`
                                : `${INFO_DROP_LABEL} 원본을 지워요.`}
                            </span>
                          </dd>
                        </div>
                        <div className="min-w-0 rounded-lg bg-ink-50/70 px-3 py-2">
                          <dt className="font-semibold text-ink-400">수령 방법</dt>
                          <dd className="mt-0.5 text-ink-800">
                            {pickupText(order)}
                            {order.address ? ` · ${order.address}` : ''}
                          </dd>
                        </div>
                        <div className="min-w-0 rounded-lg bg-ink-50/70 px-3 py-2">
                          <dt className="font-semibold text-ink-400">
                            {order.paymentStatus === 'confirmed' ? '결제 금액' : `결제 금액 · ${PAYMENT_STATUS_LABEL[order.paymentStatus]}`}
                          </dt>
                          <dd data-testid="history-order-total" className="num mt-0.5 text-[13px] font-extrabold text-ink-900">
                            {won(order.totalPrice)}
                          </dd>
                          {order.paymentConfirmedAt && (
                            <dd className="num mt-0.5 text-[10px] text-mint">
                              결제 확인 {formatOrderDate(order.paymentConfirmedAt)}
                            </dd>
                          )}
                        </div>
                      </dl>

                      {order.status === 'canceled' && <CancelOrder order={order} onCancel={onCancelOrder} onRequest={onRequestCancel} />}

                      {needsProof(order.product) && order.status !== 'canceled' && order.paymentStatus !== 'unpaid' && (
                        <div id={`proof-${order.orderNumber}`} className="scroll-mt-20">
                        <CardProofCustomer
                          order={order}
                          logs={proofLogs.filter((log) => log.orderId === order.id)}
                          busy={busyProofOrderId === order.id}
                          onRequestRevision={onRequestRevision}
                          onConfirm={onConfirmProof}
                          onRequestAiRound={onRequestAiRound}
                        />
                        </div>
                      )}

                      {order.status !== 'canceled' && <div className="grid gap-2 sm:grid-cols-2">
                        {!needsProof(order.product) ? (
                          <PickupPhotos order={order} editable={false} onConfirm={() => onConfirmPickup(order.id)} />
                        ) : (
                          <span className="hidden sm:block" />
                        )}
                        <div className="rounded-lg bg-ink-50/70 px-3 py-2 text-[10px] leading-relaxed text-ink-500">
                          <p className="text-[11px] font-semibold text-ink-400">진행 단계</p>
                          {needsProof(order.product) ? (
                            <>
                              <p className="mt-1 text-ink-700">
                                {isGoods(order.product) ? '시안 만들기' : 'AI 시안 만들기'} → 매장 확인 → 시안 고르기 → <strong className="font-bold">시안 확정</strong> → 매장 접수 → 제작 → 완료 → <strong className="font-bold">출고</strong>
                              </p>
                              <p className="mt-1">시안을 확정하시면 매장에서 접수해 만들어요. {isGoods(order.product) ? goodsLeadLabel(order.product) : CARD_PROOF.leadLabel}.</p>
                            </>
                          ) : (
                            <>
                              <p className="mt-1 text-ink-700">
                                접수 대기 → 매장 접수 → 제작 → 완료 → <strong className="font-bold">출고</strong> → 배송 완료
                              </p>
                              <p className="mt-1">
                                출고는 택배 접수 완료 또는 방문 수령 준비 완료를 뜻합니다.
                                {order.deliverySpeed === 'eco' ? ' (알뜰 출고 · 영업일 4일 이내)' : ' (일반 출고 · 영업일 1~2일)'}
                              </p>
                            </>
                          )}
                        </div>
                      </div>}

                      {order.status !== 'canceled' && <CancelOrder order={order} onCancel={onCancelOrder} onRequest={onRequestCancel} />}

                      {guest ? (
                        <OrderMessages orderId={order.id} role="customer" focused={guest.focusMessages} onNotice={guest.onNotice} />
                      ) : (
                      <button
                        type="button"
                        data-testid={`ask-${order.orderNumber}`}
                        onClick={() => onAsk(order)}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-ink-200 bg-white px-3 py-2.5 text-[12px] font-bold text-brand-700 transition hover:border-brand-300 hover:bg-brand-50"
                      >
                        <IconChat className="h-4 w-4" />이 주문 문의하기
                      </button>
                      )}

                      {guest ? null : review ? (
                        <div className="rounded-xl border border-ink-100 bg-white px-3 py-2.5" data-testid={`history-review-${order.orderNumber}`}>
                          <div className="flex flex-wrap items-center gap-2">
                            <Stars value={review.rating} size="sm" />
                            <span className="text-[10px] text-ink-400">{formatOrderDate(review.createdAt)}</span>
                            {!review.visible && (
                              <span className="rounded-full bg-ink-100 px-2 py-0.5 text-[9px] font-bold text-ink-500">비공개</span>
                            )}
                          </div>
                          <GiftNote review={review} />
                          <p className="mt-1 break-words text-[11.5px] text-ink-700">{review.body || '별점만 남겼어요.'}</p>
                          {review.photoUrl && (
                            <img src={review.photoUrl} alt="후기 사진" className="mt-1.5 h-16 w-16 rounded-lg border border-ink-100 object-cover" />
                          )}
                          {review.adminReply && (
                            <p className="mt-1.5 rounded-lg bg-brand-50/70 px-2.5 py-1.5 text-[10.5px] text-brand-800">
                              <strong className="font-bold">사장님 답글</strong> · {review.adminReply}
                            </p>
                          )}
                        </div>
                      ) : order.status === 'delivered' ? (
                        <ReviewForm
                          orderNumber={order.orderNumber}
                          gift={photoCardOffered(order, proofLogs)}
                          onSubmit={(input) => onSaveReview(order, input)}
                        />
                      ) : order.status === 'canceled' ? null : (
                        <p className="rounded-lg bg-ink-50/60 px-3 py-2 text-[10px] text-ink-400">
                          배송 완료되면 이 주문에 별점·한줄 후기를 남길 수 있어요.
                          {photoCardOffered(order, proofLogs) && ' 후기를 남기시면 별점과 상관없이 사진 명함을 드려요.'}
                        </p>
                      )}
                      {!guest && review?.photoCard && order.status !== 'canceled' && hasCardPicture(order) && <PhotoCard order={order} />}
                    </div>

                    {!guest && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ink-100 px-4 py-3 sm:px-5">
                      <p className="text-[10px] text-ink-400">같은 옵션을 그대로 불러와요</p>
                      <button
                        type="button"
                        data-testid={`reorder-${order.orderNumber}`}
                        onClick={() => onReorder(order)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-ink-200 bg-white px-3 py-2 text-[12px] font-bold text-brand-700 transition hover:border-brand-300 hover:bg-brand-50"
                      >
                        <IconRefresh className="h-4 w-4" />
                        이 옵션으로 다시 주문
                      </button>
                    </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
