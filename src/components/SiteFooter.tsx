import { BUSINESS } from '../config/store';
import { hashForLegalTab, hashForView, type LegalTab } from '../lib/routing';

const LINKS: { testId: string; label: string; tab: LegalTab }[] = [
  { testId: 'terms-link', label: '이용약관', tab: 'terms' },
  { testId: 'refund-link', label: '배송·취소·환불', tab: 'refund' },
  { testId: 'privacy-link', label: '개인정보 처리방침', tab: 'privacy' },
];

/**
 * 사이트 맨 아래 — 약관 링크와 사업자 정보 (전자상거래법 제10조·제13조).
 * 여기 있는 항목은 법정 표시와 결제사 심사에 필요하니 빼지 마세요. 결제·파기·시험 운영 안내는 안내 화면과 약관에 있습니다.
 */
export default function SiteFooter({ productBar, onOpen }: { productBar: boolean; onOpen: (hash: string) => void }) {
  const rows = [
    ['대표자', BUSINESS.ceo],
    ['사업자등록번호', BUSINESS.bizNo],
    ['통신판매업 신고', `${BUSINESS.mailOrderNo} (${BUSINESS.mailOrderAgency})`],
    ['주소', BUSINESS.address],
    ['전화', BUSINESS.phone],
    ['이메일', BUSINESS.email],
    ['호스팅 제공자', BUSINESS.hosting],
  ];

  return (
    <footer
      className={`mt-auto bg-ink-900 pt-6 text-white lg:pb-10 lg:pt-8 ${
        productBar ? 'pb-[calc(9rem+env(safe-area-inset-bottom))]' : 'pb-[calc(5rem+env(safe-area-inset-bottom))]'
      }`}
    >
      <div className="container-page">
        <nav aria-label="약관과 방침" className="flex flex-wrap items-center gap-x-4 border-b border-white/10 pb-3 text-[13px]">
          {LINKS.map(({ testId, label, tab }) => (
            <button
              key={testId}
              type="button"
              data-testid={testId}
              onClick={() => onOpen(hashForLegalTab(tab))}
              className={`py-2 hover:text-white ${
                tab === 'privacy' ? 'font-extrabold text-white underline underline-offset-4' : 'text-white/75'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        <div data-testid="business-info" className="pt-4 text-[12px] leading-relaxed">
          <p className="text-[14px] font-extrabold">
            {BUSINESS.brand} <span className="text-[12px] font-semibold text-white/60">운영: {BUSINESS.company}</span>
          </p>
          <dl className="mt-3 grid gap-x-10 gap-y-1.5 lg:grid-cols-2">
            {rows.map(([label, value]) => (
              <div key={label} className="flex gap-3">
                <dt className="w-[88px] shrink-0 text-white/60">{label}</dt>
                <dd className="num min-w-0 break-words text-white/85">{value}</dd>
              </div>
            ))}
          </dl>
          <a
            href={BUSINESS.ftcUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="ftc-link"
            className="mt-3 inline-block rounded-lg border border-white/25 px-3 py-1.5 font-semibold text-white/85 hover:text-white"
          >
            사업자정보 확인
          </a>
        </div>

        <div className="mt-4 flex items-center justify-between gap-4 text-[11px] text-white/60">
          <p>© 2026 COPYBOX</p>
          <button type="button" data-testid="mtab-admin" onClick={() => onOpen(hashForView('admin'))} className="py-2 hover:text-white">
            관리자
          </button>
        </div>
      </div>
    </footer>
  );
}
