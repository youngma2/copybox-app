import { ENVELOPE_PACKAGING_FEE, FAR_FEES, GS_FAR_EXTRA, GS_HALF_TIERS, PACKAGING_FEE, POST_PARCEL_TIERS, type ParcelTier } from '../../config/delivery';
import { won } from '../../lib/format';
import { PriceCard, PriceTable } from './PriceParts';

const kg = (grams: number) => (grams >= 1000 ? `${grams / 1000}kg` : `${grams}g`);
const upTo = (tiers: ParcelTier[], ...extras: number[]) =>
  tiers.map((tier) => ({ label: `${kg(tier.maxGrams)}까지`, cells: [tier.fee, ...extras.map((extra) => tier.fee + extra)] }));

/** 택배비와 포장비 (A4 · 잉크 가격표 공통) — 흔한 것만 먼저 보이고 무게별 요금은 접어 둡니다 */
export default function ShippingTable() {
  return (
    <PriceCard
      title="택배비와 포장비"
      testId="shipping-table"
    >
      <div className="mt-2 rounded-xl bg-ink-50 px-3 py-2.5" data-testid="far-fees">
        <p className="text-[14px] font-extrabold text-ink-900">제주·도서산간 추가 요금</p>
        <ul className="mt-1.5 space-y-1.5 text-[13px]">
          {FAR_FEES.map((fee) => (
            <li key={fee.method}>
              <span className="flex justify-between gap-3 font-bold text-ink-900">
                <span>{fee.method}</span>
                <span className="num whitespace-nowrap">{fee.text}</span>
              </span>
              <span className="block text-[11px] text-ink-600">{fee.sub}</span>
            </li>
          ))}
        </ul>
      </div>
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
          <PriceTable head={['GS25 반값택배', '육지', '제주·섬']} rows={upTo(GS_HALF_TIERS, GS_FAR_EXTRA)} />
        </div>
      </details>
    </PriceCard>
  );
}
