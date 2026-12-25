import type { ReactNode } from 'react';
import { coverPapers, COVER_PAPER_LABEL, coverUnitPrice } from '../../config/cover';
import { BINDING_BOOK_MAX, BINDING_OPTIONS, type ProductKind } from '../../config/pricing';
import { won } from '../../lib/format';
import BindingPicture, { hasBindingDrawing } from './BindingPicture';

/** 가격표 화면의 틀 — 제목 한 줄과 표들 */
export function PricePage({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section id="price" className="container-page py-2 lg:py-10">
      <h1 className="text-[26px] font-extrabold tracking-[-0.035em] text-ink-900 sm:text-[30px]">{title}</h1>
      {note && <p className="mt-1 text-[13px] text-ink-600">{note}</p>}
      <div className="mt-4 grid items-start gap-3 lg:grid-cols-2">{children}</div>
    </section>
  );
}

/** 금액표 한 장 */
export function PriceCard({ title, note, testId, children }: { title: string; note?: ReactNode; testId?: string; children: ReactNode }) {
  return (
    <div className="card min-w-0 p-5" data-testid={testId}>
      <h2 className="text-[18px] font-extrabold tracking-tight text-ink-900">{title}</h2>
      {children}
      {note && <p className="mt-2.5 text-[13px] leading-relaxed text-ink-600">{note}</p>}
    </div>
  );
}

/** 줄 이름 + 금액 칸들 */
export function PriceTable({ head, rows }: { head: string[]; rows: { label: string; sub?: string; cells: ReactNode[]; testId?: string }[] }) {
  return (
    <table className="mt-2 w-full text-[15px]">
      <thead>
        <tr className="border-b border-ink-100 text-[13px] text-ink-600">
          {head.map((label, index) => (
            <th key={label || index} scope="col" className={`py-1.5 font-medium ${index === 0 ? 'text-left' : 'pl-2 text-right'}`}>
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-ink-100">
        {rows.map((row) => (
          <tr key={row.label} data-testid={row.testId}>
            <th scope="row" className="py-2.5 text-left font-semibold text-ink-800">
              {row.label}
              {row.sub && <span className="block text-[13px] font-normal text-ink-600">{row.sub}</span>}
            </th>
            {row.cells.map((cell, index) => (
              <td key={index} className="num whitespace-nowrap py-2.5 pl-2 text-right font-bold text-ink-900">
                {typeof cell === 'number' ? won(cell) : cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** 표지 한 쪽 — 용지·색·면마다 */
export function CoverPrices({ product }: { product: ProductKind }) {
  return (
    <PriceCard title="표지 (따로 넣을 때, 한 쪽)" testId="price-cover">
      <PriceTable
        head={['', '단면', '양면']}
        rows={coverPapers(product).flatMap((paper) =>
          (['color', 'mono'] as const).map((color) => ({
            label: `${COVER_PAPER_LABEL[paper].name} ${COVER_PAPER_LABEL[paper].weight} · ${color === 'color' ? '컬러' : '흑백'}`,
            cells: [coverUnitPrice(product, color, 'single', paper), coverUnitPrice(product, color, 'double', paper)],
          })),
        )}
      />
    </PriceCard>
  );
}

const BOUND = BINDING_OPTIONS.filter((option) => option.tiers.length > 0);

/** 제본 1권 — 종이 장수마다 */
export function BindingPrices() {
  return (
    <PriceCard
      title="제본 (1권)"
      testId="price-binding"
      note={`양면은 2쪽이 종이 1장이에요. 앞뒤 PP 커버가 들어 있어요. ${BINDING_BOOK_MAX}장이 넘으면 여러 권으로 나누고 권마다 제본비를 받아요. 원하시면 한 권으로도 만들어요(${BOUND.map((option) => `${option.label} ${option.ringMax}장까지`).join(', ')}).`}
    >
      <div className="mt-3 grid grid-cols-2 gap-2 text-center text-[14px] font-semibold text-ink-800">
        {BOUND.map((option) => (
          <figure key={option.id}>
            <BindingPicture id={option.id} />
            <figcaption className="mt-1">{option.label}</figcaption>
          </figure>
        ))}
      </div>
      {hasBindingDrawing(BOUND.map((option) => option.id)) && <p className="mt-1 text-[13px] text-ink-600">이해를 돕는 그림이에요.</p>}
      <PriceTable
        head={['종이', ...BOUND.map((option) => option.label)]}
        rows={BOUND[0].tiers.map((tier, index) => ({
          label: `${index === 0 ? 1 : BOUND[0].tiers[index - 1].maxSheets + 1}~${tier.maxSheets}장`,
          cells: BOUND.map((option) => option.tiers[index].price),
        }))}
      />
    </PriceCard>
  );
}
