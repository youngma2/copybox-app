import { ENVELOPE_PACKAGING_FEE, GS_HALF_TIERS, PACKAGING_FEE, POST_PARCEL_TIERS, type ParcelTier } from '../../config/delivery';
import { won } from '../../lib/format';
import { PriceCard, PriceTable } from './PriceParts';

const kg = (grams: number) => (grams >= 1000 ? `${grams / 1000}kg` : `${grams}g`);
const upTo = (tiers: ParcelTier[]) => tiers.map((tier) => ({ label: `${kg(tier.maxGrams)}까지`, cells: [tier.fee] }));

/** 택배비와 포장비 (A4 · 잉크 가격표 공통) — 흔한 것만 먼저 보이고 무게별 요금은 접어 둡니다 */
export default function ShippingTable() {
  return (
    <PriceCard
      title="택배비와 포장비"
      testId="shipping-table"
      note="택배비는 무게에 따라 주문할 때 자동으로 계산해요. 1kg은 A4 175장쯤이에요. 제주·도서산간은 3,000~4,000원 더 들고, 퀵은 착불이에요."
    >
      <PriceTable
        head={['받는 방법', '금액']}
        rows={[
          { label: '우체국 택배', sub: '집 앞, 보통 다음 날', cells: [`${won(POST_PARCEL_TIERS[0].fee)}~`] },
          { label: 'GS25 반값택배', sub: '고르신 GS25에서 찾기, 약 4일, 5kg까지', cells: [`${won(GS_HALF_TIERS[0].fee)}~`] },
          { label: '방문 수령', sub: '다 되면 알림, 매장 앞 캐비닛', cells: [0] },
          { label: '포장비 · 안전봉투', sub: '방문 수령은 원하실 때만', cells: [ENVELOPE_PACKAGING_FEE] },
          { label: '포장비 · 상자', sub: '상자마다', cells: [PACKAGING_FEE] },
        ]}
      />
      <details className="mt-2 rounded-xl bg-ink-50 px-3 py-1">
        <summary className="cursor-pointer py-2 text-[13px] font-semibold text-ink-800">무게별 택배비 보기</summary>
        <div className="grid gap-4 pb-2 sm:grid-cols-2">
          <PriceTable head={['우체국 택배', '']} rows={upTo(POST_PARCEL_TIERS)} />
          <PriceTable head={['GS25 반값택배', '']} rows={upTo(GS_HALF_TIERS)} />
        </div>
      </details>
    </PriceCard>
  );
}
