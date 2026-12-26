import { ENVELOPE_FILL_PRICE, ENVELOPE_PAPERS, ENVELOPE_PRICE, ENVELOPE_QTY, ENVELOPE_SHIPPING, ENVELOPE_SIZES, envelopeInk, goodsLeadLabel } from '../../config/goods';
import { CARD_FAR_NOTE } from '../../config/delivery';
import { won } from '../../lib/format';
import { PriceCard, PricePage, PriceTable } from '../shared/PriceParts';

const HEAD = ['종이', ...ENVELOPE_QTY.map((qty) => `${qty.toLocaleString('ko-KR')}장`)];
const INKS = ['one', 'two', 'full'] as const;

/** 봉투 가격표 — 크기마다 종이 × 수량 */
export default function EnvelopePriceSection() {
  return (
    <PricePage title="봉투 가격" note="인쇄까지 들어간 금액이에요. 종이와 인쇄 색에 따라 달라요.">
      {ENVELOPE_SIZES.map((size) => (
        <PriceCard key={size.id} title={`${size.name} ${size.widthMm}×${size.heightMm}mm`} testId={`price-envelope-${size.id}`} note={`흰 봉투의 바탕을 색으로 채우면 ${won(ENVELOPE_FILL_PRICE[size.id])}을 더해요.`}>
          <PriceTable head={HEAD} rows={ENVELOPE_PAPERS.flatMap((paper) => INKS.map((ink) => ({ label: paper.name, sub: envelopeInk(ink).name, cells: ENVELOPE_PRICE[size.id][paper.id][ink] })))} />
        </PriceCard>
      ))}
      <PriceCard title="택배비" testId="shipping-table" note={`${goodsLeadLabel('envelope')}해요. 포장비는 없어요. ${CARD_FAR_NOTE}`}>
        <PriceTable head={['', ...HEAD.slice(1)]} rows={ENVELOPE_SIZES.map((size) => ({ label: size.name, cells: ENVELOPE_SHIPPING[size.id] }))} />
      </PriceCard>
    </PricePage>
  );
}
