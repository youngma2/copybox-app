import { a4MonoUnitPrice } from '../../config/pricing';
import { inkUnitPrice } from '../../config/inkjet';
import { won } from '../../lib/format';
import { calculatePrintQuote } from '../print/quote';
import { toPrintOptions, usedPageColors, type InkOptions } from './quote';

export const ALL_MONO_ID = 'ink-all-mono';
export const ALL_MONO_ERROR = '모두 흑백인 파일은 A4 흑백으로 주문해 주세요.';

/** 본문이 모두 흑백일 때 — 파일과 고른 옵션을 그대로 들고 A4 흑백(레이저)으로 넘어갑니다. */
export default function AllMonoNotice({
  options,
  total,
  firstOrderOpen,
  onMove,
}: {
  options: InkOptions;
  /** 지금 안료 잉크 총액 */
  total: number;
  firstOrderOpen: boolean;
  onMove: () => void;
}) {
  const next = calculatePrintQuote(toPrintOptions(options), undefined, firstOrderOpen).record.total;
  const inkUnit = inkUnitPrice(options.color === 'mixed' ? 'mono' : 'color', options.sides);
  return (
    <div id={ALL_MONO_ID} data-testid="ink-all-mono" className="mt-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-3 text-[13px] leading-relaxed text-ink-800">
      <p>
        <strong className="font-bold">{usedPageColors(options)?.gray.length ? '모든 쪽을 흑백으로 고르셨어요.' : '파일이 모두 흑백이에요.'}</strong> A4 흑백으로 주문하시면 돼요.
      </p>
      <p className="mt-1 text-[12px]" data-testid="ink-all-mono-price">
        한 쪽 {won(inkUnit)} → {won(a4MonoUnitPrice(options.sides))}, 총 {won(total)} → <strong className="font-bold">{won(next)}</strong>
      </p>
      <button type="button" data-testid="ink-all-mono-move" onClick={onMove} className="mt-2 w-full rounded-xl bg-brand-600 px-3 py-2.5 text-[13px] font-bold text-white">
        파일 그대로 A4 흑백으로 가기
      </button>
    </div>
  );
}
