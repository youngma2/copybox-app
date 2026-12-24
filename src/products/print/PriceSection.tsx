import ShippingTable from '../shared/ShippingTable';
import { BindingPrices, CoverPrices, PriceCard, PricePage, PriceTable } from '../shared/PriceParts';
import { BODY_PAPERS, BODY_PAPER_LABEL } from '../../config/paper';
import { a4MonoUnitPrice } from '../../config/pricing';

/** A4 흑백 가격표 — 출력 · 표지 · 제본 · 택배비와 포장비 */
export default function PrintPriceSection() {
  return (
    <PricePage title="A4 흑백 가격" note="부가세가 들어 있는 금액이에요.">
      <PriceCard title="출력 (한 쪽)" testId="price-body" note="알뜰 출고(영업일 4일 안)를 고르시면 출력·제본비를 10% 깎아 드려요.">
        <PriceTable
          head={['용지', '단면', '양면']}
          rows={BODY_PAPERS.map((paper) => ({
            label: BODY_PAPER_LABEL[paper],
            cells: [a4MonoUnitPrice('single', paper), a4MonoUnitPrice('double', paper)],
          }))}
        />
      </PriceCard>
      <BindingPrices />
      <CoverPrices product="print" />
      <ShippingTable />
    </PricePage>
  );
}
