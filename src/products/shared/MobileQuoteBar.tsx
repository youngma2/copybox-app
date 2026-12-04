import { won } from '../../lib/format';
import { IconArrowRight } from '../../components/Icons';

/** 모바일 하단 고정 견적 바 */
export default function MobileQuoteBar({
  title,
  total,
  onOrder,
}: {
  title: string;
  total: number;
  onOrder: () => void;
}) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 rounded-t-2xl bg-ink-900 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 text-white shadow-lift lg:hidden">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-[11px] font-medium text-brand-200">{title}</p>
          <p className="num text-[22px] font-black leading-tight text-white">{won(total)}</p>
        </div>
        <button type="button" onClick={onOrder} className="btn-sun shrink-0 !px-5 !py-3 !text-[14px]">
          주문 접수
          <IconArrowRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
