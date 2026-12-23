import { won } from '../../lib/format';
import {
  GS_HALF_NOTE,
  GS_HALF_TIERS,
  PACKAGING_FEE,
  PARCEL_WEIGHT,
  POST_PARCEL_TIERS,
  SHIPPING_EXTRA_NOTE,
  type ParcelTier,
} from '../../config/delivery';

const kg = (grams: number) => (grams >= 1000 ? `${grams / 1000}kg` : `${grams}g`);

function TierList({ tiers, testId }: { tiers: ParcelTier[]; testId: string }) {
  return (
    <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]" data-testid={testId}>
      {tiers.map((tier) => (
        <li key={tier.maxGrams} className="flex justify-between gap-2 text-ink-600">
          <span>~{kg(tier.maxGrams)}</span>
          <span className="num font-semibold text-ink-900">{won(tier.fee)}</span>
        </li>
      ))}
    </ul>
  );
}

/** 무게별 택배비 표 — 우체국 등기소포(기본) · GS25 반값택배(선택) + 포장비 (A4 · 잉크 단가표 공통) */
export default function ShippingTable() {
  return (
    <div className="card min-w-0 p-4 sm:p-5" data-testid="shipping-table">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[14px] font-bold text-ink-900">택배비 (무게별 실제 요금)</h3>
        <span className="rounded-full bg-ink-50 px-2 py-0.5 text-[10px] font-bold text-ink-500">
          + 포장비 <span data-testid="packaging-fee">{won(PACKAGING_FEE)}</span>
        </span>
      </div>
      <p className="mt-3 text-[12px] font-semibold text-ink-800">우체국 택배 (기본) · 집 앞 · 보통 다음 날</p>
      <TierList tiers={POST_PARCEL_TIERS} testId="post-tiers" />
      <p className="mt-3 text-[12px] font-semibold text-ink-800">GS25 반값택배 (선택) · 고르신 GS25에서 찾기 · 5kg까지</p>
      <TierList tiers={GS_HALF_TIERS} testId="gs-half-tiers" />
      <p className="mt-2 break-words text-[10px] leading-relaxed text-amber-700">{GS_HALF_NOTE}</p>
      <p className="mt-2.5 break-words text-[10px] leading-relaxed text-ink-400">
        무게는 주문 내용으로 어림합니다 (A4 1장 {PARCEL_WEIGHT.sheet}g · 제본 1권 {PARCEL_WEIGHT.bindingVolume}g · 봉투·박스 포함).
        예: A4 190장까지 약 1kg. {SHIPPING_EXTRA_NOTE} 퀵은 착불이고, 매장 방문 수령은 받지 않습니다.
      </p>
    </div>
  );
}
