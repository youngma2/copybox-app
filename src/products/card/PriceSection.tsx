import { CARD_PAPER_OPTIONS, CARD_PRINT_OPTIONS, CARD_PROOF, CARD_SHEETS_PER_UNIT, CARD_SIZE_OPTIONS, cardUnitPrice } from '../../config/business-card';
import { AI_PROOF } from '../../config/ai-proof';
import { CARD_SHIPPING_FEE } from '../../config/delivery';
import { PriceCard, PricePage, PriceTable } from '../shared/PriceParts';

/** 명함 가격표 — 지류 × 면 · 택배비 */
export default function CardPriceSection() {
  return (
    <PricePage title="명함 가격" note={`${CARD_SHEETS_PER_UNIT}매 기준이고, 부가세가 들어 있는 금액이에요.`}>
      <PriceCard
        title={`용지와 인쇄 면 (${CARD_SHEETS_PER_UNIT}매)`}
        testId="card-paper-price-list"
        note={`크기는 ${CARD_SIZE_OPTIONS.map((option) => option.short).join(', ')} 두 가지이고 금액은 같아요.`}
      >
        <PriceTable
          head={['용지', ...CARD_PRINT_OPTIONS.map((option) => option.label)]}
          rows={CARD_PAPER_OPTIONS.map((paper) => ({
            label: paper.name,
            sub: `${paper.gsm}g · ${paper.texture}`,
            testId: `price-card-${paper.id}`,
            cells: CARD_PRINT_OPTIONS.map((option) => cardUnitPrice(paper.id, option.id)),
          }))}
        />
      </PriceCard>
      <PriceCard
        title="시안과 택배비"
        testId="shipping-table"
        note={`시안을 확정하시면 ${CARD_PROOF.leadLabel}해요. 제주·도서산간은 3,000~4,000원 더 들어요.`}
      >
        <PriceTable
          head={['', '금액']}
          rows={[
            { label: '시안', sub: `주문 하나에 ${AI_PROOF.credits}번까지`, cells: ['포함'] },
            { label: '택배비', sub: '포장비는 없어요', cells: [CARD_SHIPPING_FEE] },
          ]}
        />
      </PriceCard>
    </PricePage>
  );
}
