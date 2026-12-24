import { won } from '../../lib/format';
import {
  GS_HALF_NOTE,
  GS_HALF_TIERS,
  PACKAGING_FEE,
  ENVELOPE_PACKAGING_FEE,
  PARCEL_BASIS,
  POST_PARCEL_TIERS,
  SHIPPING_EXTRA_NOTE,
  STORE_PICKUP_NOTE,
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
          + 포장비 안전봉투 {won(ENVELOPE_PACKAGING_FEE)} · 상자마다 <span data-testid="packaging-fee">{won(PACKAGING_FEE)}</span>
        </span>
      </div>
      <p className="mt-3 text-[12px] font-semibold text-ink-800">우체국 택배 (기본) · 집 앞 · 보통 다음 날</p>
      <TierList tiers={POST_PARCEL_TIERS} testId="post-tiers" />
      <p className="mt-3 text-[12px] font-semibold text-ink-800">GS25 반값택배 (선택) · 고르신 GS25에서 찾기 · 5kg까지</p>
      <TierList tiers={GS_HALF_TIERS} testId="gs-half-tiers" />
      <p className="mt-2 break-words text-[10px] leading-relaxed text-amber-700">{GS_HALF_NOTE}</p>
      <p className="mt-3 text-[12px] font-semibold text-ink-800">
        매장 방문 수령 (선택) · 택배비 <span className="num">{won(0)}</span>
      </p>
      <p className="mt-1 break-words text-[10px] leading-relaxed text-ink-500">{STORE_PICKUP_NOTE} 포장을 고르시면 포장비만 더해져요.</p>
      <p className="mt-2.5 break-words text-[10px] leading-relaxed text-ink-400">
        무게는 주문 내용으로 어림합니다 (A4 1장 {PARCEL_BASIS.sheetGrams}g · 제본 1권 {PARCEL_BASIS.bindingVolumeGrams}g, {PARCEL_BASIS.marginPercent}% 여유 · 봉투·박스 포함). A4 {PARCEL_BASIS.boxCapacitySheets.toLocaleString("ko-KR")}장(제본한 책은 더 적게)을 넘으면 상자를 나눠 상자마다 받아요.
        예: A4 약 175장까지 1kg. {SHIPPING_EXTRA_NOTE} 퀵은 착불이에요.
      </p>
    </div>
  );
}
