import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type PickupMethod } from '../../config/delivery';
import { won } from '../../lib/format';
import { withVolumeNote } from '../../lib/volumes';
import { INK_PAGE_PRICE } from '../../config/inkjet';
import { bindingPlan, sheetsPerCopy } from '../../config/pricing';

/** 첫 화면 예시 견적 — 컬러 4쪽 + 흑백 6쪽 단면 · 크리스탈링 1부 */
const HERO_PRINT = INK_PAGE_PRICE.color.single * 4 + INK_PAGE_PRICE.mono.single * 6;
const HERO_BINDING = bindingPlan('coil', sheetsPerCopy({ pages: 10, sides: 'single', coverPages: 0, coverPaper: null, coverSides: null })).unitPrice;
import { scanPdfColors, type PdfColorScanResult } from '../../lib/pdf';
import FileListUploader, { summarizeFiles, sumPages, type ListedFile } from '../../components/FileListUploader';
import CoverField from '../shared/CoverField';
import { fileRanges, splitCheck } from '../shared/BindingSplitField';
import PickupPackagingField from '../shared/PickupPackagingField';
import { useCopyrightCheck } from '../shared/copyright-check';
import { IconShield } from '../../components/Icons';
import HeroLayout, { PriceTags } from '../shared/HeroLayout';
import { BookArt } from '../shared/ProductArt';
import { INK_PAPER_TEXT } from '../../config/inkjet';
import SummaryPanel from '../shared/SummaryPanel';
import OrderPanel from '../shared/OrderPanel';
import { useFirstOrderOffer } from '../shared/use-first-order';
import ReorderHint from '../shared/ReorderHint';
import { OrderStepBar, OrderStepHeader, useOrderSteps, type OrderStep } from '../shared/OrderSteps';
import type { ProductPageProps } from '../types';
import type { OrderFormValues } from '../../lib/order';
import { INK_HERO, INK_META, INK_QUOTE_INTRO } from './config';
import { DEFAULT_INK_OPTIONS, calculateInkQuote, isAllMono, toPrintOptions, usedPageColors, type InkOptions } from './quote';
import ColorPages, { GRAY_CONFIRM_ERROR, GRAY_CONFIRM_ID } from './ColorPages';
import AllMonoNotice, { ALL_MONO_ERROR, ALL_MONO_ID } from './AllMonoNotice';
import { PRINT_META } from '../print/config';
import { navigate } from '../../lib/nav';
import { readDraft, setMovedFiles, writeDraft } from '../draft-store';
import InkOptionsPanel, { type InkScanState } from './OptionsPanel';

function InkVisual() {
  return (
    <div className="relative mx-auto hidden w-full max-w-[360px] lg:block" aria-hidden="true">
      <div className="absolute inset-x-4 top-4 h-full rotate-[3deg] rounded-2xl border border-brand-100 bg-white/70" />
      <div className="relative overflow-hidden rounded-2xl border border-ink-100 bg-white p-5 shadow-lift">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-[10px] font-bold tracking-[0.22em] text-ink-400">COPYBOX</p>
            <p className="mt-1 text-sm font-extrabold text-ink-900">안료 잉크 견적서</p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-4 gap-1" aria-hidden="true">
          <span className="h-8 rounded-md bg-[#00A3E0]" />
          <span className="h-8 rounded-md bg-[#E5007D]" />
          <span className="h-8 rounded-md bg-[#FFD100]" />
          <span className="h-8 rounded-md bg-ink-900" />
        </div>

        <div className="mt-3 rounded-xl bg-brand-50/70 p-3">
          <div className="flex items-center justify-between text-[13px]">
            <span className="font-semibold text-ink-800">A4 · 혼합 · 단면</span>
            <span className="text-ink-600">자동 판별</span>
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[13px] text-ink-600">
            <span>컬러 4쪽 · 흑백 6쪽</span>
            <span className="num font-semibold text-ink-800">
              {won(HERO_PRINT)}
            </span>
          </div>
        </div>

        <div className="mt-3 flex justify-between text-[13px]">
          <span className="text-ink-600">크리스탈링 제본 (~60장)</span>
          <span className="num font-semibold text-ink-800">{won(HERO_BINDING)}</span>
        </div>

        <div className="mt-4 flex items-end justify-between border-t border-dashed border-ink-200 pt-3">
          <span className="text-xs font-semibold text-ink-400">총 예상 금액</span>
          <span className="num text-xl font-extrabold tracking-tight text-ink-900">
            {won(HERO_PRINT + HERO_BINDING)}
          </span>
        </div>

        <div className="mt-4 flex items-center gap-2 rounded-lg bg-brand-50 px-2.5 py-2 text-[10px] font-medium text-brand-700">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-600" />
          컬러·흑백 쪽수를 자동으로 나눠 계산
        </div>
      </div>
      <div className="absolute -right-3 -top-3 z-10 rotate-3 rounded-xl bg-brand-600 px-3 py-1.5 text-[11px] font-bold text-white shadow-lift">
        컬러 · 혼합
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

/** 안료 잉크 페이지 — 이 메뉴의 설명·계산기·옵션·단가표만 이 안에 있습니다. */
export default function InkProductPage({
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
  const [options, setOptions] = useState<InkOptions>(() => readDraft('ink', DEFAULT_INK_OPTIONS));
  const [bodyFiles, setBodyFiles] = useState<ListedFile[]>([]);
  const [coverFiles, setCoverFiles] = useState<ListedFile[]>([]);
  const file = useMemo(() => summarizeFiles(bodyFiles, coverFiles), [bodyFiles, coverFiles]);
  const bodyCount = sumPages(bodyFiles);
  const steps = useOrderSteps(INK_META.route, STEPS.length, receipt !== null);
  const [reorderSource, setReorderSource] = useState<string | null>(null);
  const [scan, setScan] = useState<InkScanState>({ status: 'idle', done: 0, total: 0 });
  const [scanToken, setScanToken] = useState(0);
  const scannedKey = useRef<string>('');
  // 파일별 색 판별 결과 (같은 파일을 다시 검사하지 않도록)
  const scanCache = useRef(new Map<string, PdfColorScanResult>());
  // 흑백으로 바꾸면 연한 색이 잘 안 보일 수 있는 쪽 · 바뀐 모습을 확인했는지 · 바꿀 수 없는 까닭
  const [faintPages, setFaintPages] = useState<number[]>([]);
  const [grayConfirmed, setGrayConfirmed] = useState(false);
  const [grayIssue, setGrayIssue] = useState<string | null>(null);
  const [grayBusy, setGrayBusy] = useState(false);
  const grayChecked = useRef(new Map<string, string | null>());

  const firstOrder = useFirstOrderOffer(customer, receipt);
  const { record, view } = useMemo(
    () => calculateInkQuote(options, undefined, firstOrder.open),
    [options, firstOrder.open],
  );
  const split = splitCheck({ quote: record, optionStep: 2, current: steps.current, go: steps.go });
  // [혼합]인데 컬러 쪽이 하나도 없으면 A4 흑백으로 안내합니다. [컬러]는 손님이 골랐으니 알려 주기만 합니다.
  const allMono = isAllMono(options);
  const monoBlocked = options.color === 'mixed' && allMono;

  function fixAllMono() {
    if (steps.current !== 2) steps.go(2);
    window.setTimeout(() => document.getElementById(ALL_MONO_ID)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 140);
  }

  const pageColors = usedPageColors(options);
  const viewFiles = useMemo(
    () => bodyFiles.flatMap((item) => (item.raw && item.pages ? [{ raw: item.raw, pages: item.pages }] : [])),
    [bodyFiles],
  );
  const grayUnseen = Boolean(pageColors?.gray.length) && !allMono && !grayConfirmed;

  function fixGrayConfirm() {
    if (steps.current !== 2) steps.go(2);
    window.setTimeout(() => document.getElementById(GRAY_CONFIRM_ID)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 140);
  }

  /** 흑백으로 뽑을 쪽 바꾸기 — 바꿀 수 있는 파일인지 먼저 보고, 확인 체크는 다시 받습니다. */
  async function changeGray(gray: number[]) {
    if (!pageColors) return;
    setGrayIssue(null);
    if (gray.length > pageColors.gray.length) {
      setGrayBusy(true);
      try {
        const { grayProblem } = await import('../../lib/print-file/convert');
        let start = 0;
        for (const item of bodyFiles) {
          const pages = pageColors.color.filter((page) => page > start && page <= start + (item.pages ?? 0)).map((page) => page - start);
          if (pages.length > 0 && item.raw && !grayChecked.current.has(item.id)) {
            grayChecked.current.set(item.id, await grayProblem(new Uint8Array(await item.raw.arrayBuffer()), pages));
          }
          const issue = pages.length > 0 ? grayChecked.current.get(item.id) : null;
          if (issue) {
            setGrayIssue(bodyFiles.length > 1 ? `${item.name}: ${issue}` : issue);
            return;
          }
          start += item.pages ?? 0;
        }
      } catch {
        setGrayIssue('파일을 확인하지 못했어요. 잠시 뒤 다시 눌러 주세요.');
        return;
      } finally {
        setGrayBusy(false);
      }
    }
    setGrayConfirmed(false);
    patch({ pageColors: { ...pageColors, gray } });
  }

  function moveToPrint() {
    writeDraft('print', toPrintOptions(options));
    setMovedFiles({ body: bodyFiles, cover: options.cover === 'none' ? [] : coverFiles });
    navigate(PRINT_META.route);
  }

  const copyright = useCopyrightCheck({
    kind: 'print',
    hasFiles: bodyFiles.length > 0 || (options.cover !== 'none' && coverFiles.length > 0),
    fileStep: 1,
    current: steps.current,
    go: (next) => (monoBlocked && next > 2 ? fixAllMono() : grayUnseen && next > 2 ? fixGrayConfirm() : split.go(next)),
  });

  useEffect(() => {
    // 올린 파일은 화면을 나가면 사라지므로 쪽 번호는 남기지 않습니다.
    writeDraft('ink', { ...options, pageColors: null });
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

  // 본문 PDF 파일들의 페이지별 컬러/흑백 자동 판별 (파일마다 검사해서 합산)
  useEffect(() => {
    if (bodyFiles.length === 0) {
      setScan({ status: 'idle', done: 0, total: 0 });
      scannedKey.current = '';
      patch({ pageColors: null });
      return;
    }
    const key = `${bodyFiles.map((item) => item.id).join(',')}:${scanToken}`;
    if (scannedKey.current === key) return;
    scannedKey.current = key;
    if (scanToken > 0) scanCache.current.clear();
    const unreadable = bodyFiles.filter((item) => item.kind !== 'pdf' || !item.raw);
    let alive = true;
    const total = bodyFiles.reduce((sum, item) => sum + (item.pages ?? 0), 0);
    setScan({ status: 'scanning', done: 0, total });
    // 파일이나 순서가 바뀌면 쪽 번호도 바뀌므로 흑백으로 뽑을 쪽은 다시 고릅니다.
    patch({ pageColors: null });
    setGrayConfirmed(false);
    setGrayIssue(null);
    (async () => {
      let color = 0;
      let mono = 0;
      let done = 0;
      const colorNumbers: number[] = [];
      const faintNumbers: number[] = [];
      for (const item of bodyFiles) {
        if (item.kind !== 'pdf' || !item.raw) continue;
        let result = scanCache.current.get(item.id);
        if (!result) {
          const base = done;
          result = await scanPdfColors(item.raw, (progress) => {
            if (alive) setScan((current) => ({ ...current, done: base + progress.done }));
          });
          scanCache.current.set(item.id, result);
        }
        if (!alive) return;
        const start = done;
        colorNumbers.push(...result.colorPageNumbers.map((page) => start + page));
        faintNumbers.push(...result.faintPageNumbers.map((page) => start + page));
        color += result.colorPages;
        mono += result.monoPages;
        done += result.pages;
      }
      if (!alive) return;
      if (unreadable.length) {
        setScan({
          status: 'error',
          done,
          total,
          message: `PDF가 아닌 파일(${unreadable.map((item) => item.name).join(', ')})은 색을 판별하지 못했어요. [직접 입력]을 체크하고 컬러·흑백 쪽수를 적어 주세요.`,
        });
      } else {
        setScan({ status: 'done', done, total: done });
      }
      const pageColors = unreadable.length ? null : { color: colorNumbers, gray: [] };
      setFaintPages(faintNumbers);
      // 직접 적은 쪽수는 덮어쓰지 않습니다.
      setOptions((current) =>
        current.pagesManual && current.colorPages + current.monoPages > 0
          ? { ...current, pageColors }
          : { ...current, pageColors, colorPages: color, monoPages: mono, pages: Math.max(1, color + mono) },
      );
    })().catch((error: unknown) => {
      if (!alive) return;
      setScan({
        status: 'error',
        done: 0,
        total: 0,
        message: `PDF 색을 자동으로 판별하지 못했어요. [직접 입력]을 체크하고 컬러·흑백 쪽수를 적어 주세요. (${
          error instanceof Error ? error.message : '알 수 없는 오류'
        })`,
      });
    });
    return () => {
      alive = false;
    };
  }, [bodyFiles, scanToken]);

  // 이력에서 '다시 주문'
  useEffect(() => {
    if (!reorder || reorder.order.product !== 'ink') return;
    const order = reorder.order;
    setOptions({
      size: order.paperSize,
      // 흑백만 받던 때의 주문은 혼합으로 열어 A4 흑백 안내가 나오게 합니다.
      color: order.colorMode === 'color' ? 'color' : 'mixed',
      sides: order.sides,
      pages: order.pages,
      // 흑백으로 뽑기로 했던 쪽은 파일을 다시 올려야 고를 수 있어 컬러로 돌려 셉니다.
      colorPages: (order.colorPages ?? 0) + (order.grayPageList?.length ?? 0),
      monoPages: order.colorMode === 'mono' ? order.pages : (order.monoPages ?? 0) - (order.grayPageList?.length ?? 0),
      pageColors: null,
      copies: order.copies,
      binding: order.binding,
      singleVolume: order.singleVolume,
      volumeEnds: order.volumeEnds,
      volumeNote: '',
      pickup: order.pickup,
      packaging: 'none',
      gsFar: false,
      pagesManual: true,
      cover: order.coverColor,
      coverSides: order.coverSides ?? order.sides,
      coverPages: Math.max(1, order.coverPages),
    });
    setBodyFiles([]);
    setCoverFiles([]);
    setReorderSource(order.orderNumber);
    onReorderConsumed();
    scrollTo('quote', 140);
  }, [reorder, onReorderConsumed]);

  const patch = useCallback((next: Partial<InkOptions>) => {
    setOptions((current) => ({ ...current, ...next }));
  }, []);

  /** [직접 입력] 체크를 풀면 파일에서 센(판별한) 쪽수로 돌아갑니다. */
  function changeOptions(next: Partial<InkOptions>) {
    if (next.pagesManual !== false) {
      patch(next);
      return;
    }
    const scanned = bodyFiles.map((item) => scanCache.current.get(item.id));
    patch({
      ...next,
      pages: Math.max(1, bodyCount.pages),
      colorPages: scanned.reduce((sum, row) => sum + (row?.colorPages ?? 0), 0),
      monoPages: scanned.reduce((sum, row) => sum + (row?.monoPages ?? 0), 0),
    });
  }

  const changeGsFar = useCallback((gsFar: boolean) => patch({ gsFar }), [patch]);
  const changePickup = useCallback((pickup: PickupMethod) => patch({ pickup }), [patch]);

  async function handleSubmit(values: OrderFormValues) {
    if (options.color === 'mixed' && options.colorPages + options.monoPages === 0) {
      throw new Error('컬러·흑백 쪽수가 0쪽입니다. PDF를 올리거나 직접 입력으로 쪽수를 확인해 주세요.');
    }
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
    scanCache.current.clear();
    grayChecked.current.clear();
    setOptions(DEFAULT_INK_OPTIONS);
    setReorderSource(null);
    setScan({ status: 'idle', done: 0, total: 0 });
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
      paper={{ name: INK_PAPER_TEXT, sub: '하얀 복사용지', fill: '#FFFFFF' }}
    />
  );

  return (
    <div data-testid="product-page-ink">
      <div className={steps.only(1)}>
        <HeroLayout product="ink" content={INK_HERO} visual={<InkVisual />} onQuote={() => scrollTo('quote')} onViewPrice={onViewPrice} />
      </div>
      {!receipt && (
        <OrderStepHeader steps={STEPS} current={steps.current} onGo={copyright.goStep}>
          {steps.current === 1 ? <PriceTags tags={INK_HERO.priceTags} /> : steps.current === 2 ? art : null}
        </OrderStepHeader>
      )}

      <section id="quote" className={`order-sheet container-page max-lg:pb-6 lg:pt-16 ${steps.only(1, 2, 3)}`}>
        <div className="flex flex-wrap items-end justify-between gap-3 max-lg:hidden">
          <div className="min-w-0">
            <p className="text-xs font-bold tracking-[0.18em] text-brand-600">QUOTE</p>
            <h2 className="mt-2 text-[26px] font-extrabold tracking-tight text-ink-900 sm:text-[32px]">
              안료 잉크 실시간 견적
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-600">{INK_QUOTE_INTRO}</p>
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
                  if (next.length === 0) patch({ pages: 1, colorPages: 0, monoPages: 0, pagesManual: false });
                }}
              />
              <CoverField
                product="ink"
                sides={options.coverSides}
                cover={options.cover}
                paper="plain80"
                onSidesChange={(coverSides) => patch({ coverSides })}
                files={coverFiles}
                onCoverChange={(cover) => patch({ cover })}
                onFilesChange={setCoverFiles}
              />
            </div>
            <div className={steps.only(2)}>
              {/* PC — 고르는 옵션에 맞춰 바뀌는 그림 (폰·태블릿은 파란 머리에) */}
              <div className="mb-4 rounded-3xl bg-brand-600 px-6 py-7 max-lg:hidden">{art}</div>
              <InkOptionsPanel
                value={options}
                quote={record}
                shipping={view.shipping}
                files={!options.pagesManual && bodyCount.complete ? fileRanges(bodyFiles) : []}
                pagesAuto={bodyFiles.length > 0 && bodyCount.complete}
                fileName={file?.name ?? null}
                scan={scan}
                allMono={
                  allMono && (
                    <AllMonoNotice options={options} total={record.total} firstOrderOpen={firstOrder.open} onMove={moveToPrint} />
                  )
                }
                colorPages={
                  scan.status === 'done' && pageColors && pageColors.color.length > 0 && (
                    <ColorPages
                      files={viewFiles}
                      value={pageColors}
                      mono={options.monoPages}
                      faint={faintPages}
                      saving={(INK_PAGE_PRICE.color[options.sides] - INK_PAGE_PRICE.mono[options.sides]) * record.copies}
                      confirmed={grayConfirmed}
                      onConfirm={setGrayConfirmed}
                      onGray={(gray) => void changeGray(gray)}
                      problem={grayIssue}
                      busy={grayBusy}
                    />
                  )
                }
                onRescan={() => {
                  patch({ pagesManual: false });
                  setScanToken((token) => token + 1);
                }}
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
          fileIssue={copyright.issue ?? (monoBlocked
              ? { message: ALL_MONO_ERROR, onFix: fixAllMono }
              : grayUnseen
                ? { message: GRAY_CONFIRM_ERROR, onFix: fixGrayConfirm }
                : split.issue)}
        />
      </div>

      {!receipt && <OrderStepBar steps={STEPS} current={steps.current} title={view.mobileBarTitle} total={record.total} onGo={copyright.goStep} />}
    </div>
  );
}
