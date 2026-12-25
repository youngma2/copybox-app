import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { won } from '../../lib/format';
import { CARD_DUMMY, CARD_PAPER_OPTIONS, CARD_PROOF, cardPrintOption, cardSizeOption, cardUnitPrice, type CardFileUse } from '../../config/business-card';
import type { OrderFormValues } from '../../lib/order';
import type { CardProofLog } from '../../lib/storage/types';
import type { UploadedFileMeta } from '../../components/Uploader';
import { IconShield } from '../../components/Icons';
import HeroLayout from '../shared/HeroLayout';
import { CardArt } from '../shared/ProductArt';
import SummaryPanel from '../shared/SummaryPanel';
import OrderPanel from '../shared/OrderPanel';
import ReorderHint from '../shared/ReorderHint';
import { OrderStepBar, OrderStepHeader, useOrderSteps, type OrderStep } from '../shared/OrderSteps';
import type { ProductPageProps } from '../types';
import { CARD_HERO, CARD_META, CARD_QUOTE_INTRO } from './config';
import { DEFAULT_CARD_OPTIONS, calculateCardQuote, cardOrderOptions, type CardOptions } from './quote';
import { readDraft, writeDraft } from '../draft-store';
import CardOptionsPanel from './OptionsPanel';
import CardBackPicker from './CardBackPicker';
import AiProofFields, { type AiAttachment } from './AiProofFields';
import MakeChoice from './MakeChoice';
import RefuseNote from './RefuseNote';
import LicensePick from './LicensePick';
import { useLicenseCheck } from './license-check';
import { LICENSE_VERSION, licenseRow, licenseTrade, type LicenseTrade } from '../../config/license';
import { useCardDesign } from './design/useCardDesign';
import { DESIGN_ERROR } from '../../config/card-design';
import type { CardDesign } from '../../lib/card-design';
import OwnFileFields, { FILE_USE_ERROR } from './OwnFileFields';
import { proofShortLabel } from '../../lib/reorder';
import { cardBackFile, loadBackLogo } from '../../lib/card-back';
import { clearAiUses } from '../../lib/ai-uses';
import { refusedCard } from '../../config/refuse';
import { countOrdered, countPlates, templateKey } from '../../lib/logo-rank';
import { sourceOf, whiteMissing } from '../../lib/card-image';
import { cardBackPrice } from '../../config/card-back';
import { useCopyrightCheck } from '../shared/copyright-check';
import { AI_PROOF, AI_CREDIT_NOTICE, type CardMake } from '../../config/ai-proof';

/** 글꼴 도구가 커서 AI로 만들 때는 받지 않습니다 */
const DesignFields = lazy(() => import('./design/DesignFields'));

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
  { short: '종이·수량', title: '만드는 방법과 종이를 골라 주세요' },
  { short: '넣을 내용', title: '명함에 넣을 내용을 적어 주세요' },
  { short: '디자인', title: '명함 디자인을 정해 주세요' },
  { short: '금액', title: '금액을 확인해 주세요' },
  { short: '주문', title: '주문 정보를 적어 주세요' },
];

function scrollTo(sectionId: string, delay = 40) {
  window.setTimeout(() => {
    document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, delay);
}

const madeOf = (design: CardDesign): CardMake => (design.made === 'template' ? 'template' : 'draw');

const WHITE_ERROR = '로고 안쪽 흰색을 비울지 골라 주세요.';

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
  const make: CardMake = AI_PROOF.enabled ? options.info.make ?? 'ai' : 'ai';
  // 완성된 파일은 [직접 제작]에서만 씁니다. 방식을 바꿔도 올린 파일·사진은 지우지 않고, 쓰는 것만 주문에 넣습니다.
  const ownFile = AI_PROOF.enabled && make !== 'draw' ? null : file;
  const [fileUse, setFileUse] = useState<CardFileUse | null>(null);
  const [useWarned, setUseWarned] = useState(false);
  /** 손님이 직접 만드는 주문 — 직접 제작·템플릿 */
  const designing = make !== 'ai' && !ownFile;
  const license = useLicenseCheck({
    info: options.info,
    onChange: (next) => setOptions((now) => ({ ...now, info: { ...now.info, license: next } })),
    current: steps.current,
    go: steps.go,
  });
  const logoPicture = aiFiles.find((row) => row.role === 'logo') ?? null;
  /** 명함에 넣을 글자 — 등록번호는 필요한 업종일 때만 */
  const textInfo = useMemo(
    () => ({ ...options.info, license: license.trade ? { trade: license.trade, number: options.info.license?.number ?? '' } : undefined }),
    [options.info, license.trade],
  );
  // 방법을 바꿔 봐도 각각 만들던 것이 남게 따로 둡니다.
  const written = { info: textInfo, english: options.english, size: options.size, paper: options.paper, double: options.print === 'double4', logoFile: logoPicture?.file ?? null };
  const drawn = useCardDesign({ draft: 'card-design', ...written });
  const templated = useCardDesign({ draft: 'card-template', ...written });
  const card = make === 'template' ? templated : drawn;
  const [designWarned, setDesignWarned] = useState(false);
  const usedAiFiles = AI_PROOF.enabled && !ownFile ? aiFiles.filter((row) => row.role === 'logo' || (AI_PROOF.cardPhoto && make === 'ai')) : [];
  /** 로고 안쪽 흰색을 비울지 아직 안 고름 */
  const whiteOpen = usedAiFiles.some(whiteMissing);
  const [whiteWarned, setWhiteWarned] = useState(false);
  const hasPhoto = usedAiFiles.some((row) => row.role === 'sample');

  const copyright = useCopyrightCheck({
    kind: 'card',
    hasFiles: ownFile !== null || usedAiFiles.length > 0 || (designing && card.design !== null),
    fileStep: ownFile ? 2 : 3,
    current: steps.current,
    go: steps.go,
  });

  const { record, view } = useMemo(() => {
    const { trade, checked } = license;
    const signed = trade
      ? { trade, number: options.info.license?.number.trim() ?? '', ...(checked ? { agreedAt: new Date().toISOString(), version: LICENSE_VERSION } : {}) }
      : undefined;
    return calculateCardQuote(cardOrderOptions(options, ownFile && fileUse, hasPhoto, designing ? card.design : undefined, signed));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options, ownFile, fileUse, hasPhoto, designing, card.design, license.trade, license.checked]);
  const proofSource = record.cardInfo.proofSource;
  const useMissing = ownFile !== null && fileUse === null;

  function pickFile(next: UploadedFileMeta | null) {
    setFile(next);
    if (next) return;
    setFileUse(null);
    setUseWarned(false);
  }

  /** 올린 파일로 무엇을 할지 고르는 칸으로 */
  function fixUse() {
    setUseWarned(true);
    if (steps.current !== 2) steps.go(2);
    window.setTimeout(() => document.getElementById('card-file-use')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 140);
  }

  /** 명함에 넣을 내용 칸으로 */
  function fillIn() {
    if (steps.current !== 2) steps.go(2);
    window.setTimeout(() => document.getElementById('card-info-name')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 140);
  }

  /** 꾸미던 명함으로 */
  function fixDesign() {
    setDesignWarned(true);
    if (steps.current !== 3) steps.go(3);
    window.setTimeout(() => document.getElementById('card-design')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 140);
  }

  /** 로고 안쪽 흰색 고르는 칸으로 */
  function fixWhite() {
    setWhiteWarned(true);
    if (steps.current !== 3) steps.go(3);
    window.setTimeout(() => document.getElementById('card-logo-white')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 140);
  }

  /** 처음 화면에서 등록번호가 필요한 업종 고르기 — 업종 칸도 같이 채웁니다. 다시 누르면 풀립니다. */
  function pickLicense(next: LicenseTrade | null) {
    setOptions((now) => {
      const { industry, license: last } = now.info;
      const replace = !industry.trim() || licenseTrade(industry, '') !== null;
      return {
        ...now,
        info: { ...now.info, industry: replace ? licenseRow(next ?? undefined)?.label ?? '' : industry, license: { trade: next ?? undefined, number: last?.number ?? '' } },
      };
    });
  }

  /** 단계 이동 — 완성된 파일로 만들 때는 시안에 쓸 것(3단계)이 없어 건너뜁니다. */
  function goStep(next: number) {
    if (useMissing && steps.current === 2 && next > 2) fixUse();
    else if (license.blocks(next)) license.fix();
    else if (designing && !card.done && steps.current === 3 && next > 3) fixDesign();
    else if (whiteOpen && steps.current === 3 && next > 3) fixWhite();
    else if (ownFile && next === 3) copyright.goStep(steps.current < 3 ? 4 : 2);
    else copyright.goStep(next);
  }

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
      // 파일은 다시 올려야 하므로 지난 주문의 파일 쓰임·사진 답은 가져오지 않습니다.
      // 추천 뒷면은 그때 로고로 그린 것이라 이어 쓰지 않습니다(지난번 시안에 이미 들어 있음).
      info: { ...DEFAULT_CARD_OPTIONS.info, ...(order.cardInfo ?? {}), proofSource: undefined, fileUse: undefined, photoBase: undefined, design: undefined, backDesign: undefined, license: order.cardInfo?.license && { trade: order.cardInfo.license.trade, number: order.cardInfo.license.number }, aiMode: undefined, make: order.cardInfo?.design ? madeOf(order.cardInfo.design) : undefined },
      english: Boolean(order.cardInfo?.englishName?.trim()),
    });
    pickFile(null);
    const design = order.cardInfo?.design;
    drawn.reset(design && madeOf(design) === 'draw' ? design : undefined);
    templated.reset(design && madeOf(design) === 'template' ? design : undefined);
    setReorderSource(order.orderNumber);
    setReuse(reorder.proof ? { orderId: order.id, orderNumber: order.orderNumber, proof: reorder.proof } : null);
    setUseLastProof(true);
    onReorderConsumed();
    scrollTo('quote', 140);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reorder, onReorderConsumed]);

  const patch = useCallback((next: Partial<CardOptions>) => {
    setOptions((current) => ({ ...current, ...next }));
  }, []);

  // 명함은 인쇄소 직배송만 가능합니다 (방문 수령 없음).
  const noopPickup = useCallback(() => undefined, []);

  // 추천 뒷면 — 넣으면 양면, 빼면 단면. 인쇄 면을 손으로 바꾸면 추천 뒷면은 빠집니다.
  const back = make === 'ai' && !ownFile && options.print === 'double4' ? options.info.backDesign ?? null : null;
  const refused = refusedCard(options.info.industry, options.info.company);
  const logoFile = aiFiles.find((row) => row.role === 'logo')?.file ?? null;
  const backShape = { size: cardSizeOption(options.size), portrait: false };
  const patchOptions = useCallback((next: Partial<CardOptions>) => {
    setOptions((current) => ({
      ...current,
      ...next,
      ...(next.print ? { info: { ...current.info, ...next.info, backDesign: undefined } } : {}),
    }));
  }, []);

  // 추천 뒷면은 [AI로 만들기]에만 있습니다. 다른 방식으로 바꾸면 더해진 금액도 같이 되돌립니다.
  function changeMake(next: CardMake) {
    const drop = next !== 'ai' && back !== null;
    patch({ ...(drop ? { print: 'single4' as const } : {}), info: { ...options.info, make: next, ...(drop ? { backDesign: undefined } : {}) } });
  }

  async function backFiles() {
    if (!back) return [];
    const logo = await loadBackLogo(logoFile, options.info.company, options.info.industry);
    if (!logo) throw new Error('뒷면에 넣을 로고를 열지 못했어요. 로고를 다시 넣거나 단면으로 바꿔 주세요.');
    const picture = await cardBackFile(back, logo, backShape);
    return [{ name: picture.name, size: picture.size, pages: null, raw: picture, role: 'back' as const }];
  }

  /** 꾸민 명함을 인쇄용 PDF로 — 손님 기기 안에서 만듭니다 */
  async function designFile() {
    if (!designing || !card.design) return [];
    const { designPdf } = await import('../../lib/card-pdf');
    const blob = await designPdf(card.design, options.print === 'double4' ? ['front', 'back'] : ['front'], card.logo);
    const raw = new File([blob], '직접꾸민명함.pdf', { type: 'application/pdf' });
    return [{ name: raw.name, size: raw.size, pages: null, raw, role: 'body' as const }];
  }

  async function handleSubmit(values: OrderFormValues) {
    const made = await designFile();
    await onSubmit(values, {
      quote: record,
      copyrightConfirmed: copyright.confirmed,
      files: [
        ...made,
        ...(ownFile ? [{ name: ownFile.name, size: ownFile.size, pages: ownFile.pages, raw: ownFile.raw, role: 'body' as const }] : []),
        // 바꾼 그림이 먼저, 원본이 다음 — 시안 PC는 첫 번째 그림을 씁니다.
        ...usedAiFiles.flatMap((row) =>
          [row.file, sourceOf(row)].flatMap((raw) => (raw ? [{ name: raw.name, size: raw.size, pages: null, raw, role: row.role }] : [])),
        ),
        ...(await backFiles()),
      ],
      reorderOf: reuse && useLastProof ? reuse.orderId : null,
    });
    countOrdered(usedAiFiles.map((row) => row.file));
    if (designing && card.design?.made === 'template') countPlates('ordered', [templateKey(card.design.template)]);
    clearAiUses();
  }

  function handleReset() {
    onClearReceipt();
    pickFile(null);
    setAiFiles([]);
    drawn.reset();
    templated.reset();
    setDesignWarned(false);
    setWhiteWarned(false);
    setFormNo((current) => current + 1);
    setOptions(DEFAULT_CARD_OPTIONS);
    setReorderSource(null);
    setReuse(null);
    steps.go(1);
    scrollTo('quote', 40);
  }

  const art = <CardArt size={options.size} paper={options.paper} print={options.print} />;

  return (
    <div data-testid="product-page-card">
      <div className={steps.only(1)}>
        <HeroLayout product="card" content={CARD_HERO} visual={<CardVisual />} onQuote={() => scrollTo('quote')} onViewPrice={onViewPrice} />
      </div>
      {!receipt && (
        <OrderStepHeader steps={STEPS} current={steps.current} onGo={goStep}>
          {steps.current === 1 ? art : null}
        </OrderStepHeader>
      )}

      <section className={`container-page pt-1 lg:pt-3 ${designing ? 'max-lg:hidden' : ''} ${steps.only(3)}`}>
        <div
          data-testid="card-proof-banner"
          className="rounded-2xl border border-amber-200 bg-amber-50/70 px-4 py-4 shadow-card sm:px-5"
        >
          <div className="flex min-w-0 items-start gap-3">
            <div className="min-w-0">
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

      <section id="quote" className={`order-sheet container-page max-lg:pb-6 lg:pt-16 ${steps.only(1, 2, 3, 4)}`}>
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

        <div className="grid items-start gap-4 lg:mt-6 lg:grid-cols-[minmax(0,1fr)_356px]">
          <div className={`flex min-w-0 flex-col gap-4 ${steps.only(1, 2, 3)}`}>
            <div className={steps.only(1)}>
              <MakeChoice make={make} onChange={changeMake} />
              <div className="mt-4 grid gap-4">
                <LicensePick value={license.trade} onChange={pickLicense} />
                <RefuseNote />
              </div>
            </div>
            {(make === 'draw' || !AI_PROOF.enabled) && (
              <div className={steps.only(2)}>
                <OwnFileFields
                  file={file}
                  onFileChange={pickFile}
                  use={fileUse}
                  onUseChange={setFileUse}
                  warned={useWarned}
                  copyright={copyright.field}
                />
              </div>
            )}
            {/* PC — 고르는 옵션에 맞춰 바뀌는 그림 (폰·태블릿은 파란 머리에) */}
            <div className="rounded-3xl bg-brand-600 px-6 py-7 max-lg:hidden">{art}</div>
            <div className={ownFile && fileUse !== 'edit' ? steps.only(1) : steps.only(1, 2)}>
              <CardOptionsPanel
                value={options}
                onChange={patchOptions}
                mobilePart={steps.current === 2 ? 'info' : 'spec'}
                infoFor={designing ? (make === 'template' ? 'template' : 'make') : !ownFile ? 'design' : fileUse === 'edit' ? 'edit' : 'none'}
              />
            </div>
            {license.field && <div className={steps.only(2)}>{license.field}</div>}
            {designing && (
              <div className={steps.only(3)}>
                <Suspense fallback={<p className="card px-5 py-10 text-center text-[13px] text-ink-600">불러오는 중이에요…</p>}>
                  <DesignFields
                    key={`${make}-${formNo}`}
                    card={card}
                    gallery={make === 'template'}
                    onFillIn={fillIn}
                    size={options.size}
                    double={options.print === 'double4'}
                    backPrice={cardBackPrice(options.paper, options.units)}
                    onDouble={() => patch({ print: 'double4' })}
                    businessName={options.info.company || options.info.name}
                    industry={options.info.industry}
                    logoPicture={logoPicture}
                    onLogoChange={(picture) => setAiFiles((rows) => [...rows.filter((row) => row.role !== 'logo'), ...(picture ? [{ role: 'logo' as const, ...picture }] : [])])}
                    warned={designWarned}
                    whiteError={whiteWarned && whiteOpen ? WHITE_ERROR : null}
                    copyright={card.design && copyright.field}
                  />
                </Suspense>
              </div>
            )}
            {!ownFile && !designing && (
              <div className={`grid gap-4 ${steps.only(3)}`}>
                <AiProofFields
                  key={formNo}
                  photoBase={options.info.photoBase}
                  businessName={options.info.company || options.info.name}
                  industry={options.info.industry}
                  mood={options.info.mood}
                  attachments={aiFiles}
                  whiteError={whiteWarned && whiteOpen ? WHITE_ERROR : null}
                  copyright={copyright.field}
                  onChange={(next) => setOptions((current) => ({ ...current, info: { ...current.info, ...next } }))}
                  onAttachmentsChange={setAiFiles}
                />
                {(options.print === 'single4' || back) && !(reuse && useLastProof) && (
                  <CardBackPicker
                    key={`back-${formNo}`}
                    {...backShape}
                    logoFile={logoFile}
                    company={options.info.company}
                    industry={options.info.industry}
                    price={cardBackPrice(options.paper, options.units)}
                    value={back}
                    onChange={(next) => patch({ print: next ? 'double4' : 'single4', info: { ...options.info, backDesign: next ?? undefined } })}
                  />
                )}
              </div>
            )}
          </div>
          <div className={`min-w-0 ${steps.only(4)}`}>
            <SummaryPanel view={view} pickup="delivery" file={ownFile} onOrder={() => scrollTo('order')} onChangePickup={noopPickup} />
          </div>
        </div>
      </section>

      <div className={steps.only(5)}>
        {refused && !receipt && (
          <div className="container-page mb-4">
            <RefuseNote found={refused} />
          </div>
        )}
        <OrderPanel
          view={view}
          pickup="delivery"
          file={ownFile}
          customer={customer}
          receipt={receipt}
          storeMode={storeMode}
          onLoginClick={onLoginClick}
          onSubmit={handleSubmit}
          onReset={handleReset}
          onViewHistory={onViewHistory}
          onPay={onPay}
          payingOrderId={payingOrderId}
          fileIssue={
            useMissing
              ? { message: FILE_USE_ERROR, onFix: fixUse }
              : license.issue ??
                (designing && !card.done
                  ? { message: make === 'template' ? '템플릿을 골라 명함을 완성해 주세요.' : DESIGN_ERROR, onFix: fixDesign }
                  : whiteOpen
                    ? { message: WHITE_ERROR, onFix: fixWhite }
                    : copyright.issue)
          }
        />
      </div>

      {!receipt && <OrderStepBar steps={STEPS} current={steps.current} title={view.mobileBarTitle} total={record.total} onGo={goStep} />}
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
