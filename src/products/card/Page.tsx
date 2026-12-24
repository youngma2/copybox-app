import { useCallback, useEffect, useMemo, useState } from 'react';
import { won } from '../../lib/format';
import { CARD_DUMMY, CARD_PAPER_OPTIONS, CARD_PROOF, cardPrintOption, cardSizeOption, cardUnitPrice } from '../../config/business-card';
import type { OrderFormValues } from '../../lib/order';
import type { CardProofLog } from '../../lib/storage/types';
import Uploader, { type UploadedFileMeta } from '../../components/Uploader';
import { IconShield } from '../../components/Icons';
import HeroLayout from '../shared/HeroLayout';
import SummaryPanel from '../shared/SummaryPanel';
import OrderPanel from '../shared/OrderPanel';
import ReorderHint from '../shared/ReorderHint';
import { OrderStepBar, OrderStepHeader, useOrderSteps, type OrderStep } from '../shared/OrderSteps';
import type { ProductPageProps } from '../types';
import { CARD_HERO, CARD_META, CARD_QUOTE_INTRO } from './config';
import { DEFAULT_CARD_OPTIONS, calculateCardQuote, type CardOptions } from './quote';
import { readDraft, writeDraft } from '../draft-store';
import CardOptionsPanel from './OptionsPanel';
import AiProofFields, { type AiAttachment } from './AiProofFields';
import { proofShortLabel } from '../../lib/reorder';
import { useCopyrightCheck } from '../shared/copyright-check';
import { AI_PROOF, AI_CREDIT_NOTICE } from '../../config/ai-proof';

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

/** 폰·태블릿에서 한 단계씩 넘기는 순서 */
const STEPS: OrderStep[] = [
  { short: '종이·수량', title: '종이와 수량을 골라 주세요' },
  { short: '넣을 내용', title: '명함에 넣을 내용을 적어 주세요' },
  { short: '시안', title: '시안을 어떻게 만들까요?' },
  { short: '금액', title: '금액을 확인해 주세요' },
  { short: '주문', title: '주문 정보를 적어 주세요' },
];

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
  const [options, setOptions] = useState<CardOptions>(() => readDraft('card', DEFAULT_CARD_OPTIONS));
  const [file, setFile] = useState<UploadedFileMeta | null>(null);
  const steps = useOrderSteps(CARD_META.route, STEPS.length, receipt !== null);
  const [reorderSource, setReorderSource] = useState<string | null>(null);
  // 명함 재주문 — 매장이 보관 중인 지난 시안
  const [reuse, setReuse] = useState<{ orderId: string; orderNumber: string; proof: CardProofLog } | null>(null);
  const [useLastProof, setUseLastProof] = useState(true);
  // AI 시안 — 로고·기존 명함 사진 (주문할 때 함께 올림)
  const [aiFiles, setAiFiles] = useState<AiAttachment[]>([]);
  // 새 주문을 시작하면 만들던 로고도 처음부터
  const [formNo, setFormNo] = useState(0);
  const proofSource = AI_PROOF.enabled ? options.info.proofSource ?? AI_PROOF.defaultSource : 'designer';
  const aiMode = options.info.aiMode ?? 'auto';

  const copyright = useCopyrightCheck({
    kind: 'card',
    hasFiles: file !== null || (proofSource === 'ai' && aiFiles.length > 0),
    fileStep: 3,
    current: steps.current,
    go: steps.go,
  });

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
      info: { ...DEFAULT_CARD_OPTIONS.info, ...(order.cardInfo ?? {}) },
      english: Boolean(order.cardInfo?.englishName?.trim()),
    });
    setFile(null);
    setReorderSource(order.orderNumber);
    setReuse(reorder.proof ? { orderId: order.id, orderNumber: order.orderNumber, proof: reorder.proof } : null);
    setUseLastProof(true);
    onReorderConsumed();
    scrollTo('quote', 140);
  }, [reorder, onReorderConsumed]);

  const patch = useCallback((next: Partial<CardOptions>) => {
    setOptions((current) => ({ ...current, ...next }));
  }, []);

  // 명함은 인쇄소 직배송만 가능합니다 (방문 수령 없음).
  const noopPickup = useCallback(() => undefined, []);

  async function handleSubmit(values: OrderFormValues) {
    await onSubmit(values, {
      quote: record,
      copyrightConfirmed: copyright.confirmed,
      files: [
        ...(file ? [{ name: file.name, size: file.size, pages: file.pages, raw: file.raw, role: 'body' as const }] : []),
        ...(proofSource === 'ai'
          ? // 바꾼 그림이 먼저, 원본이 다음 — 시안 PC는 첫 번째 그림을 씁니다.
            aiFiles.flatMap((row) =>
              [row.file, ...(row.original ? [row.original] : [])].map((raw) => ({ name: raw.name, size: raw.size, pages: null, raw, role: row.role })),
            )
          : []),
      ],
      reorderOf: reuse && useLastProof ? reuse.orderId : null,
    });
  }

  function handleReset() {
    onClearReceipt();
    setFile(null);
    setAiFiles([]);
    setFormNo((current) => current + 1);
    setOptions(DEFAULT_CARD_OPTIONS);
    setReorderSource(null);
    setReuse(null);
    steps.go(1);
    scrollTo('quote', 40);
  }

  return (
    <div data-testid="product-page-card">
      <div className={steps.only(1)}>
        <HeroLayout product="card" content={CARD_HERO} visual={<CardVisual />} onQuote={() => scrollTo('quote')} onViewPrice={onViewPrice} />
      </div>
      {!receipt && <OrderStepHeader steps={STEPS} current={steps.current} onGo={copyright.goStep} />}

      <section className={`container-page pt-3 ${steps.only(3)}`}>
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
              <p className="mt-0.5 break-words text-[11px] leading-relaxed text-ink-600 max-lg:hidden">
                AI가 만든 시안을 메일로 보내 드리면 → 고객 [시안 확정(OK)] → 인쇄·재단. 시안 확인 전에는 인쇄가 시작되지 않습니다.
              </p>
              <p className="mt-1 break-words text-[11px] font-semibold text-amber-800">
                {proofSource === 'ai' ? `※ ${AI_CREDIT_NOTICE}` : CARD_PROOF.revisionNotice}
              </p>
            </div>
          </div>
        </div>
      </section>

      <section id="quote" className={`container-page pt-3 max-lg:pb-6 lg:pt-16 ${steps.only(1, 2, 3, 4)}`}>
        <div className="flex flex-wrap items-end justify-between gap-3 max-lg:hidden">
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
        {reuse && (
          <LastProofChoice
            orderNumber={reuse.orderNumber}
            proof={reuse.proof}
            checked={useLastProof}
            onChange={setUseLastProof}
          />
        )}

        <div className="grid items-start gap-4 max-lg:mt-3 lg:mt-6 lg:grid-cols-[minmax(0,1fr)_356px]">
          <div className={`flex min-w-0 flex-col gap-4 ${steps.only(1, 2, 3)}`}>
            <div className={steps.only(3)}>
              <Uploader variant="card" file={file} pages={options.units} onFileChange={setFile} onPagesChange={() => undefined} footer={copyright.field} />
            </div>
            <div className={steps.only(1, 2)}>
              <CardOptionsPanel value={options} onChange={patch} mobilePart={steps.current === 2 ? 'info' : 'spec'} />
            </div>
            <div className={`max-lg:order-first ${steps.only(3)}`}>
              <AiProofFields
                key={formNo}
                source={proofSource}
                mode={aiMode}
                manualRequest={options.info.manualRequest ?? ''}
                businessName={options.info.company || options.info.name}
                industry={options.info.industry}
                attachments={aiFiles}
                onChange={(next) => patch({ info: { ...options.info, ...next } })}
                onAttachmentsChange={setAiFiles}
              />
            </div>
          </div>
          <div className={`min-w-0 ${steps.only(4)}`}>
            <SummaryPanel view={view} pickup="delivery" file={file} onOrder={() => scrollTo('order')} onChangePickup={noopPickup} />
          </div>
        </div>
      </section>

      <div className={steps.only(5)}>
        <OrderPanel
          view={view}
          pickup="delivery"
          file={file}
          customer={customer}
          receipt={receipt}
          storeMode={storeMode}
          onLoginClick={onLoginClick}
          onSubmit={handleSubmit}
          onReset={handleReset}
          onViewHistory={onViewHistory}
          onPay={onPay}
          payingOrderId={payingOrderId}
          fileIssue={copyright.issue}
        />
      </div>

      {!receipt && <OrderStepBar steps={STEPS} current={steps.current} title={view.mobileBarTitle} total={record.total} onGo={copyright.goStep} />}
    </div>
  );
}

/** 명함 재주문 — 매장에 보관된 지난 시안을 그대로 쓸지 고릅니다. */
function LastProofChoice({
  orderNumber,
  proof,
  checked,
  onChange,
}: {
  orderNumber: string;
  proof: CardProofLog;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  const isImage = proof.proofFileType === 'image' || /^data:image\//.test(proof.proofUrl ?? '');
  return (
    <div data-testid="card-last-proof" className="mt-3 flex flex-wrap items-start gap-3 rounded-xl border border-brand-200 bg-white px-3.5 py-3 shadow-card">
      {isImage && proof.proofUrl ? (
        <img src={proof.proofUrl} alt={`지난 시안 v${proof.version ?? ''}`} className="h-16 w-28 shrink-0 rounded-lg border border-ink-100 object-contain" />
      ) : (
        <span className="grid h-16 w-28 shrink-0 place-items-center rounded-lg border border-ink-100 bg-ink-50 text-[10px] text-ink-500">시안 파일</span>
      )}
      <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5 text-[12px] leading-relaxed text-ink-700">
        <input
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
          data-testid="card-use-last-proof"
          className="mt-0.5 h-4 w-4 shrink-0 rounded border-ink-200 text-brand-600 focus:ring-brand-500"
        />
        <span className="min-w-0">
          <strong className="font-semibold text-ink-900">
            지난번 확정 시안(접수번호 <span className="num">{orderNumber}</span>, {proofShortLabel(proof)})과 같게 만들어 주세요
          </strong>
          <span className="mt-0.5 block text-[11px] text-ink-500">
            매장이 보관된 시안과 같은지 비교해 확인한 뒤 보내 드려요. 연락처·직함 등 바뀐 부분은 요청 사항에 적어 주세요.
            인쇄 전에 시안을 한 번 더 확인(OK)해 주셔야 하고, 시안은 새로 {AI_PROOF.credits}번까지 받을 수 있어요.
          </span>
        </span>
      </label>
    </div>
  );
}
