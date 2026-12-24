import ShippingTable from '../shared/ShippingTable';
import { BindingPrices, CoverPrices, PriceCard, PricePage, PriceTable } from '../shared/PriceParts';
import { INK_PAPER_TEXT, inkUnitPrice } from '../../config/inkjet';

/** 안료 잉크 가격표 — 출력(컬러·흑백) · 표지 · 제본 · 택배비와 포장비 */
export default function InkPriceSection() {
  return (
    <PricePage title="안료 잉크 가격" note={`물에 잘 번지지 않아요. 용지는 ${INK_PAPER_TEXT}예요.`}>
      <PriceCard
        title="출력 (한 쪽)"
        testId="ink-price-table"
        note="흑백 쪽이 섞인 파일은 [혼합]을 고르시면 쪽마다 나눠서 계산해요. 모두 흑백이면 A4 흑백으로 주문해 주세요."
      >
        <PriceTable
          head={['', '단면', '양면']}
          rows={(['color', 'mono'] as const).map((color) => ({
            label: color === 'color' ? '컬러' : '섞인 흑백 쪽',
            cells: [inkUnitPrice(color, 'single'), inkUnitPrice(color, 'double')],
          }))}
        />
      </PriceCard>
      <BindingPrices />
      <CoverPrices product="ink" />
      <ShippingTable />
    </PricePage>
  );
}
