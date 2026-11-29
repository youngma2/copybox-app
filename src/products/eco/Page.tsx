import { useCallback, useEffect, useMemo, useState } from 'react';
import type { PickupMethod } from '../../config/delivery';
import { ECO_DISCOUNT_RATE } from '../../config/delivery';
import { won } from '../../lib/format';
import { A4_MONO_PRICE } from '../../config/pricing';
import Uploader, { type UploadedFileMeta } from '../../components/Uploader';
import StoreInfo from '../../components/StoreInfo';
import FaqSection from '../../components/FaqSection';
import { ReviewSummary } from '../../components/Reviews';
import HeroLayout from '../shared/HeroLayout';
import SummaryPanel from '../shared/SummaryPanel';
import OrderPanel from '../shared/OrderPanel';
import ReorderHint from '../shared/ReorderHint';
import MobileQuoteBar from '../shared/MobileQuoteBar';
import PickupPackagingField from '../shared/PickupPackagingField';
import type { ProductPageProps } from '../types';
import type { OrderFormValues } from '../../lib/order';
import { ECO_HERO, ECO_QUOTE_INTRO } from './config';
import { DEFAULT_ECO_OPTIONS, ECO_UNIT_PRICE, calculateEcoQuote, type EcoOptions } from './quote';
import { readDraft, writeDraft } from '../draft-store';
import EcoOptionsPanel from './OptionsPanel';
import EcoPriceSection from './PriceSection';

function EcoVisual() {
  return (
    <div className="relative mx-auto hidden w-full max-w-[360px] lg:block" aria-hidden="true">
      <div className="absolute inset-x-4 top-4 h-full rotate-[3deg] rounded-2xl border border-mint/30 bg-white/70" />
      <div className="relative rounded-2xl border border-mint/40 bg-white p-5 shadow-lift">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-[10px] font-bold tracking-[0.22em] text-mint">COPYBOX · ECO</p>
            <p className="mt-1 text-sm font-extrabold text-ink-900">여유특가 견적서</p>
          </div>
          <span className="rounded-full bg-mint px-2 py-0.5 text-[10px] font-bold text-white">-10%</span>
        </div>

        <div className="mt-4 rounded-xl bg-mint/5 p-3">
          <div className="flex items-center justify-between text-[13px]">
            <span className="font-semibold text-ink-800">A4 · 흑백 · 양면</span>
            <span className="text-ink-500 line-through">{won(A4_MONO_PRICE.double)}/페이지</span>
          </div>
          <div className="mt-1 flex items-center justify-between text-[13px]">
            <span className="text-ink-600">24페이지 × 1부</span>
            <span className="num font-extrabold text-mint">{won(ECO_UNIT_PRICE.double * 24)}</span>
          </div>
        </div>

        <dl className="mt-3 space-y-2 text-[13px]">
          <div className="flex justify-between text-mint">
            <dt>인쇄비 {ECO_DISCOUNT_RATE * 100}% 할인</dt>
            <dd className="num font-semibold">-{won(Math.round(A4_MONO_PRICE.double * 24 * ECO_DISCOUNT_RATE))}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-ink-600">스프링 제본 (1,500원~)</dt>
            <dd className="num font-semibold text-ink-800">1,500원</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-ink-600">방문 수령 · 박스</dt>
            <dd className="num font-semibold text-ink-800">1,000원</dd>
          </div>
        </dl>

        <div className="mt-4 flex items-end justify-between border-t border-dashed border-mint/40 pt-3">
          <span className="text-xs font-semibold text-ink-400">총 예상 금액</span>
          <span className="num text-xl font-extrabold tracking-tight text-ink-900">
            {won(Math.round(A4_MONO_PRICE.double * 24 * (1 - ECO_DISCOUNT_RATE)) + 1500 + 1000)}
          </span>
        </div>

        <div className="mt-4 flex items-center gap-2 rounded-lg bg-mint/5 px-2.5 py-2 text-[10px] font-medium text-mint">
          <span className="h-1.5 w-1.5 rounded-full bg-mint" />
          영업일 4일 이내 출고 · 일정 여유 시 조기 출고
        </div>
      </div>
      <div className="absolute -right-3 -top-3 z-10 rotate-3 rounded-xl bg-mint px-3 py-1.5 text-[11px] font-bold text-white shadow-lift">
        인쇄비 10% 할인
      </div>
    </div>
  );
}

function scrollTo(sectionId: string, delay = 40) {
  window.setTimeout(() => {
    document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, delay);
}

/** 여유 제작 특가 페이지 — 이 메뉴의 설명·계산기·옵션·단가표만 이 안에 있습니다. */
export default function EcoProductPage({
  customer,
  receipt,
  storeMode,
  reviews,
  reorder,
  onLoginClick,
  onKakao,
  onSampleAction,
  onClearReceipt,
  onViewHistory,
  onReorderConsumed,
  onSubmit,
}: ProductPageProps) {
  const [options, setOptions] = useState<EcoOptions>(() => readDraft('eco', DEFAULT_ECO_OPTIONS));
  const [file, setFile] = useState<UploadedFileMeta | null>(null);
  const [reorderSource, setReorderSource] = useState<string | null>(null);

  const { record, view } = useMemo(() => calculateEcoQuote(options), [options]);

  useEffect(() => {
    writeDraft('eco', options);
  }, [options]);

  // 이력에서 '다시 주문'
  useEffect(() => {
    if (!reorder || reorder.order.product !== 'eco') return;
    const order = reorder.order;
    setOptions({
      size: order.paperSize,
      sides: order.sides,
      pages: order.pages,
      copies: order.copies,
      binding: order.binding,
      pickup: order.pickup,
      packaging: order.packagingFee > 0 ? 'box' : 'none',
    });
    setFile(null);
    setReorderSource(order.orderNumber);
    onReorderConsumed();
    scrollTo('quote', 140);
  }, [reorder, onReorderConsumed]);

  const patch = useCallback((next: Partial<EcoOptions>) => {
    setOptions((current) => ({ ...current, ...next }));
  }, []);

  const changePickup = useCallback((pickup: PickupMethod) => patch({ pickup }), [patch]);

  const packagingField = (
    <PickupPackagingField scope="summary" hint={false} value={options.packaging} onChange={(packaging) => patch({ packaging })} />
  );
  const packagingFieldOrder = (
    <PickupPackagingField scope="order" value={options.packaging} onChange={(packaging) => patch({ packaging })} />
  );

  async function handleSubmit(values: OrderFormValues) {
    await onSubmit(values, {
      quote: record,
      file: file ? { name: file.name, size: file.size, pages: file.pages } : null,
    });
  }

  function handleReset() {
    onClearReceipt();
    setFile(null);
    setOptions(DEFAULT_ECO_OPTIONS);
    setReorderSource(null);
    scrollTo('quote', 40);
  }

  const showBar = !receipt && (file !== null || options.pages > 1 || options.copies > 1 || options.binding !== 'none');

  return (
    <div data-testid="product-page-eco">
      <HeroLayout product="eco" content={ECO_HERO} visual={<EcoVisual />} onScrollTo={scrollTo} />

      <section id="quote" className="container-page pt-12 sm:pt-16">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-bold tracking-[0.18em] text-mint">ECO QUOTE</p>
            <h2 className="mt-2 text-[26px] font-extrabold tracking-tight text-ink-900 sm:text-[32px]">
              🌿 여유 제작 특가 실시간 견적
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-600">{ECO_QUOTE_INTRO}</p>
          </div>
          <p className="flex items-center gap-1.5 rounded-full border border-mint/30 bg-mint/5 px-3 py-1.5 text-[11px] font-semibold text-mint">
            인쇄비 {ECO_DISCOUNT_RATE * 100}% 자동 할인
          </p>
        </div>

        {reorderSource && <ReorderHint orderNumber={reorderSource} onDismiss={() => setReorderSource(null)} />}

        <div className="mt-6 grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_356px]">
          <div className="min-w-0 space-y-4">
            <Uploader
              variant="print"
              file={file}
              pages={options.pages}
              onFileChange={(next) => {
                setFile(next);
                if (!next) patch({ pages: 1 });
              }}
              onPagesChange={(pages) => patch({ pages })}
            />
            <EcoOptionsPanel value={options} pagesAuto={Boolean(file?.autoDetected)} fileName={file?.name ?? null} onChange={patch} />
          </div>
          <div className="min-w-0">
            <SummaryPanel
              view={view}
              pickup={options.pickup}
              file={file}
              onOrder={() => scrollTo('order')}
              onChangePickup={changePickup}
              pickupExtra={packagingField}
            />
          </div>
        </div>
      </section>

      <EcoPriceSection />
      <StoreInfo onSampleAction={onSampleAction} />
      <ReviewSummary reviews={reviews} />
      <FaqSection onKakao={onKakao} />

      <OrderPanel
        view={view}
        pickup={options.pickup}
        pickupExtra={packagingFieldOrder}
        file={file}
        customer={customer}
        receipt={receipt}
        storeMode={storeMode}
        onPickupChange={changePickup}
        onLoginClick={onLoginClick}
        onSubmit={handleSubmit}
        onReset={handleReset}
        onViewHistory={onViewHistory}
      />

      {showBar && <MobileQuoteBar title={view.mobileBarTitle} total={record.total} onOrder={() => scrollTo('order', 0)} />}
    </div>
  );
}
