import type { ReactNode } from 'react';
import { AI_PROOF, CARD_MAKE_LABEL, type CardMake } from '../../config/ai-proof';

const HINT: Record<CardMake, string> = {
  draw: '글자와 로고를 직접 놓아 꾸며요. 완성된 파일도 여기서 올려요.',
  ai: `분위기를 고르면 AI가 여러 장 그려요. ${AI_PROOF.credits}번까지 받아요.`,
  template: '만들어 둔 디자인을 고르면 내 글자가 바로 들어가요.',
};

const LINE = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const PICTURE: Record<CardMake, ReactNode> = {
  // 명함 위의 연필
  draw: (
    <>
      <rect x="3" y="9" width="46" height="28" rx="3" fill="#fff" stroke="currentColor" strokeWidth="2" />
      <path {...LINE} d="M10 18h14M10 25h9" />
      <path d="m30 31 2-7 15-15 5 5-15 15z" fill="currentColor" />
    </>
  ),
  // 명함 위의 반짝임
  ai: (
    <>
      <rect x="3" y="9" width="46" height="28" rx="3" fill="#fff" stroke="currentColor" strokeWidth="2" />
      <path d="M22 13c1.4 6.5 3.5 8.6 10 10-6.5 1.4-8.6 3.5-10 10-1.4-6.5-3.5-8.6-10-10 6.5-1.4 8.6-3.5 10-10Z" fill="currentColor" />
      <path d="M46 3c.8 3.7 2 4.9 5.7 5.7-3.7.8-4.9 2-5.7 5.7-.8-3.7-2-4.9-5.7-5.700C44 7.9 45.2 6.7 46 3Z" fill="currentColor" />
    </>
  ),
  // 디자인이 다른 명함 세 장, 하나에 체크
  template: (
    <>
      <rect x="15" y="4" width="36" height="22" rx="3" fill="currentColor" opacity="0.3" />
      <rect x="9" y="9" width="36" height="22" rx="3" fill="#fff" stroke="currentColor" strokeWidth="2" />
      <rect x="3" y="15" width="36" height="22" rx="3" fill="#fff" stroke="currentColor" strokeWidth="2" />
      <path d="M4 18a3 3 0 0 1 3-3h7v22H7a3 3 0 0 1-3-3z" fill="currentColor" />
      <path {...LINE} strokeWidth="2.5" d="m20 26 4 4 8-8" />
    </>
  ),
};

/** 명함 만드는 방법 세 가지 — 직접 제작 / AI로 만들기 / 템플릿 고르기 (영민님 12-25) */
export default function MakeChoice({ make, onChange }: { make: CardMake; onChange: (make: CardMake) => void }) {
  if (!AI_PROOF.enabled) return null;
  return (
    <section className="card px-4 py-5 sm:px-5 md:px-6" data-testid="card-make-choice">
      <h3 id="card-make-title" className="text-[15px] font-bold tracking-tight text-ink-900">
        명함을 어떻게 만들까요?
      </h3>
      <div className="mt-3 grid gap-2 sm:grid-cols-3" role="radiogroup" aria-labelledby="card-make-title">
        {(['draw', 'ai', 'template'] as CardMake[]).map((value) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={make === value}
            data-testid={`card-make-${value}`}
            onClick={() => onChange(value)}
            className={`flex items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition sm:flex-col sm:items-start ${
              make === value ? 'border-brand-500 bg-brand-50 ring-1 ring-brand-500' : 'border-ink-200 bg-white hover:border-ink-300'
            }`}
          >
            <svg viewBox="0 0 54 42" aria-hidden="true" className={`h-11 w-14 shrink-0 ${make === value ? 'text-brand-600' : 'text-ink-500'}`}>
              {PICTURE[value]}
            </svg>
            <span className="min-w-0">
              <span className="block text-[15px] font-extrabold text-ink-900">{CARD_MAKE_LABEL[value]}</span>
              <span className="mt-0.5 block break-keep text-[12px] leading-relaxed text-ink-600">{HINT[value]}</span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
