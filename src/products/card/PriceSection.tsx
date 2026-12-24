import { CARD_PAPER_OPTIONS, CARD_PRINT_OPTIONS, CARD_PROOF, CARD_SHEETS_PER_UNIT, CARD_SIZE_OPTIONS, cardUnitPrice } from '../../config/business-card';
import { AI_PROOF } from '../../config/ai-proof';
import { CARD_FAR_NOTE, CARD_SHIPPING_FEE } from '../../config/delivery';
import { PriceCard, PricePage, PriceTable } from '../shared/PriceParts';

/** 명함 가격표 — 용지 × 면 · 택배비 */
export default function CardPriceSection() {
  return (
    <PricePage title="명함 가격" note={`${CARD_SHEETS_PER_UNIT}매 기준이에요.`}>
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
        note={`${CARD_PROOF.leadLabel}해요. ${CARD_FAR_NOTE}`}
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
