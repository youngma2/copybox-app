import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { PROVIDER_LABEL } from '../../lib/auth';
import { won } from '../../lib/format';
import { hashParam, withParam } from '../../lib/hash';
import { navigate, useHash } from '../../lib/nav';
import { PICKUP_LABEL, PICKUP_SHORT, type PickupMethod } from '../../config/delivery';
import {
  MINOR_PAYMENT_NOTICE,
  PAYMENT_METHOD_LABEL,
  PAYMENT_METHODS,
  PAYMENT_NOTICE,
  REFUND_CONSENT_DETAIL,
  REFUND_CONSENT_LABEL,
  type PaymentMethod,
} from '../../config/status';
import { emptyAddress, formatAddress, savedAddresses } from '../../lib/address-book';
import { formatPhone, isValidPhone, type OrderFormValues } from '../../lib/order';
import { FILE_RETENTION_DETAIL, FILE_RETENTION_LABEL, offersFileRetention } from '../../config/files';
import { INFO_DROP_LABEL, INFO_RETENTION_DETAIL, INFO_RETENTION_LABEL } from '../../config/retention';
import type { Customer, Order, StoreMode } from '../../lib/storage/types';
import type { UploadedFileMeta } from '../../components/Uploader';
import type { QuoteView } from '../types';
import { IconArrowRight, IconStore, IconTruck, IconUser } from '../../components/Icons';
import { PAYMENT_WINDOW_NOTE } from '../../config/payment';
import AddressField from './AddressField';
import ReceiptView from './ReceiptView';

interface OrderPanelProps {
  view: QuoteView;
  pickup: PickupMethod;
  file: UploadedFileMeta | null;
  customer: Customer | null;
  receipt: Order | null;
  storeMode: StoreMode;
  onPickupChange: (pickup: PickupMethod) => void;
  /** 방문 수령일 때 수령 방법 아래에 그릴 상품 전용 입력(포장재 드롭박스) */
  pickupExtra?: ReactNode;
  onLoginClick: () => void;
  onSubmit: (values: OrderFormValues) => Promise<void>;
  onReset: () => void;
  onViewHistory: () => void;
  onPay: (order: Order) => void;
  payingOrderId: string | null;
  /** 파일 올리기 단계에서 빠뜨린 확인 — 있으면 주문을 막고 그 자리로 보냅니다. */
  fileIssue?: { message: string; onFix: () => void } | null;
}

type Step = 'form' | 'pay';

/** 주문 접수 + 결제 확인 — 상품과 무관한 공통 절차입니다. */
export default function OrderPanel({
  view,
  pickup,
  file,
  customer,
  receipt,
  storeMode,
  onPickupChange,
  pickupExtra,
  onLoginClick,
  onSubmit,
  onReset,
  onViewHistory,
  onPay,
  payingOrderId,
  fileIssue = null,
}: OrderPanelProps) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  // 집 주소와 GS25 점포는 따로 적습니다. 저장해 둔 내 주소가 있으면 가장 최근 것으로 채웁니다.
  const [addresses, setAddresses] = useState(() => ({
    delivery: savedAddresses('delivery')[0] ?? emptyAddress('delivery'),
    gs_half: savedAddresses('gs_half')[0] ?? emptyAddress('gs_half'),
  }));
  const place = pickup === 'gs_half' ? 'gs_half' : 'delivery';
  const address = pickup === 'store' ? '' : formatAddress(addresses[place]);
  const [notes, setNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('card');
  const [agree, setAgree] = useState(false);
  const [refundAgree, setRefundAgree] = useState(false);
  const [retainConsent, setRetainConsent] = useState(false);
  const [infoConsent, setInfoConsent] = useState(false);
  const [extraAgreed, setExtraAgreed] = useState<Record<string, boolean>>({});
  const [touched, setTouched] = useState(false);
  // 결제 단계도 주소에 남겨 뒤로가기로 주문 정보에 돌아옵니다. 주문 정보를 확인한 뒤에만 열립니다.
  const hash = useHash();
  const [checked, setChecked] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (!customer) return;
    setName((current) => (current === '' ? customer.name : current));
    setPhone((current) => (current === '' ? formatPhone(customer.phone) : current));
    setEmail((current) => (current === '' ? customer.email ?? '' : current));
  }, [customer]);

  // 접수증이 그려진 뒤에 접수 위치로 이동 (폼이 사라져 높이가 바뀌므로)
  useEffect(() => {
    if (!receipt) return;
    const timer = window.setTimeout(() => {
      document.getElementById('order')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [receipt]);

  useEffect(() => {
    setChecked(false);
  }, [receipt]);

  function backToForm() {
    navigate(withParam(hash, 'pay', null));
  }

  const agreements = view.agreements ?? [];
  const missingAgreement = agreements.find((item) => !extraAgreed[item.id]);

  // 색상 메뉴가 바뀌어 동의 항목이 달라지면 다시 체크하게 합니다.
  const agreementKey = agreements.map((item) => item.id).join('|');
  useEffect(() => {
    setExtraAgreed({});
  }, [agreementKey]);

  const nameError = name.trim() === '' ? '받으실 분 성함을 입력해 주세요.' : null;
  const phoneError = !isValidPhone(phone) ? '휴대폰 번호를 정확히 입력해 주세요.' : null;
  const addressError =
    pickup === 'store'
      ? null
      : addresses[place].base.trim() === ''
        ? pickup === 'gs_half'
          ? '받으실 GS25 편의점을 입력해 주세요.'
          : '배송지 주소를 입력해 주세요.'
        : addresses[place].apartment && addresses[place].detail.trim() === ''
          ? '상세 주소에 동·호수를 적어 주세요.'
          : null;
  const agreeError = !agree ? '개인정보 수집·이용에 동의해 주세요.' : null;
  const refundError = !refundAgree ? '주문 제작 취소·환불 기준에 동의해 주세요.' : null;
  const extraAgreeError = missingAgreement ? '아래 확인 사항에 동의해 주세요.' : null;
  const hasError = Boolean(nameError || phoneError || addressError || agreeError || refundError || extraAgreeError || fileIssue);
  const step: Step = checked && !hasError && hashParam('pay', hash) ? 'pay' : 'form';

  // 결제 단계를 벗어나면 확인을 무효로 해서, 앞으로가기로는 다시 열리지 않고 주문 정보를 다시 확인해야 합니다.
  useEffect(() => {
    if (checked && step === 'form') setChecked(false);
  }, [checked, step]);
  const discountLines = view.lines.filter((line) => line.tone === 'discount');

  function goPay(event: FormEvent) {
    event.preventDefault();
    setTouched(true);
    setSubmitError(null);
    if (hasError) return;
    navigate(withParam(hash, 'pay', '1'));
    setChecked(true);
    window.setTimeout(() => {
      document.getElementById('payment-step')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  }

  async function confirmPayment() {
    if (submitting) return;
    if (hasError) {
      setTouched(true);
      setSubmitError('빈칸과 필수 동의를 확인해야 주문할 수 있습니다.');
      backToForm();
      return;
    }
    setSubmitError(null);
    setSubmitting(true);
    try {
      await onSubmit({
        name, phone, email, address, notes, agree, paymentMethod, refundAgree,
        retainConsent: offersFileRetention(view.product) && retainConsent,
        infoConsent,
      });
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : '주문을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section id="order" className="container-page py-4 lg:py-20">
      {receipt ? (
        <ReceiptView
          record={receipt}
          customer={customer}
          storeMode={storeMode}
          onReset={onReset}
          onViewHistory={onViewHistory}
          onPay={onPay}
          paying={payingOrderId === receipt.id}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-end justify-between gap-4 max-lg:hidden">
            <div>
              <p className="text-xs font-bold tracking-[0.18em] text-brand-600">ORDER</p>
              <h2 className="mt-2 text-[26px] font-extrabold tracking-tight text-ink-900 sm:text-[32px]">{view.orderTitle}</h2>
              <p className="mt-2 text-sm leading-relaxed text-ink-600">
                연락처와 수령 방법만 남겨 주세요. 결제까지 마치면 사장님 주문 목록에 바로 올라갑니다.
              </p>
            </div>
            <span className="rounded-full border border-ink-200 bg-white px-3 py-1 text-[11px] font-semibold text-ink-400">
              회원 · 비회원 모두 주문 가능
            </span>
          </div>

          <div className="mt-4 flex items-center gap-2 text-[11px] font-semibold max-lg:hidden">
            <span className={`rounded-full px-3 py-1 ${step === 'form' ? 'bg-brand-600 text-white' : 'bg-brand-50 text-brand-700'}`}>
              1. 주문 정보
            </span>
            <span className="text-ink-300">→</span>
            <span className={`rounded-full px-3 py-1 ${step === 'pay' ? 'bg-brand-600 text-white' : 'bg-ink-50 text-ink-500'}`}>
              2. 결제 확인
            </span>
          </div>

          {/* 폰·태블릿은 주문 정보 → 결제를 한 화면씩, PC는 나란히 보여 줍니다. */}
          <div className="grid gap-4 lg:mt-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <form onSubmit={goPay} noValidate className={`card min-w-0 p-4 sm:p-6 ${step === 'form' ? '' : 'max-lg:hidden'}`}>
              {customer ? (
                <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-brand-50/70 px-3.5 py-2.5">
                  <p className="flex min-w-0 items-center gap-2 text-[12px] font-semibold text-brand-700">
                    <IconUser className="h-4 w-4 shrink-0" />
                    <span className="min-w-0 truncate">
                      {customer.name}님 · {PROVIDER_LABEL[customer.provider]} 주문으로 접수합니다
                    </span>
                  </p>
                  <span className="text-[10px] text-brand-600">내 주문 이력에 쌓여요</span>
                </div>
              ) : (
                <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-ink-200 bg-ink-50/60 px-3.5 py-2.5">
                  <p className="min-w-0 text-[12px] leading-relaxed text-ink-600">
                    <strong className="font-semibold text-ink-800">비회원</strong> 주문도 이 브라우저에 저장되어
                    성함·연락처로 이력을 다시 볼 수 있어요.
                  </p>
                  <button
                    type="button"
                    onClick={onLoginClick}
                    className="rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-bold text-brand-700 shadow-card transition hover:bg-brand-50"
                  >
                    간편 로그인
                  </button>
                </div>
              )}

              <fieldset disabled={step === 'pay'} className="disabled:opacity-60">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="order-name" className="mb-1.5 block text-[13px] font-bold text-ink-800">
                      주문자 성함 <span className="text-brand-600">*</span>
                    </label>
                    <input
                      id="order-name"
                      data-testid="order-name"
                      type="text"
                      autoComplete="name"
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      placeholder="홍길동"
                      aria-invalid={Boolean(touched && nameError)}
                      className="field"
                    />
                    {touched && nameError && <p className="mt-1 text-[11px] font-medium text-rose-600">{nameError}</p>}
                  </div>

                  <div>
                    <label htmlFor="order-phone" className="mb-1.5 block text-[13px] font-bold text-ink-800">
                      연락처 <span className="text-brand-600">*</span>
                    </label>
                    <input
                      id="order-phone"
                      data-testid="order-phone"
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel"
                      value={phone}
                      onChange={(event) => setPhone(formatPhone(event.target.value))}
                      placeholder="010-0000-0000"
                      aria-invalid={Boolean(touched && phoneError)}
                      className="field num"
                    />
                    {touched && phoneError && <p className="mt-1 text-[11px] font-medium text-rose-600">{phoneError}</p>}
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor="order-email" className="mb-1.5 block text-[13px] font-bold text-ink-800">
                      이메일 <span className="text-[11px] font-medium text-ink-400">(선택 · 시안·안내 받으실 곳)</span>
                    </label>
                    <input
                      id="order-email"
                      data-testid="order-email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      placeholder="hong@example.com"
                      className="field"
                    />
                    <p className="mt-1 text-[11px] text-ink-400">{view.emailHint}</p>
                  </div>
                </div>

                <fieldset className="mt-5">
                  <legend className="mb-1.5 text-[13px] font-bold text-ink-800">
                    수령 방법 <span className="text-brand-600">*</span>
                  </legend>
                  <div className={`grid gap-2 ${view.pickupOptions.length > 2 ? 'grid-cols-1 sm:grid-cols-3' : view.pickupOptions.length > 1 ? 'grid-cols-1 min-[400px]:grid-cols-2' : 'grid-cols-1'}`}>
                    {view.pickupOptions.map((method) => {
                      const selected = pickup === method;
                      const methodFee = view.shipping.methodFees?.[method];
                      const unavailable = methodFee === null;
                      const single = view.pickupOptions.length === 1;
                      return (
                        <button
                          key={method}
                          type="button"
                          aria-pressed={selected}
                          disabled={unavailable}
                          data-testid={`pickup-${method}`}
                          onClick={() => onPickupChange(method)}
                          className={`flex min-w-0 items-center gap-2.5 rounded-xl border px-3 py-3 text-left transition disabled:cursor-not-allowed disabled:opacity-50 ${
                            selected
                              ? 'border-brand-600 bg-brand-50 ring-1 ring-brand-600'
                              : 'border-ink-100 bg-white hover:border-ink-200 hover:bg-ink-50/60'
                          }`}
                        >
                          <span
                            className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${
                              selected ? 'bg-brand-600 text-white' : 'bg-ink-50 text-ink-600'
                            }`}
                          >
                            {method === 'store' ? <IconStore className="h-4 w-4" /> : <IconTruck className="h-4 w-4" />}
                          </span>
                          <span className="min-w-0">
                            <span className={`block truncate text-[13px] font-bold ${selected ? 'text-brand-700' : 'text-ink-900'}`}>
                              {method === 'store'
                                ? `${PICKUP_SHORT.store} ${won(0)}`
                                : single
                                  ? '택배 · 퀵'
                                  : `${PICKUP_SHORT[method]}${typeof methodFee === 'number' ? ` ${won(methodFee)}` : ''}`}
                            </span>
                            <span className="block truncate text-[10px] text-ink-400">
                              {method === 'store'
                                ? view.shipping.methodNotes?.store ?? '택배비·포장비 없음'
                                : single
                                  ? view.shipping.chip
                                  : view.shipping.methodNotes?.[method] ?? view.shipping.chip}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {/* 명함처럼 직배송만 있는 상품은 방문 수령 없이 배송지만 받습니다. */}
                  {pickup === 'store' && pickupExtra}
                  {pickup !== 'store' && (
                    <AddressField
                      key={place}
                      value={addresses[place]}
                      error={touched ? addressError : null}
                      note={view.shipping.deliveryNote}
                      onChange={(value) => setAddresses((current) => ({ ...current, [value.kind]: value }))}
                    />
                  )}
                </fieldset>

                <div className="mt-5">
                  <label htmlFor="order-notes" className="mb-1.5 block text-[13px] font-bold text-ink-800">
                    요청 사항 <span className="text-[11px] font-medium text-ink-400">(선택)</span>
                  </label>
                  <textarea
                    id="order-notes"
                    data-testid="order-notes"
                    rows={3}
                    value={notes}
                    onChange={(event) => setNotes(event.target.value)}
                    placeholder={view.notesPlaceholder}
                    className="field resize-none"
                  />
                </div>

                <div className="mt-4">
                  <label className="flex cursor-pointer items-start gap-2.5 text-[12px] leading-relaxed text-ink-600">
                    <input
                      type="checkbox"
                      checked={agree}
                      onChange={(event) => setAgree(event.target.checked)}
                      data-testid="order-agree"
                      className="mt-0.5 h-4 w-4 shrink-0 rounded border-ink-200 text-brand-600 focus:ring-brand-500"
                    />
                    <span>
                      <strong className="font-semibold text-ink-800">[필수]</strong> 개인정보 수집·이용에 동의합니다.
                      (성함·연락처·배송지 수집 / 주문 확인·이력 조회 / 이메일을 적으면 시안·주문 안내 메일 발송 / 명함에 넣을 글자·로고는 시안 제작을 위해 매장 컴퓨터로만 보냄 / 주문 정보와 인쇄 PDF는 {INFO_DROP_LABEL} 파기(아래에서 보관에 따로 동의하면 제외) / 주민번호·카드번호는 받지 않습니다)
                    </span>
                  </label>
                  <a
                    href="#/privacy"
                    target="_blank"
                    rel="noopener"
                    className="ml-6 mt-1 inline-block text-[11px] font-semibold text-ink-600 underline underline-offset-4"
                  >
                    개인정보 처리방침 보기
                  </a>
                  {touched && agreeError && <p className="mt-1 text-[11px] font-medium text-rose-600">{agreeError}</p>}
                </div>

                <div className="mt-3">
                  <label className="flex cursor-pointer items-start gap-2.5 text-[12px] leading-relaxed text-ink-600">
                    <input
                      type="checkbox"
                      checked={refundAgree}
                      onChange={(event) => setRefundAgree(event.target.checked)}
                      data-testid="order-refund-agree"
                      className="mt-0.5 h-4 w-4 shrink-0 rounded border-ink-200 text-brand-600 focus:ring-brand-500"
                    />
                    <span>
                      <strong className="font-semibold text-ink-800">[필수]</strong> {REFUND_CONSENT_LABEL}
                      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-ink-500">
                        {REFUND_CONSENT_DETAIL.map((line) => (
                          <li key={line}>{line}</li>
                        ))}
                      </ul>
                    </span>
                  </label>
                  {touched && refundError && <p className="mt-1 text-[11px] font-medium text-rose-600">{refundError}</p>}
                </div>

                {agreements.length > 0 && (
                  <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-3" data-testid="order-agreements">
                    {agreements.map((item) => (
                      <label
                        key={item.id}
                        htmlFor={`order-agree-${item.id}`}
                        className="flex cursor-pointer items-start gap-2.5 text-[12px] leading-relaxed text-amber-900"
                      >
                        <input
                          id={`order-agree-${item.id}`}
                          data-testid={item.testId}
                          type="checkbox"
                          checked={Boolean(extraAgreed[item.id])}
                          onChange={(event) =>
                            setExtraAgreed((current) => ({ ...current, [item.id]: event.target.checked }))
                          }
                          className="mt-0.5 h-4 w-4 shrink-0 rounded border-amber-300 text-amber-600 focus:ring-amber-500"
                        />
                        <span>
                          <strong className="font-bold">[필수 확인]</strong> {item.label}
                        </span>
                      </label>
                    ))}
                    {touched && extraAgreeError && (
                      <p className="mt-1 text-[11px] font-medium text-rose-600">{extraAgreeError}</p>
                    )}
                  </div>
                )}

                <div className="mt-3 rounded-xl border border-ink-100 bg-ink-50/60 px-3 py-3" data-testid="order-info-retain">
                  <label className="flex cursor-pointer items-start gap-2.5 text-[12px] leading-relaxed text-ink-700">
                    <input
                      type="checkbox"
                      checked={infoConsent}
                      onChange={(event) => setInfoConsent(event.target.checked)}
                      data-testid="order-info-consent"
                      className="mt-0.5 h-4 w-4 shrink-0 rounded border-ink-200 text-brand-600 focus:ring-brand-500"
                    />
                    <span>
                      <strong className="font-semibold text-ink-800">{INFO_RETENTION_LABEL}</strong>
                      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-ink-500">
                        {INFO_RETENTION_DETAIL.map((line) => (
                          <li key={line}>{line}</li>
                        ))}
                      </ul>
                    </span>
                  </label>
                </div>

                {offersFileRetention(view.product) && (
                  <div className="mt-3 rounded-xl border border-ink-100 bg-ink-50/60 px-3 py-3" data-testid="order-retain">
                    <label className="flex cursor-pointer items-start gap-2.5 text-[12px] leading-relaxed text-ink-700">
                      <input
                        type="checkbox"
                        checked={retainConsent}
                        onChange={(event) => setRetainConsent(event.target.checked)}
                        data-testid="order-retain-consent"
                        className="mt-0.5 h-4 w-4 shrink-0 rounded border-ink-200 text-brand-600 focus:ring-brand-500"
                      />
                      <span>
                        <strong className="font-semibold text-ink-800">{FILE_RETENTION_LABEL}</strong>
                        <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-ink-500">
                          {FILE_RETENTION_DETAIL.map((line) => (
                            <li key={line}>{line}</li>
                          ))}
                        </ul>
                      </span>
                    </label>
                  </div>
                )}

                {touched && fileIssue && (
                  <div role="alert" data-testid="order-file-issue" className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-rose-50 px-3.5 py-3">
                    <p className="text-[12px] font-bold leading-relaxed text-rose-700">{fileIssue.message}</p>
                    <button
                      type="button"
                      data-testid="order-file-fix"
                      onClick={fileIssue.onFix}
                      className="shrink-0 rounded-lg bg-white px-3 py-2 text-[12px] font-bold text-rose-700 shadow-card"
                    >
                      체크하러 가기
                    </button>
                  </div>
                )}

                <button type="submit" data-testid="submit-order" className="btn-primary mt-5 w-full !py-4">
                  결제 방법 확인하기
                  <IconArrowRight className="h-4 w-4" />
                </button>
                <p className="mt-2.5 text-center text-[11px] text-ink-400">
                  다음 단계에서 결제를 마치면 주문이 사장님 화면에 올라갑니다.
                </p>
              </fieldset>
            </form>

            <div className={`min-w-0 space-y-3 ${step === 'pay' ? '' : 'max-lg:hidden'}`}>
              <div className="card overflow-hidden">
                <div className="border-b border-ink-100 px-5 py-3.5">
                  <h3 className="text-[14px] font-bold text-ink-900">접수 내용 요약</h3>
                  <p className="mt-0.5 text-[10px] text-ink-400">{view.productName}</p>
                </div>
                <div className="px-5 py-4">
                  {file ? (
                    <p className="truncate text-[12px] font-semibold text-ink-800" title={file.name}>
                      📄 {file.name}
                    </p>
                  ) : (
                    <p className="text-[12px] text-ink-400">{view.fileHint}</p>
                  )}
                  {view.extras.map((extra) => (
                    <p key={extra.label} className="mt-2 break-words rounded-lg bg-ink-50 px-2.5 py-2 text-[11px] leading-relaxed text-ink-600">
                      <span className="font-semibold text-ink-800">{extra.label}</span>
                      <br />
                      {extra.value}
                    </p>
                  ))}
                  <dl className="mt-3 space-y-2 text-[12px]">
                    {view.optionRows.map((row) => (
                      <div key={row.label} className="flex justify-between gap-3">
                        <dt className="text-ink-400">{row.label}</dt>
                        <dd className="text-right font-semibold text-ink-800">{row.value}</dd>
                      </div>
                    ))}
                    <div className="flex justify-between gap-3">
                      <dt className="text-ink-400">수령</dt>
                      <dd className="text-right font-semibold text-ink-800">
                        {PICKUP_LABEL[pickup]}
                        {pickup !== 'store'
                          ? ` (+${won(view.shipping.total)})`
                          : view.shipping.packagingFee > 0
                            ? ` (+${won(view.shipping.packagingFee)})`
                            : ' (0원)'}
                      </dd>
                    </div>
                    {discountLines.map((line) => (
                      <div key={line.label} className="flex justify-between gap-3 text-mint">
                        <dt>{line.label}</dt>
                        <dd className="num font-semibold">-{won(line.amount)}</dd>
                      </div>
                    ))}
                  </dl>
                  <div className="mt-3 flex items-end justify-between border-t border-dashed border-ink-200 pt-3">
                    <span className="text-[11px] font-semibold text-ink-600">결제 예정 금액</span>
                    <span className="num text-lg font-extrabold text-ink-900">{won(view.total)}</span>
                  </div>
                </div>
              </div>

              {step === 'pay' && (
                <div id="payment-step" className="card border-brand-200 p-4" data-testid="payment-step">
                  <p className="text-[13px] font-extrabold text-ink-900">결제 방법을 선택해 주세요</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-ink-500">{PAYMENT_NOTICE}</p>

                  <div className="mt-3 grid gap-2">
                    {PAYMENT_METHODS.map((method) => {
                      const selected = paymentMethod === method;
                      return (
                        <button
                          key={method}
                          type="button"
                          aria-pressed={selected}
                          data-testid={`pay-method-${method}`}
                          onClick={() => setPaymentMethod(method)}
                          className={`flex min-w-0 items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left ${
                            selected ? 'border-brand-600 bg-brand-50 ring-1 ring-brand-600' : 'border-ink-100 bg-white hover:bg-ink-50'
                          }`}
                        >
                          <span className="min-w-0">
                            <span className={`block text-[12px] font-bold ${selected ? 'text-brand-700' : 'text-ink-900'}`}>
                              {PAYMENT_METHOD_LABEL[method]}
                            </span>
                            <span className="block text-[10px] text-ink-400">
                              토스페이먼츠 결제창에서 결제
                            </span>
                          </span>
                          <span className={`num shrink-0 text-[12px] font-extrabold ${selected ? 'text-brand-700' : 'text-ink-700'}`}>
                            {won(view.total)}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-3 rounded-xl bg-ink-50 px-3 py-2.5 text-[10.5px] leading-relaxed text-ink-600">
                    <p className="font-bold text-ink-800">결제 안내</p>
                    <p className="mt-0.5" data-testid="payment-window-note">{PAYMENT_WINDOW_NOTE}</p>
                    <p className="mt-1.5">
                      <a href="#/terms?tab=refund" target="_blank" rel="noopener" className="font-semibold underline underline-offset-4">
                        배송·취소·환불 안내 보기
                      </a>
                    </p>
                    <p className="mt-1.5 text-ink-500" data-testid="minor-payment-notice">{MINOR_PAYMENT_NOTICE}</p>
                  </div>

                  {submitError && (
                    <p role="alert" className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-[11px] font-medium leading-relaxed text-rose-700">
                      {submitError}
                    </p>
                  )}

                  <div className="mt-3 flex gap-2">
                    <button type="button" onClick={backToForm} className="btn-ghost flex-1 !py-3 !text-[13px]">
                      이전
                    </button>
                    <button
                      type="button"
                      data-testid="confirm-payment"
                      disabled={submitting}
                      onClick={() => void confirmPayment()}
                      className="btn-primary flex-[1.4] !py-3 !text-[13px]"
                    >
                      {submitting ? '주문을 저장하는 중…' : `${won(view.total)} 결제하기`}
                    </button>
                  </div>
                  <p className="mt-2 text-[10px] leading-relaxed text-ink-400">
                    누르면 주문을 저장하고 토스페이먼츠 결제창을 엽니다. 결제를 마쳐야 주문이 확정됩니다.
                  </p>
                </div>
              )}

              <div className="rounded-2xl border border-ink-100 bg-white/70 p-4 max-lg:hidden">
                <p className="text-[12px] font-bold text-ink-800">이렇게 진행돼요</p>
                <ol className="mt-2.5 space-y-2 text-[11px] leading-relaxed text-ink-600">
                  {view.steps.map((stepText, index) => (
                    <li key={stepText} className="flex gap-2">
                      <span className="font-bold text-brand-600">{index + 1}</span> {stepText}
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
