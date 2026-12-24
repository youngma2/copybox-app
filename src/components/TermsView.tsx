import { LEGAL_EFFECTIVE_DATE, SHIPPING_REFUND, TERMS } from '../config/terms';
import type { LegalTab, TermsTab } from '../lib/routing';
import LegalPage, { LegalList, LegalSection, LegalTable } from './LegalPage';

/** 이용약관 / 배송·취소·환불 (#/terms · #/terms?tab=refund) — 문구는 config/terms.ts */
export default function TermsView({ tab, onChange }: { tab: TermsTab; onChange: (tab: LegalTab) => void }) {
  const { title, intro, articles } = tab === 'refund' ? SHIPPING_REFUND : TERMS;
  return (
    <LegalPage tab={tab} title={title} effectiveDate={LEGAL_EFFECTIVE_DATE} intro={intro} onChange={onChange}>
      {articles.map((article, index) => (
        <LegalSection key={article.title} no={index + 1} title={article.title}>
          {article.notice && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 font-bold text-amber-900">{article.notice}</p>
          )}
          {article.table && <LegalTable rows={article.table} />}
          <LegalList items={article.body} />
        </LegalSection>
      ))}
    </LegalPage>
  );
}
