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

/** 상품 소개 첫 화면 — 문구·그림은 상품 모듈이 각자 넘깁니다. */
export default function HeroLayout({
  product,
  content,
  visual,
  onScrollTo,
}: {
  product: ProductKind;
  content: HeroContent;
  visual: ReactNode;
  onScrollTo: (sectionId: string) => void;
}) {
  const accentDot = content.accent === 'sun' ? 'bg-sun' : 'bg-brand-500';
  const accentBlob = content.accent === 'sun' ? 'bg-sun/25' : 'bg-brand-100/60';

  return (
    <section id="top" data-testid={`product-hero-${product}`} className="relative overflow-hidden">
      <div className="pointer-events-none absolute inset-0 bg-dots opacity-[0.55]" aria-hidden="true" />
      <div className={`pointer-events-none absolute -right-24 -top-24 h-[420px] w-[420px] rounded-full blur-3xl ${accentBlob}`} aria-hidden="true" />

      <div className="container-page relative pb-12 pt-12 sm:pt-16 lg:pb-16 lg:pt-20">
        <div className="grid items-center gap-12 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-10">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-2 rounded-full border border-ink-200/80 bg-white/80 px-3 py-1 text-xs font-semibold text-ink-600">
              <span className={`h-1.5 w-1.5 rounded-full ${accentDot}`} />
              {content.eyebrow}
            </p>

            <h1
              data-testid="product-hero-title"
              className="mt-5 text-balance text-[32px] font-extrabold leading-[1.18] tracking-tight text-ink-900 sm:text-[44px] lg:text-[50px]"
            >
              {content.titleLines.map((line, index) => (
                <span key={index} className="block">
                  {line.text ?? (
                    <>
                      {line.lead}
                      <span className="relative inline-block">
                        <span className="relative z-10">{line.highlight}</span>
                        <span className="absolute inset-x-0 bottom-1 z-0 h-3 rounded-sm bg-sun/80 sm:h-4" aria-hidden="true" />
                      </span>
                      {line.tail}
                    </>
                  )}
                </span>
              ))}
            </h1>

            <p className="mt-5 max-w-lg text-[15px] leading-relaxed text-ink-600 sm:text-base">{content.description}</p>

            <div className="mt-7 flex flex-wrap items-center gap-2.5">
              <button type="button" onClick={() => onScrollTo('quote')} className="btn-primary" data-testid="hero-quote-cta">
                바로 견적 내기
                <IconArrowRight className="h-4 w-4" />
              </button>
              <button type="button" onClick={() => onScrollTo('price')} className="btn-ghost" data-testid="hero-price-cta">
                단가표 보기
              </button>
            </div>

            <ul className="mt-7 flex flex-wrap gap-x-4 gap-y-2">
              {content.chips.map((chip) => (
                <li key={chip} className="flex items-center gap-1.5 text-[13px] font-medium text-ink-600">
                  <span className="grid h-4 w-4 shrink-0 place-items-center rounded-full bg-mint/10 text-mint">
                    <IconCheck className="h-3 w-3" />
                  </span>
                  {chip}
                </li>
              ))}
            </ul>

            <dl className="mt-7 grid max-w-md grid-cols-3 gap-2">
              {content.priceTags.map((tag) => (
                <div key={tag.label} className="min-w-0 rounded-xl border border-ink-100 bg-white/80 px-2.5 py-2">
                  <dt className="truncate text-[10px] font-semibold text-ink-400">{tag.label}</dt>
                  <dd className="num mt-0.5 truncate text-[15px] font-extrabold text-ink-900">{tag.value}</dd>
                  <dd className="truncate text-[9px] text-ink-400">{tag.note}</dd>
                </div>
              ))}
            </dl>
          </div>

          {visual}
        </div>

        <div className="mt-12 grid gap-3 sm:grid-cols-3">
          {content.steps.map((step, index) => (
            <div
              key={step.no}
              className="flex items-start gap-3 rounded-2xl border border-ink-100 bg-white/90 p-4 shadow-card backdrop-blur"
            >
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-ink-50 text-ink-600">
                {STEP_ICONS[index]}
              </span>
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-[13px] font-bold text-ink-900">
                  <span className="text-[10px] font-bold tracking-widest text-brand-500">{step.no}</span>
                  {step.title}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-ink-400">{step.body}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
