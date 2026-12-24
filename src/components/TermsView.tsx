import { SHIPPING_REFUND, TERMS, TERMS_EFFECTIVE_DATE } from '../config/terms';
import type { TermsTab } from '../lib/routing';
import PageTabs from './PageTabs';

const TABS: { id: TermsTab; label: string }[] = [
  { id: 'terms', label: '이용약관' },
  { id: 'refund', label: '배송·취소·환불' },
];

/** 이용약관 / 배송·취소·환불 (#/terms · #/terms?tab=refund) — 문구는 config/terms.ts */
export default function TermsView({ tab, onChange }: { tab: TermsTab; onChange: (tab: TermsTab) => void }) {
  return (
    <div data-testid="page-terms">
      <PageTabs label="약관" testIdPrefix="terms-tab" tabs={TABS} value={tab} onChange={onChange} />
      <article className="container-page max-w-3xl py-8 sm:py-12">
        <h1 className="text-[26px] font-extrabold tracking-tight text-ink-900 sm:text-[32px]">
          {tab === 'refund' ? '배송·취소·환불 안내' : '이용약관'}
        </h1>
        <p className="mt-1 text-[12px] text-ink-400">시행일: {TERMS_EFFECTIVE_DATE}</p>
        {(tab === 'refund' ? SHIPPING_REFUND : TERMS).map((article) => (
          <section key={article.title} className="mt-8">
            <h2 className="text-[16px] font-extrabold text-ink-900">{article.title}</h2>
            <ul className="mt-2.5 list-disc space-y-1.5 break-words pl-5 text-[13px] leading-relaxed text-ink-600">
              {article.body.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </section>
        ))}
      </article>
    </div>
  );
}
