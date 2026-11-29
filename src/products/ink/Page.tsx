import { useCallback, useEffect, useMemo, useState } from 'react';
import type { PickupMethod } from '../../config/delivery';
import { won } from '../../lib/format';
import { INK_PAGE_PRICE } from '../../config/inkjet';
import Uploader, { type UploadedFileMeta } from '../../components/Uploader';
import StoreInfo from '../../components/StoreInfo';
import FaqSection from '../../components/FaqSection';
import { ReviewSummary } from '../../components/Reviews';
import { IconShield } from '../../components/Icons';
import HeroLayout from '../shared/HeroLayout';
import SummaryPanel from '../shared/SummaryPanel';
import OrderPanel from '../shared/OrderPanel';
import ReorderHint from '../shared/ReorderHint';
import MobileQuoteBar from '../shared/MobileQuoteBar';
import PickupPackagingField from '../shared/PickupPackagingField';
import type { ProductPageProps } from '../types';
import type { OrderFormValues } from '../../lib/order';
import { INK_HERO, INK_QUOTE_INTRO } from './config';
import { DEFAULT_INK_OPTIONS, calculateInkQuote, type InkOptions } from './quote';
import { readDraft, writeDraft } from '../draft-store';
import InkOptionsPanel from './OptionsPanel';
import InkPriceSection from './PriceSection';

function InkVisual() {
  return (
    <div className="relative mx-auto hidden w-full max-w-[360px] lg:block" aria-hidden="true">
      <div className="absolute inset-x-4 top-4 h-full rotate-[3deg] rounded-2xl border border-brand-100 bg-white/70" />
      <div className="relative overflow-hidden rounded-2xl border border-ink-100 bg-white p-5 shadow-lift">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-[10px] font-bold tracking-[0.22em] text-ink-400">COPYBOX · PIGMENT</p>
            <p className="mt-1 text-sm font-extrabold text-ink-900">무한잉크 견적서</p>
          </div>
          <span className="rounded-full bg-brand-600 px-2 py-0.5 text-[10px] font-bold text-white">안료</span>
        </div>

        <div className="mt-4 grid grid-cols-4 gap-1" aria-hidden="true">
          <span className="h-8 rounded-md bg-[#00A3E0]" />
          <span className="h-8 rounded-md bg-[#E5007D]" />
          <span className="h-8 rounded-md bg-[#FFD100]" />
          <span className="h-8 rounded-md bg-ink-900" />
        </div>

        <div className="mt-3 rounded-xl bg-brand-50/70 p-3">
          <div className="flex items-center justify-between text-[13px]">
            <span className="font-semibold text-ink-800">A4 · 컬러 · 단면</span>
            <span className="text-ink-600">{won(INK_PAGE_PRICE.color.single)}/페이지</span>
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[13px] text-ink-600">
            <span>10페이지 × 1부</span>
            <span className="num font-semibold text-ink-800">{won(INK_PAGE_PRICE.color.single * 10)}</span>
          </div>
        </div>

        <div className="mt-3 flex justify-between text-[13px]">
          <span className="text-ink-600">방문 수령 · 박스</span>
          <span className="num font-semibold text-ink-800">1,000원</span>
        </div>

        <div className="mt-4 flex items-end justify-between border-t border-dashed border-ink-200 pt-3">
          <span className="text-xs font-semibold text-ink-400">총 예상 금액</span>
          <span className="num text-xl font-extrabold tracking-tight text-ink-900">
            {won(INK_PAGE_PRICE.color.single * 10 + 1000)}
          </span>
        </div>

        <div className="mt-4 flex items-center gap-2 rounded-lg bg-brand-50 px-2.5 py-2 text-[10px] font-medium text-brand-700">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-600" />
          물·형광펜에 번지지 않는 안료 잉크
        </div>
      </div>
      <div className="absolute -right-3 -top-3 z-10 rotate-3 rounded-xl bg-brand-600 px-3 py-1.5 text-[11px] font-bold text-white shadow-lift">
        컬러 · 흑백
      </div>
    </div>
  );
}

function scrollTo(sectionId: string, delay = 40) {
  window.setTimeout(() => {
    document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, delay);
}

/** 무한잉크 출력 페이지 — 이 메뉴의 설명·계산기·옵션·단가표만 이 안에 있습니다. */
export default function InkProductPage({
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
  const [options, setOptions] = useState<InkOptions>(() => readDraft('ink', DEFAULT_INK_OPTIONS));
  const [file, setFile] = useState<UploadedFileMeta | null>(null);
  const [reorderSource, setReorderSource] = useState<string | null>(null);

  const { record, view } = useMemo(() => calculateInkQuote(options), [options]);

  useEffect(() => {
    writeDraft('ink', options);
  }, [options]);

  // 이력에서 '다시 주문'
  useEffect(() => {
    if (!reorder || reorder.order.product !== 'ink') return;
    const order = reorder.order;
    setOptions({
      size: order.paperSize,
      color: order.colorMode === 'color' ? 'color' : 'mono',
      sides: order.sides,
      pages: order.pages,
      copies: order.copies,
      pickup: order.pickup,
      packaging: order.packagingFee > 0 ? 'box' : 'none',
    });
    setFile(null);
    setReorderSource(order.orderNumber);
    onReorderConsumed();
    scrollTo('quote', 140);
  }, [reorder, onReorderConsumed]);

  const patch = useCallback((next: Partial<InkOptions>) => {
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
    setOptions(DEFAULT_INK_OPTIONS);
    setReorderSource(null);
    scrollTo('quote', 40);
  }

  const showBar = !receipt && (file !== null || options.pages > 1 || options.copies > 1);

  return (
    <div data-testid="product-page-ink">
      <HeroLayout product="ink" content={INK_HERO} visual={<InkVisual />} onScrollTo={scrollTo} />

      <section id="quote" className="container-page pt-12 sm:pt-16">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-bold tracking-[0.18em] text-brand-600">QUOTE</p>
            <h2 className="mt-2 text-[26px] font-extrabold tracking-tight text-ink-900 sm:text-[32px]">
              무한잉크 실시간 견적
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-600">{INK_QUOTE_INTRO}</p>
          </div>
          <p className="flex items-center gap-1.5 rounded-full border border-ink-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-ink-600">
            <IconShield className="h-3.5 w-3.5 text-mint" />
            파일은 브라우저에서만 확인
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
            <InkOptionsPanel value={options} pagesAuto={Boolean(file?.autoDetected)} fileName={file?.name ?? null} onChange={patch} />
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

      <InkPriceSection />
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
