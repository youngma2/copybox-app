import { FLYER_PAPERS, FLYER_PRICE, FLYER_SHIPPING, FLYER_SIZES, goodsLeadLabel, type FlyerSides } from '../../config/goods';
import { CARD_FAR_NOTE } from '../../config/delivery';
import { PriceCard, PricePage, PriceTable } from '../shared/PriceParts';

const SIDES: { id: FlyerSides; title: string }[] = [
  { id: 'single', title: '한 면 컬러' },
  { id: 'double', title: '양면 컬러' },
];
const HEAD = ['종이', ...[0, 1].map((index) => FLYER_SIZES.map((size) => `${size.name} ${size.qty[index].toLocaleString('ko-KR')}장`).join(' / '))];

/** 전단지 가격표 — 면마다 종이 × 수량 */
export default function FlyerPriceSection() {
  return (
    <PricePage title="전단지 가격" note="A5 4,000장과 A4 2,000장은 금액이 같아요.">
      {SIDES.map((side) => (
        <PriceCard key={side.id} title={side.title} testId={`price-flyer-${side.id}`}>
          <PriceTable head={HEAD} rows={FLYER_PAPERS.map((paper) => ({ label: paper.stock, sub: paper.name, cells: FLYER_PRICE[paper.id][side.id] }))} />
        </PriceCard>
      ))}
      <PriceCard title="택배비" testId="shipping-table" note={`${goodsLeadLabel('flyer')}해요. 수량과 상관없이 같고 포장비는 없어요. ${CARD_FAR_NOTE}`}>
        <PriceTable head={['종이', '금액']} rows={FLYER_PAPERS.map((paper) => ({ label: paper.stock, cells: [FLYER_SHIPPING[paper.id]] }))} />
      </PriceCard>
    </PricePage>
  );
}
