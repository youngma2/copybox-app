import { useCallback, useEffect, useMemo, useState } from 'react';
import { won } from '../../lib/format';
import { withVolumeNote } from '../../lib/volumes';
import { A4_MONO_PRICE, bindingPlan, sheetsPerCopy } from '../../config/pricing';
import { estimateParcel, shippingFeesFor, type PickupMethod } from '../../config/delivery';

/** 첫 화면 예시 견적 — 24페이지 양면 × 2부 · 크리스탈링 */
const HERO_PAGES = 24;
const HERO_COPIES = 2;
const HERO_PRINT = A4_MONO_PRICE.double * HERO_PAGES * HERO_COPIES;
const HERO_BINDING = bindingPlan('coil', sheetsPerCopy({ pages: HERO_PAGES, sides: 'double', coverPages: 0, coverPaper: null, coverSides: null }));
const HERO_SHIP = shippingFeesFor(
  'print',
  'delivery',
  'none',
  estimateParcel(sheetsPerCopy({ pages: HERO_PAGES, sides: 'double', coverPages: 0, coverPaper: null, coverSides: null }), HERO_COPIES, HERO_BINDING.volumes),
).total;
const HERO_TOTAL = HERO_PRINT + HERO_BINDING.unitPrice * HERO_COPIES + HERO_SHIP;
import FileListUploader, { summarizeFiles, sumPages, type ListedFile } from '../../components/FileListUploader';
import CoverField from '../shared/CoverField';
import { fileRanges, splitCheck } from '../shared/BindingSplitField';
import PickupPackagingField from '../shared/PickupPackagingField';
import { useCopyrightCheck } from '../shared/copyright-check';
import { IconShield } from '../../components/Icons';
import HeroLayout, { PriceTags } from '../shared/HeroLayout';
import { BookArt } from '../shared/ProductArt';
import { bodyPaperText } from '../../config/paper';
import SummaryPanel from '../shared/SummaryPanel';
import OrderPanel from '../shared/OrderPanel';
import { useFirstOrderOffer } from '../shared/use-first-order';
import ReorderHint from '../shared/ReorderHint';
import { OrderStepBar, OrderStepHeader, useOrderSteps, type OrderStep } from '../shared/OrderSteps';
import type { ProductPageProps } from '../types';
import type { OrderFormValues } from '../../lib/order';
import { PRINT_HERO, PRINT_META, PRINT_QUOTE_INTRO } from './config';
import { DEFAULT_PRINT_OPTIONS, calculatePrintQuote, type PrintOptions } from './quote';
import { readDraft, readMovedFiles, setMovedFiles, writeDraft } from '../draft-store';
import PrintOptionsPanel from './OptionsPanel';

function PrintVisual() {
  return (
    <div className="relative mx-auto hidden w-full max-w-[360px] lg:block" aria-hidden="true">
      <div className="absolute inset-x-4 top-4 h-full rotate-[3deg] rounded-2xl border border-ink-100 bg-white/70" />
      <div className="absolute inset-x-2 top-2 h-full rotate-[1.5deg] rounded-2xl border border-ink-100 bg-white/90" />
      <div className="relative rounded-2xl border border-ink-100 bg-white p-5 shadow-lift">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-[10px] font-bold tracking-[0.22em] text-ink-400">COPYBOX</p>
            <p className="mt-1 text-sm font-extrabold text-ink-900">예상 견적서</p>
          </div>
          <span className="rounded-full bg-ink-900 px-2 py-0.5 text-[10px] font-bold text-white">흑백 전용</span>
        </div>

        <div className="mt-4 rounded-xl bg-brand-50/70 p-3">
          <div className="flex items-center justify-between text-[13px]">
            <span className="font-semibold text-ink-800">A4 · 흑백 · 양면</span>
            <span className="text-ink-600">{won(A4_MONO_PRICE.double)}/페이지</span>
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[13px] text-ink-600">
            <span>
              {HERO_PAGES}페이지 × {HERO_COPIES}부
            </span>
            <span className="num font-semibold text-ink-800">{won(HERO_PRINT)}</span>
          </div>
        </div>

        <dl className="mt-3 space-y-2 text-[13px]">
          <div className="flex justify-between">
            <dt className="text-ink-600">
              크리스탈링 제본 {won(HERO_BINDING.pricePerVolume)} × {HERO_COPIES}부
            </dt>
            <dd className="num font-semibold text-ink-800">{won(HERO_BINDING.unitPrice * HERO_COPIES)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-ink-600">우체국 택배 + 포장비</dt>
            <dd className="num font-semibold text-ink-800">{won(HERO_SHIP)}</dd>
          </div>
        </dl>

        <div className="mt-4 flex items-end justify-between border-t border-dashed border-ink-200 pt-3">
          <span className="text-xs font-semibold text-ink-400">총 예상 금액</span>
          <span className="num text-xl font-extrabold tracking-tight text-ink-900">{won(HERO_TOTAL)}</span>
        </div>

        <div className="mt-4 flex items-center gap-2 rounded-lg bg-ink-50 px-2.5 py-2 text-[10px] font-medium text-ink-400">
          <span className="h-1.5 w-1.5 rounded-full bg-mint" />
          결제 전 매장에서 최종 확인
        </div>
      </div>
      <div className="absolute -right-3 -top-3 z-10 rotate-3 rounded-xl bg-ink-900 px-3 py-1.5 text-[11px] font-bold text-white shadow-lift">
        PDF 페이지 자동 인식
      </div>
    </div>
  );
}

/** 폰·태블릿에서 한 단계씩 넘기는 순서 */
const STEPS: OrderStep[] = [
  { short: '파일', title: '인쇄할 파일을 올려 주세요' },
  { short: '옵션', title: '옵션을 골라 주세요' },
  { short: '금액', title: '금액을 확인해 주세요' },
  { short: '주문', title: '주문 정보를 적어 주세요' },
];

function scrollTo(sectionId: string, delay = 40) {
  window.setTimeout(() => {
    document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, delay);
}

/** A4 흑백 출력 · 제본 페이지 — 이 메뉴의 설명·계산기·옵션·단가표만 이 안에 있습니다. */
export default function PrintProductPage({
  customer,
  receipt,
  storeMode,
  reorder,
  onLoginClick,
  onViewPrice,
  onClearReceipt,
  onViewHistory,
  onPay,
  payingOrderId,
  onReorderConsumed,
  onSubmit,
}: ProductPageProps) {
  const [options, setOptions] = useState<PrintOptions>(() => readDraft('print', DEFAULT_PRINT_OPTIONS));
  const [bodyFiles, setBodyFiles] = useState<ListedFile[]>(() => readMovedFiles()?.body ?? []);
  const [coverFiles, setCoverFiles] = useState<ListedFile[]>(() => readMovedFiles()?.cover ?? []);
  useEffect(() => setMovedFiles(null), []);
  const file = useMemo(() => summarizeFiles(bodyFiles, coverFiles), [bodyFiles, coverFiles]);
  const bodyCount = sumPages(bodyFiles);
  const steps = useOrderSteps(PRINT_META.route, STEPS.length, receipt !== null);
  const [reorderSource, setReorderSource] = useState<string | null>(null);

  const firstOrder = useFirstOrderOffer(customer, receipt);
  const { record, view } = useMemo(
    () => calculatePrintQuote(options, undefined, firstOrder.open),
    [options, firstOrder.open],
  );
  const split = splitCheck({ quote: record, optionStep: 2, current: steps.current, go: steps.go });
  const copyright = useCopyrightCheck({
    kind: 'print',
    hasFiles: bodyFiles.length > 0 || (options.cover !== 'none' && coverFiles.length > 0),
    fileStep: 1,
    current: steps.current,
    go: split.go,
  });

  // 탭을 오가도 이 상품에서 고른 값이 남도록
  useEffect(() => {
    writeDraft('print', options);
  }, [options]);

  // 본문 파일 페이지 합계 → 페이지 수 (직접 입력을 켜지 않았을 때)
  useEffect(() => {
    if (bodyFiles.length === 0) return;
    const { pages } = sumPages(bodyFiles);
    setOptions((current) => (current.pagesManual || pages < 1 ? current : { ...current, pages }));
  }, [bodyFiles]);

  // 표지 파일 쪽수 → 표지 쪽수 (파일이 없거나 못 읽으면 1쪽)
  useEffect(() => {
    const { pages } = sumPages(coverFiles);
    setOptions((current) => ({ ...current, coverPages: Math.max(1, pages) }));
  }, [coverFiles]);

  // 이력에서 '다시 주문'
  useEffect(() => {
    if (!reorder || reorder.order.product !== 'print') return;
    const order = reorder.order;
    setOptions({
      size: order.paperSize,
      sides: order.sides,
      paper: order.bodyPaper ?? 'white80',
      pages: order.pages,
      copies: order.copies,
      binding: order.binding,
      singleVolume: order.singleVolume,
      volumeEnds: order.volumeEnds,
      volumeNote: '',
      pickup: order.pickup,
      packaging: 'none',
      gsFar: false,
      speed: order.deliverySpeed,
      pagesManual: true,
      cover: order.coverColor,
      coverPaper: order.coverPaper ?? 'plain80',
      coverSides: order.coverSides ?? order.sides,
      coverPages: Math.max(1, order.coverPages),
    });
    setBodyFiles([]);
    setCoverFiles([]);
    setReorderSource(order.orderNumber);
    onReorderConsumed();
    scrollTo('quote', 140);
  }, [reorder, onReorderConsumed]);

  const patch = useCallback((next: Partial<PrintOptions>) => {
    setOptions((current) => ({ ...current, ...next }));
  }, []);

  /** [직접 입력] 체크를 풀면 파일에서 센 쪽수로 돌아갑니다 (파일이 없으면 1쪽). */
  function changeOptions(next: Partial<PrintOptions>) {
    patch(next.pagesManual === false ? { ...next, pages: Math.max(1, bodyCount.pages) } : next);
  }

  const changeGsFar = useCallback((gsFar: boolean) => patch({ gsFar }), [patch]);
  const changePickup = useCallback((pickup: PickupMethod) => patch({ pickup }), [patch]);

  async function handleSubmit(values: OrderFormValues) {
    await onSubmit(record.volumeEnds ? { ...values, notes: withVolumeNote(values.notes, options.volumeNote) } : values, {
      quote: record,
      copyrightConfirmed: copyright.confirmed,
      files: [
        ...bodyFiles.map((item) => ({ name: item.name, size: item.size, pages: item.pages, raw: item.raw, role: 'body' as const })),
        ...(options.cover === 'none' ? [] : coverFiles).map((item) => ({
          name: item.name,
          size: item.size,
          pages: item.pages,
          raw: item.raw,
          role: 'cover' as const,
        })),
      ],
    });
  }

  function handleReset() {
    onClearReceipt();
    setBodyFiles([]);
    setCoverFiles([]);
    setOptions(DEFAULT_PRINT_OPTIONS);
    setReorderSource(null);
    steps.go(1);
    scrollTo('quote', 40);
  }

  const art = (
    <BookArt
      binding={options.binding}
      pages={record.pages}
      sides={options.sides}
      sheets={record.sheetsPerCopy}
      volumes={record.bindingVolumes}
      hasCover={options.cover !== 'none'}
      paper={{ name: bodyPaperText(options.paper), sub: options.paper === 'ivory80' ? '연한 크림색 종이' : '하얀 복사용지', fill: options.paper === 'ivory80' ? '#FBF4E0' : '#FFFFFF' }}
    />
  );

  return (
    <div data-testid="product-page-print">
      <div className={steps.only(1)}>
        <HeroLayout product="print" content={PRINT_HERO} visual={<PrintVisual />} onQuote={() => scrollTo('quote')} onViewPrice={onViewPrice} />
      </div>
      {!receipt && (
        <OrderStepHeader steps={STEPS} current={steps.current} onGo={copyright.goStep}>
          {steps.current === 1 ? <PriceTags tags={PRINT_HERO.priceTags} /> : steps.current === 2 ? art : null}
        </OrderStepHeader>
      )}

      <section id="quote" className={`order-sheet container-page max-lg:pb-6 lg:pt-16 ${steps.only(1, 2, 3)}`}>
        <div className="flex flex-wrap items-end justify-between gap-3 max-lg:hidden">
          <div className="min-w-0">
            <p className="text-xs font-bold tracking-[0.18em] text-brand-600">QUOTE</p>
            <h2 className="mt-2 text-[26px] font-extrabold tracking-tight text-ink-900 sm:text-[32px]">
              A4 흑백 출력 실시간 견적
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-600">{PRINT_QUOTE_INTRO}</p>
          </div>
          <p className="flex items-center gap-1.5 rounded-full border border-ink-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-ink-600">
            <IconShield className="h-3.5 w-3.5 text-mint" />
            파일은 브라우저에서만 확인
          </p>
        </div>

        {reorderSource && <ReorderHint orderNumber={reorderSource} onDismiss={() => setReorderSource(null)} />}

        <div className="grid items-start gap-4 lg:mt-6 lg:grid-cols-[minmax(0,1fr)_356px]">
          <div className={`flex min-w-0 flex-col gap-4 ${steps.only(1, 2)}`}>
            <div className={`space-y-4 ${steps.only(1)}`}>
              <FileListUploader
                role="body"
                title="인쇄할 파일 (본문)"
                subtitle="여러 파일을 순서대로 한 권으로 묶어 드려요 · PDF는 페이지 수를 자동으로 세요"
                emptyTitle="한 권으로 만들고 싶은 파일을 올려 주세요"
                footer={copyright.field}
                files={bodyFiles}
                onChange={(next) => {
                  setBodyFiles(next);
                  patch({ volumeEnds: null });
                  if (next.length === 0) patch({ pages: 1, pagesManual: false });
                }}
              />
              <CoverField
                product="print"
                sides={options.coverSides}
                cover={options.cover}
                paper={options.coverPaper}
                onPaperChange={(coverPaper) => patch({ coverPaper })}
                onSidesChange={(coverSides) => patch({ coverSides })}
                files={coverFiles}
                onCoverChange={(cover) => patch({ cover })}
                onFilesChange={setCoverFiles}
              />
            </div>
            <div className={steps.only(2)}>
              {/* PC — 고르는 옵션에 맞춰 바뀌는 그림 (폰·태블릿은 파란 머리에) */}
              <div className="mb-4 rounded-3xl bg-brand-600 px-6 py-7 max-lg:hidden">{art}</div>
              <PrintOptionsPanel
                value={options}
                quote={record}
                shipping={view.shipping}
                files={!options.pagesManual && bodyCount.complete ? fileRanges(bodyFiles) : []}
                pagesAuto={bodyFiles.length > 0 && bodyCount.complete}
                fileName={file?.name ?? null}
                onChange={changeOptions}
              />
            </div>
          </div>
          <div className={`min-w-0 ${steps.only(3)}`}>
            <SummaryPanel
              view={view}
              pickup={record.pickup}
              file={file}
              onOrder={() => scrollTo('order')}
              onChangePickup={changePickup}
              pickupExtra={
                <PickupPackagingField
                  value={options.packaging}
                  fee={view.shipping.wrapFee ?? 0}
                  onChange={(packaging) => patch({ packaging })}
                />
              }
            />
          </div>
        </div>
      </section>

      <div className={steps.only(4)}>
        <OrderPanel
          view={view}
          pickup={record.pickup}
          onGsFar={changeGsFar}
          file={file}
          customer={customer}
          receipt={receipt}
          storeMode={storeMode}
          onLoginClick={onLoginClick}
          onSubmit={(values) => firstOrder.guard(() => handleSubmit(values))}
          onReset={handleReset}
          onViewHistory={onViewHistory}
          onPay={onPay}
          payingOrderId={payingOrderId}
          fileIssue={copyright.issue ?? split.issue}
        />
      </div>

      {!receipt && <OrderStepBar steps={STEPS} current={steps.current} title={view.mobileBarTitle} total={record.total} onGo={copyright.goStep} />}
    </div>
  );
}
