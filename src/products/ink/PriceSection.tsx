import ShippingTable from '../shared/ShippingTable';
import { BindingPrices, CoverPrices, PriceCard, PricePage, PriceTable } from '../shared/PriceParts';
import { INK_COLOR_LABEL, inkUnitPrice } from '../../config/inkjet';
import { BODY_PAPERS, BODY_PAPER_LABEL } from '../../config/paper';

/** 잉크 방식 가격표 — 출력(컬러·흑백) · 표지 · 제본 · 택배비와 포장비 */
export default function InkPriceSection() {
  return (
    <PricePage title="잉크 방식 가격" note="부가세가 들어 있는 금액이에요. 물에 잘 번지지 않는 안료 잉크로 인쇄해요.">
      <PriceCard
        title="출력 (한 쪽)"
        testId="ink-price-table"
        note="컬러와 흑백이 섞인 파일은 [혼합]을 고르시면 쪽마다 나눠서 계산해요."
      >
        <PriceTable
          head={['용지', '단면', '양면']}
          rows={(['color', 'mono'] as const).flatMap((color) =>
            BODY_PAPERS.map((paper) => ({
              label: `${INK_COLOR_LABEL[color]} · ${BODY_PAPER_LABEL[paper]}`,
              cells: [inkUnitPrice(color, 'single', paper), inkUnitPrice(color, 'double', paper)],
            })),
          )}
        />
      </PriceCard>
      <BindingPrices />
      <CoverPrices product="ink" />
      <ShippingTable />
    </PricePage>
  );
}
