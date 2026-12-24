import { COVER_PAPERS, COVER_PAPER_LABEL, coverUnitPrice } from '../../config/cover';
import type { ProductKind } from '../../config/pricing';
import { won } from '../../lib/format';

/** 단가표 — 본문 미색과 표지 한 쪽 단가 */
export default function PaperCoverPrices({
  rows,
  product,
}: {
  rows: { label: string; single: number; double: number }[];
  product: ProductKind;
}) {
  const all = [
    ...rows,
    ...COVER_PAPERS.flatMap((paper) =>
      (['color', 'mono'] as const).map((color) => ({
        label: `표지 ${color === 'color' ? '컬러' : '흑백'} · ${COVER_PAPER_LABEL[paper].name}${paper === 'art200' ? ' 200g' : ''}`,
        single: coverUnitPrice(product, color, 'single', paper),
        double: coverUnitPrice(product, color, 'double', paper),
      })),
    ),
  ];
  return (
    <table className="w-full border-t border-ink-100 text-[12px]" data-testid="price-paper-cover">
      <thead>
        <tr className="text-[11px] text-ink-400">
          <th className="px-4 pb-1 pt-3 text-left font-medium sm:px-5">용지 · 표지 (한 쪽)</th>
          <th className="px-2 pb-1 pt-3 text-right font-medium">단면</th>
          <th className="px-4 pb-1 pt-3 text-right font-medium sm:px-5">양면</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-ink-100">
        {all.map((row) => (
          <tr key={row.label}>
            <th scope="row" className="px-4 py-2 text-left font-semibold text-ink-800 sm:px-5">
              {row.label}
            </th>
            <td className="num px-2 py-2 text-right font-bold text-ink-900">{won(row.single)}</td>
            <td className="num px-4 py-2 text-right font-bold text-ink-900 sm:px-5">{won(row.double)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
