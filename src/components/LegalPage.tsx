import type { ReactNode } from 'react';
import type { LegalTab } from '../lib/routing';
import PageTabs from './PageTabs';

const TABS: { id: LegalTab; label: string }[] = [
  { id: 'terms', label: '이용약관' },
  { id: 'refund', label: '배송·취소·환불' },
  // 이름을 줄이지 않습니다 (개인정보 보호법 — "개인정보 처리방침" 명칭으로 표시)
  { id: 'privacy', label: '개인정보 처리방침' },
];

/** 이용약관 · 배송/취소/환불 · 개인정보 처리방침이 함께 쓰는 틀 — 탭, 제목, 시행일, 여는 글 */
export default function LegalPage({
  tab,
  title,
  effectiveDate,
  intro,
  onChange,
  children,
}: {
  tab: LegalTab;
  title: string;
  effectiveDate: string;
  intro: string;
  onChange: (tab: LegalTab) => void;
  children: ReactNode;
}) {
  return (
    <div data-testid={tab === 'privacy' ? 'page-privacy' : 'page-terms'}>
      <PageTabs label="약관과 방침" testIdPrefix="legal-tab" tabs={TABS} value={tab} onChange={onChange} />
      <article className="container-page max-w-3xl py-8 max-lg:pt-3 sm:py-12">
        <h1 className="text-[24px] font-extrabold tracking-tight text-ink-900 sm:text-[30px]">{title}</h1>
        <p className="num mt-1.5 text-[12px] text-ink-600">시행일: {effectiveDate}</p>
        <p className="mt-4 text-[14px] leading-[1.75] text-ink-600">{intro}</p>
        {children}
      </article>
    </div>
  );
}

/** 번호가 붙은 한 항목 */
export function LegalSection({ no, title, children }: { no: number; title: string; children: ReactNode }) {
  return (
    <section className="mt-8 border-t border-ink-100 pt-6">
      <h2 className="text-[16px] font-extrabold text-ink-900">
        <span className="num">{no}.</span> {title}
      </h2>
      <div className="mt-3 space-y-3 break-words text-[14px] leading-[1.75] text-ink-600">{children}</div>
    </section>
  );
}

export function LegalList({ items }: { items: ReactNode[] }) {
  return (
    <ul className="list-disc space-y-1.5 pl-5">
      {items.map((item, index) => (
        <li key={index}>{item}</li>
      ))}
    </ul>
  );
}

/** 표 — 휴대폰에서는 위아래, 넓은 화면에서는 두 칸으로 보입니다. */
export function LegalTable({ title, rows, testId }: { title?: string; rows: readonly (readonly [string, ReactNode])[]; testId?: string }) {
  return (
    <div className="overflow-hidden rounded-xl border border-ink-100 bg-white text-[13px] leading-relaxed" data-testid={testId}>
      {title && <h3 className="bg-ink-50 px-4 py-2.5 font-bold text-ink-900">{title}</h3>}
      <dl className="divide-y divide-ink-100">
        {rows.map(([label, value]) => (
          <div key={label} className="px-4 py-2.5 sm:grid sm:grid-cols-[2fr_3fr] sm:gap-4">
            <dt className="font-semibold text-ink-800">{label}</dt>
            <dd className="min-w-0">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
