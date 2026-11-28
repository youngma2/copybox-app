import { useCallback, useEffect, useMemo, useState } from 'react';
import { won } from '../../lib/format';
import { CARD_DUMMY, CARD_PAPER_OPTIONS, CARD_PROOF, cardPrintOption, cardSizeOption, cardUnitPrice } from '../../config/business-card';
import type { PickupMethod } from '../../config/delivery';
import type { OrderFormValues } from '../../lib/order';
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
import type { ProductPageProps } from '../types';
import { CARD_HERO, CARD_QUOTE_INTRO } from './config';
import { DEFAULT_CARD_OPTIONS, calculateCardQuote, type CardOptions } from './quote';
import { readDraft, writeDraft } from '../draft-store';
import CardOptionsPanel from './OptionsPanel';
import CardPriceSection from './PriceSection';

function CardVisual() {
  const paper = CARD_PAPER_OPTIONS[0];
  const print = cardPrintOption('single4');
  const size = cardSizeOption('standard');
  return (
    <div className="relative mx-auto hidden w-full max-w-[360px] lg:block" aria-hidden="true">
      <div className="absolute inset-x-4 top-5 h-full rotate-[-3deg] rounded-2xl border border-ink-100 bg-white/70" />
      <div className="relative rounded-2xl border border-ink-100 bg-white p-5 shadow-lift">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-[10px] font-bold tracking-[0.22em] text-ink-400">COPYBOX</p>
            <p className="mt-1 text-sm font-extrabold text-ink-900">명함 시안 예시</p>
          </div>
          <span className="rounded-full bg-sun/70 px-2 py-0.5 text-[10px] font-bold text-ink-900">
            {size.widthMm}×{size.heightMm}mm
          </span>
        </div>

        <div className="mt-4 rounded-xl border border-ink-100 bg-paper p-4">
          <p className="text-[15px] font-extrabold tracking-tight text-ink-900">{CARD_DUMMY.name}</p>
          <p className="mt-0.5 text-[10px] font-semibold text-ink-400">
            {CARD_DUMMY.title} · {CARD_DUMMY.company}
          </p>
          <div className="mt-3 space-y-1 text-[10px] leading-relaxed text-ink-600">
            <p className="num">{CARD_DUMMY.phone}</p>
            <p>{CARD_DUMMY.email}</p>
            <p>일산 복사 · 출력 · 제본 전문</p>
          </div>
          <p className="mt-3 text-[9px] text-ink-400">※ 위 문구는 입력 예시(더미)입니다.</p>
        </div>

        <div className="mt-3 flex items-center justify-between rounded-lg bg-ink-50 px-2.5 py-2 text-[10px]">
          <span className="font-semibold text-ink-600">
            {paper.short} · {print.short}
          </span>
          <span className="num font-extrabold text-ink-900">{won(cardUnitPrice(paper.id, print.id))}/200매</span>
        </div>

        <div className="mt-3 flex items-center gap-2 rounded-lg bg-mint/5 px-2.5 py-2 text-[10px] font-medium text-ink-600">
          <span className="h-1.5 w-1.5 rounded-full bg-mint" />
          시안 확인 · 확정 후 인쇄 ({CARD_PROOF.leadShort})
        </div>
      </div>
      <div className="absolute -right-3 -top-3 z-10 rotate-3 rounded-xl bg-ink-900 px-3 py-1.5 text-[11px] font-bold text-white shadow-lift">
        문구만 주셔도 OK
      </div>
    </div>
  );
}

function scrollTo(sectionId: string, delay = 40) {
  window.setTimeout(() => {
    document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, delay);
}

/** 명함 페이지 — 이 메뉴의 설명·계산기·옵션·단가표만 이 안에 있습니다. */
export default function CardProductPage({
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
  const [options, setOptions] = useState<CardOptions>(() => readDraft('card', DEFAULT_CARD_OPTIONS));
  const [file, setFile] = useState<UploadedFileMeta | null>(null);
  const [reorderSource, setReorderSource] = useState<string | null>(null);

  const { record, view } = useMemo(() => calculateCardQuote(options), [options]);

  // 탭을 오가도 이 상품에서 고른 값이 남도록
  useEffect(() => {
    writeDraft('card', options);
  }, [options]);

  // 이력에서 '다시 주문'
  useEffect(() => {
    if (!reorder || reorder.order.product !== 'card') return;
    const order = reorder.order;
    setOptions({
      paper: order.cardPaper ?? 'snow250',
      size: order.cardSize ?? 'standard',
      print: order.cardPrint ?? 'single4',
      units: Math.max(1, Math.round((order.cardQty ?? 200) / 200)),
      text: order.cardText ?? '',
      info: order.cardInfo ?? DEFAULT_CARD_OPTIONS.info,
      pickup: order.pickup,
    });
    setFile(null);
    setReorderSource(order.orderNumber);
    onReorderConsumed();
    scrollTo('quote', 140);
  }, [reorder, onReorderConsumed]);

  const patch = useCallback((next: Partial<CardOptions>) => {
    setOptions((current) => ({ ...current, ...next }));
  }, []);

  const changePickup = useCallback((pickup: PickupMethod) => patch({ pickup }), [patch]);

  async function handleSubmit(values: OrderFormValues) {
    await onSubmit(values, {
      quote: record,
      file: file ? { name: file.name, size: file.size, pages: file.pages } : null,
    });
  }

  function handleReset() {
    onClearReceipt();
    setFile(null);
    setOptions(DEFAULT_CARD_OPTIONS);
    setReorderSource(null);
    scrollTo('quote', 40);
  }

  return (
    <div data-testid="product-page-card">
      <HeroLayout product="card" content={CARD_HERO} visual={<CardVisual />} onScrollTo={scrollTo} />

      <section className="container-page pt-3">
        <div
          data-testid="card-proof-banner"
          className="rounded-2xl border border-amber-200 bg-amber-50/70 px-4 py-4 shadow-card sm:px-5"
        >
          <div className="flex min-w-0 items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white text-lg">명함</span>
            <div className="min-w-0">
              <p className="text-[10px] font-bold tracking-[0.16em] text-amber-700">PROOF FIRST</p>
              <p className="mt-0.5 break-words text-[14px] font-extrabold leading-snug text-ink-900">
                명함은 시안 확정 후 영업일 2~3일 출고입니다 (시안 확인 필수)
              </p>
              <p className="mt-0.5 break-words text-[11px] leading-relaxed text-ink-600">
                주문 접수 → 시안 확인 요청 → 고객 [시안 확정(OK)] 후 인쇄·재단. A4 출력의 1~2일 출고와 다릅니다.
              </p>
              <p className="mt-1 break-words text-[11px] font-semibold text-amber-800">
                ※ 시안 수정은 최대 2회까지 가능합니다 (2회 초과 수정 불가)
              </p>
            </div>
          </div>
        </div>
      </section>

      <section id="quote" className="container-page pt-12 sm:pt-16">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-bold tracking-[0.18em] text-brand-600">QUOTE</p>
            <h2 className="mt-2 text-[26px] font-extrabold tracking-tight text-ink-900 sm:text-[32px]">명함 실시간 견적</h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-600">{CARD_QUOTE_INTRO}</p>
          </div>
          <p className="flex items-center gap-1.5 rounded-full border border-ink-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-ink-600">
            <IconShield className="h-3.5 w-3.5 text-mint" />
            파일은 브라우저에서만 확인
          </p>
        </div>

        {reorderSource && <ReorderHint orderNumber={reorderSource} onDismiss={() => setReorderSource(null)} />}

        <div className="mt-6 grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_356px]">
          <div className="min-w-0 space-y-4">
            <Uploader variant="card" file={file} pages={options.units} onFileChange={setFile} onPagesChange={() => undefined} />
            <CardOptionsPanel value={options} onChange={patch} />
          </div>
          <div className="min-w-0">
            <SummaryPanel view={view} pickup={options.pickup} file={file} onOrder={() => scrollTo('order')} onChangePickup={changePickup} />
          </div>
        </div>
      </section>

      <CardPriceSection />
      <StoreInfo onSampleAction={onSampleAction} />
      <ReviewSummary reviews={reviews} />
      <FaqSection onKakao={onKakao} />

      <OrderPanel
        view={view}
        pickup={options.pickup}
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

      {!receipt && (
        <MobileQuoteBar title={view.mobileBarTitle} total={record.total} onOrder={() => scrollTo('order', 0)} />
      )}
    </div>
  );
}
