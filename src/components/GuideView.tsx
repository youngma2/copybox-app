import type { Review } from '../lib/storage/types';
import type { GuideTab } from '../lib/routing';
import FaqSection from './FaqSection';
import PageTabs from './PageTabs';
import { ReviewSummary } from './Reviews';
import StoreInfo from './StoreInfo';

const TABS: { id: GuideTab; label: string }[] = [
  { id: 'store', label: '매장·문의' },
  { id: 'faq', label: '자주 묻는 질문' },
  { id: 'reviews', label: '후기' },
];

/** 안내 화면 — 매장·문의 / 자주 묻는 질문 / 후기를 하나씩 봅니다. */
export default function GuideView({
  tab,
  reviews,
  modeNote,
  onChange,
  onKakao,
  onSampleAction,
}: {
  tab: GuideTab;
  reviews: Review[];
  /** 시험 운영 여부 안내 */
  modeNote: string;
  onChange: (tab: GuideTab) => void;
  onKakao: () => void;
  onSampleAction: (message: string) => void;
}) {
  return (
    <div data-testid="page-guide">
      <PageTabs label="안내" testIdPrefix="guide-tab" tabs={TABS} value={tab} onChange={onChange} />
      <div className="page-tab">
        {tab === 'store' && <StoreInfo onKakao={onKakao} onSampleAction={onSampleAction} />}
        {tab === 'store' && <p className="container-page pb-6 text-[12px] text-ink-600">{modeNote}</p>}
        {tab === 'faq' && <FaqSection onKakao={onKakao} />}
        {tab === 'reviews' && <ReviewSummary reviews={reviews} />}
      </div>
    </div>
  );
}
