import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { UploadedFileMeta } from '../../components/Uploader';
import { EMPTY_GOODS_TEXT, FLYER_REPORT, GOODS_NAME, goodsLeadLabel, fitStyle, goodsPrice, refusedWord, type GoodsSpec, type GoodsText } from '../../config/goods';
import { sourceOf, type CardImage } from '../../lib/card-image';
import type { OrderFormValues } from '../../lib/order';
import { readDraft, writeDraft } from '../draft-store';
import HeroLayout, { type HeroContent } from '../shared/HeroLayout';
import OrderPanel from '../shared/OrderPanel';
import { OrderStepBar, OrderStepHeader, useOrderSteps, type OrderStep } from '../shared/OrderSteps';
import { GoodsArt } from '../shared/ProductArt';
import ReorderHint from '../shared/ReorderHint';
import SummaryPanel from '../shared/SummaryPanel';
import { useCopyrightCheck } from '../shared/copyright-check';
import type { ProductMeta, ProductPageProps } from '../types';
import ContentPanel from './ContentPanel';
import DesignPanel from './DesignPanel';
import { calculateGoodsQuote } from './quote';

const CONTENT_STEP = 2;
const DESIGN_STEP = 3;

function scrollTo(id: string, block: ScrollLogicalPosition, delay = 40) {
  window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block }), delay);
}

type Problem = { message: string; at: string };

/** 봉투·전단지 주문 화면의 틀 — 고르는 옵션(renderOptions)만 상품마다 다릅니다 */
export default function GoodsPage<S extends GoodsSpec>({
  meta,
  hero,
  intro,
  steps: stepNames,
  initial,
  renderOptions,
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
}: ProductPageProps & {
  meta: ProductMeta;
  hero: HeroContent;
  intro: string;
  steps: OrderStep[];
  initial: S;
  renderOptions: (spec: S, onChange: (spec: S) => void) => ReactNode;
}) {
  const kind = initial.type;
  const [spec, setSpec] = useState<S>(() => readDraft(kind, initial));
  const [text, setText] = useState<GoodsText>(() => readDraft(`${kind}-text`, EMPTY_GOODS_TEXT[kind]));
  const [file, setFile] = useState<UploadedFileMeta | null>(null);
  const [picture, setPicture] = useState<CardImage | null>(null);
  const [warned, setWarned] = useState(false);
  const [reorderSource, setReorderSource] = useState<string | null>(null);
  const steps = useOrderSteps(meta.route, stepNames.length, receipt !== null);
  const own = text.make === 'file';
  // 방법을 바꿔도 올린 것은 화면에 남기고, 쓰는 것만 주문에 넣습니다.
  const usedPicture = own ? null : picture;
  const usedFile = own ? file : null;

  const [pictureUrl, setPictureUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!picture) return;
    const url = URL.createObjectURL(picture.file);
    setPictureUrl(url);
    return () => {
      setPictureUrl(null);
      URL.revokeObjectURL(url);
    };
  }, [picture]);

  useEffect(() => writeDraft(kind, spec), [kind, spec]);
  useEffect(() => writeDraft(`${kind}-text`, text), [kind, text]);

  const copyright = useCopyrightCheck({
    kind: 'card',
    hasFiles: usedFile !== null || usedPicture !== null,
    fileStep: own ? CONTENT_STEP : DESIGN_STEP,
    current: steps.current,
    go: steps.go,
  });

  /** 봉투는 종이를 바꾸면 그 종이의 추천 디자인으로 바꿉니다 (적은 글자는 그대로) */
  function changeSpec(next: S) {
    if (next.type === 'envelope' && spec.type === 'envelope') setText((current) => fitStyle(next, current, next.paper !== spec.paper));
    setSpec(next);
  }

  const { record, view } = useMemo(() => calculateGoodsQuote(spec, text), [spec, text]);

  const refused = refusedWord(kind, own ? { industry: text.industry, company: '' } : text);
  const errors = {
    refused: refused ? `‘${refused}’ 업종은 만들어 드리지 못해요. 죄송해요.` : null,
    industry: kind === 'flyer' && !text.industry.trim() ? '업종을 적어 주세요.' : null,
    content: own ? null : kind === 'flyer' ? (text.headline.trim() ? null : '큰 제목을 적어 주세요.') : text.company.trim() ? null : '회사 이름을 적어 주세요.',
    file: own && !file ? '완성된 파일을 올려 주세요.' : null,
    report: spec.type === 'flyer' && !spec.reportAck ? FLYER_REPORT.error : null,
  };
  const problem: Problem | null = errors.refused
    ? { message: errors.refused, at: 'goods-refused-box' }
    : errors.industry
      ? { message: errors.industry, at: 'goods-industry' }
      : errors.content
        ? { message: errors.content, at: kind === 'flyer' ? 'goods-headline' : 'goods-company' }
        : errors.file
          ? { message: errors.file, at: 'goods-file' }
          : errors.report
            ? { message: errors.report, at: 'goods-report' }
            : null;
  /** 받지 않는 업종은 적자마자, 빈칸은 넘어가려 할 때 알립니다 */
  const shown = warned ? errors : { ...errors, industry: null, content: null, file: null, report: null };

  /** 넣을 내용 단계에서 빠진 곳으로 */
  function fix() {
    if (!problem) return;
    setWarned(true);
    if (steps.current !== CONTENT_STEP) steps.go(CONTENT_STEP);
    scrollTo(problem.at, 'center', 140);
  }

  function goStep(next: number) {
    if (problem && next > CONTENT_STEP) {
      fix();
      return;
    }
    // 완성된 파일로 만들 때는 고를 디자인이 없어 건너뜁니다.
    copyright.goStep(own && next === DESIGN_STEP ? (steps.current < DESIGN_STEP ? DESIGN_STEP + 1 : CONTENT_STEP) : next);
  }

  // 이력에서 '다시 주문' — 파일과 신고 확인은 다시 받습니다. 없어진 종류·수량이면 처음 값으로 둡니다.
  useEffect(() => {
    const order = reorder?.order;
    if (!order || order.product !== kind) return;
    const past = order.goods && { ...initial, ...order.goods, ...(kind === 'flyer' ? { reportAck: false } : {}) };
    setSpec(past && goodsPrice(past) ? (past as S) : initial);
    setText(order.goodsText ?? EMPTY_GOODS_TEXT[kind]);
    setFile(null);
    setPicture(null);
    setWarned(false);
    setReorderSource(order.orderNumber);
    onReorderConsumed();
    scrollTo('quote', 'start', 140);
  }, [reorder, onReorderConsumed, kind, initial]);

  const patchText = useCallback((patch: Partial<GoodsText>) => setText((current) => ({ ...current, ...patch })), []);

  async function handleSubmit(values: OrderFormValues) {
    const asFile = (raw: File, role: 'logo' | 'sample') => ({ name: raw.name, size: raw.size, pages: null, raw, role });
    const role = kind === 'envelope' ? 'logo' : 'sample';
    const original = usedPicture ? sourceOf(usedPicture) : undefined;
    await onSubmit(values, {
      quote: record,
      copyrightConfirmed: copyright.confirmed,
      files: [
        ...(usedFile ? [{ name: usedFile.name, size: usedFile.size, pages: usedFile.pages, raw: usedFile.raw, role: 'body' as const }] : []),
        ...(usedPicture ? [asFile(usedPicture.file, role)] : []),
        ...(original ? [asFile(original, role)] : []),
      ],
    });
  }

  function handleReset() {
    onClearReceipt();
    setSpec(initial);
    setText(EMPTY_GOODS_TEXT[kind]);
    setFile(null);
    setPicture(null);
    setWarned(false);
    setReorderSource(null);
    steps.go(1);
    scrollTo('quote', 'start');
  }

  const art = <GoodsArt spec={spec} text={text} />;
  const name = GOODS_NAME[kind];

  return (
    <div data-testid={`product-page-${kind}`}>
      <div className={steps.only(1)}>
        <HeroLayout product={kind} content={hero} visual={<div aria-hidden="true">{art}</div>} onQuote={() => scrollTo('quote', 'start')} onViewPrice={onViewPrice} />
      </div>
      {!receipt && (
        <OrderStepHeader steps={stepNames} current={steps.current} onGo={goStep}>
          {steps.current === 1 ? art : null}
        </OrderStepHeader>
      )}

      <section id="quote" className={`order-sheet container-page max-lg:pb-6 lg:pt-16 ${steps.only(1, 2, 3, 4)}`}>
        <div className="max-lg:hidden">
          <p className="text-xs font-bold tracking-[0.18em] text-brand-600">QUOTE</p>
          <h2 className="mt-2 text-[32px] font-extrabold tracking-tight text-ink-900">{name} 실시간 견적</h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-600">{intro}</p>
        </div>

        {reorderSource && <ReorderHint orderNumber={reorderSource} onDismiss={() => setReorderSource(null)} />}

        <div className="grid items-start gap-4 lg:mt-6 lg:grid-cols-[minmax(0,1fr)_356px]">
          <div className={`flex min-w-0 flex-col gap-4 ${steps.only(1, 2, 3)}`}>
            {/* PC — 고르는 옵션에 맞춰 바뀌는 그림 (폰·태블릿은 파란 머리에) */}
            <div className="rounded-3xl bg-brand-600 px-6 py-7 max-lg:hidden">{art}</div>
            <section className={`card space-y-7 px-4 py-5 md:px-6 md:py-6 ${steps.only(1)}`} aria-label={`${name} 옵션`}>
              {renderOptions(spec, changeSpec)}
            </section>
            <div className={steps.only(CONTENT_STEP)}>
              <ContentPanel
                spec={spec}
                text={text}
                onText={patchText}
                onSpec={(next) => setSpec(next as S)}
                file={file}
                onFile={setFile}
                copyright={own ? copyright.field : null}
                errors={shown}
              />
            </div>
            {!own && (
              <div className={steps.only(DESIGN_STEP)}>
                <DesignPanel spec={spec} text={text} onText={patchText} picture={picture} pictureUrl={pictureUrl} onPicture={setPicture} copyright={copyright.field} />
              </div>
            )}
          </div>
          <div className={`min-w-0 ${steps.only(4)}`}>
            <SummaryPanel view={view} pickup="delivery" file={usedFile} onOrder={() => scrollTo('order', 'start')} onChangePickup={() => undefined} />
            <p className="opt-note mt-3 px-1 lg:hidden">{goodsLeadLabel(kind)}해요.</p>
          </div>
        </div>
      </section>

      <div className={steps.only(5)}>
        <OrderPanel
          view={view}
          pickup="delivery"
          file={usedFile}
          customer={customer}
          receipt={receipt}
          storeMode={storeMode}
          onLoginClick={onLoginClick}
          onSubmit={handleSubmit}
          onReset={handleReset}
          onViewHistory={onViewHistory}
          onPay={onPay}
          payingOrderId={payingOrderId}
          fileIssue={problem ? { message: problem.message, onFix: fix } : copyright.issue}
        />
      </div>

      {!receipt && <OrderStepBar steps={stepNames} current={steps.current} title={view.mobileBarTitle} total={record.total} onGo={goStep} />}
    </div>
  );
}
