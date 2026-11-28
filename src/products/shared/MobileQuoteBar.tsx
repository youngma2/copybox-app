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
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-ink-100 bg-white/95 px-3 pb-[calc(0.7rem+env(safe-area-inset-bottom))] pt-2.5 backdrop-blur-md lg:hidden">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-[10px] font-medium text-ink-400">{title}</p>
          <p className="num text-[19px] font-extrabold leading-tight text-ink-900">{won(total)}</p>
        </div>
        <button type="button" onClick={onOrder} className="btn-primary shrink-0 !px-4 !py-3 !text-[13px]">
          주문 접수
          <IconArrowRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
