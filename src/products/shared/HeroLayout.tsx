import type { ReactNode } from 'react';
import { IconArrowRight, IconCheck, IconFile, IconPrinter, IconStore } from '../../components/Icons';
import type { ProductKind } from '../../config/pricing';

export interface HeroTitleLine {
  text?: string;
  lead?: string;
  /** 노란 형광펜 강조 */
  highlight?: string;
  tail?: string;
}

export interface HeroStep {
  no: string;
  title: string;
  body: string;
}

export interface HeroContent {
  eyebrow: string;
  titleLines: HeroTitleLine[];
  description: string;
  chips: string[];
  steps: HeroStep[];
  priceTags: { label: string; value: string; note: string }[];
  /** 배경 강조색 — 상품마다 다르게 */
  accent: 'brand' | 'sun';
}

const STEP_ICONS = [<IconFile className="h-5 w-5" />, <IconPrinter className="h-5 w-5" />, <IconStore className="h-5 w-5" />];

/** 상품 소개 첫 화면 — 문구·그림은 상품 모듈이 각자 넘깁니다. 폰·태블릿은 제목과 단가만 짧게 보여 줍니다. */
export default function HeroLayout({
  product,
  content,
  visual,
  onQuote,
  onViewPrice,
}: {
  product: ProductKind;
  content: HeroContent;
  visual: ReactNode;
  onQuote: () => void;
  onViewPrice: () => void;
}) {
  return (
    <section id="top" data-testid={`product-hero-${product}`} className="relative">
      <div className="relative overflow-hidden bg-brand-600 text-white">
        <div
          className={`pointer-events-none absolute -right-28 -top-28 h-[420px] w-[420px] rounded-full ${
            content.accent === 'sun' ? 'bg-sun/15' : 'bg-white/[0.07]'
          }`}
          aria-hidden="true"
        />
        <div className="container-page relative py-5 lg:pb-28 lg:pt-16">
          <div className="grid items-center gap-12 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-10">
            <div className="min-w-0">
              <p className="inline-flex items-center gap-2 rounded-full bg-sun max-lg:hidden px-3 py-1 text-xs font-bold text-ink-900">
                {content.eyebrow}
              </p>

              <h1
                data-testid="product-hero-title"
                className="text-balance text-[24px] font-black leading-[1.2] tracking-[-0.035em] text-white lg:mt-5 lg:text-[54px] lg:leading-[1.15]"
              >
                {content.titleLines.map((line, index) => (
                  <span key={index} className="block">
                    {line.text ?? (
                      <>
                        {line.lead}
                        <span className="text-sun">{line.highlight}</span>
                        {line.tail}
                      </>
                    )}
                  </span>
                ))}
              </h1>

              <p className="mt-5 max-w-lg text-base leading-relaxed text-brand-100 max-lg:hidden">{content.description}</p>

              <div className="mt-7 flex flex-wrap items-center gap-2.5 max-lg:hidden">
                <button type="button" onClick={onQuote} className="btn-sun" data-testid="hero-quote-cta">
                  바로 견적 내기
                  <IconArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={onViewPrice}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-white/15 px-5 py-3.5 text-[15px] font-semibold text-white transition hover:bg-white/25 active:scale-[0.99]"
                  data-testid="hero-price-cta"
                >
                  단가표 보기
                </button>
              </div>

              <ul className="mt-7 flex flex-wrap gap-x-4 gap-y-2 max-lg:hidden">
                {content.chips.map((chip) => (
                  <li key={chip} className="flex items-center gap-1.5 text-[13px] font-medium text-white/90">
                    <span className="grid h-4 w-4 shrink-0 place-items-center rounded-full bg-white/15 text-sun">
                      <IconCheck className="h-3 w-3" />
                    </span>
                    {chip}
                  </li>
                ))}
              </ul>

              <dl className="mt-3.5 grid max-w-md grid-cols-3 lg:mt-7 gap-2">
                {content.priceTags.map((tag) => (
                  <div key={tag.label} className="min-w-0 rounded-xl bg-white/10 px-2.5 py-2 ring-1 ring-inset ring-white/15">
                    <dt className="truncate text-[11px] font-semibold text-brand-100">{tag.label}</dt>
                    <dd className="num mt-0.5 truncate text-[16px] font-black text-white">{tag.value}</dd>
                    <dd className="truncate text-[10px] text-brand-200">{tag.note}</dd>
                  </div>
                ))}
              </dl>
            </div>

            {visual}
          </div>
        </div>
      </div>

      <div className="container-page relative -mt-14 pb-12 max-lg:hidden">
        <div className="grid gap-3 sm:grid-cols-3">
          {content.steps.map((step, index) => (
            <div key={step.no} className="flex items-start gap-3 rounded-2xl bg-white p-4 shadow-lift">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600">
                {STEP_ICONS[index]}
              </span>
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-[14px] font-bold text-ink-900">
                  <span className="grid h-5 min-w-5 place-items-center rounded-full bg-brand-600 px-1 text-[10px] font-bold text-white">
                    {index + 1}
                  </span>
                  {step.title}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-ink-600">{step.body}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
