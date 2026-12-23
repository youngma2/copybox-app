import { won } from '../../lib/format';
import { kgText } from '../../lib/describe';
import { formatOrderDate } from '../../lib/order';
import { MIN_RECORDS_FOR_SUGGESTION, parcelAccuracy } from '../../lib/parcel-accuracy';
import { PARCEL_BASIS } from '../../config/delivery';
import type { OrderWithCustomer } from '../../lib/storage';

const pct = (ratio: number) => `${ratio >= 1 ? '+' : ''}${Math.round((ratio - 1) * 100)}%`;

/** 택배 예측 — 적어 둔 실제 무게·상자·택배비와 어림을 비교하고, 기준값을 고칠 값을 제안합니다(자동 변경 없음) */
export default function ParcelAccuracy({ orders }: { orders: OrderWithCustomer[] }) {
  const result = parcelAccuracy(orders);
  const B = PARCEL_BASIS;
  return (
    <div className="space-y-3" data-testid="parcel-accuracy">
      <div className="card px-4 py-3.5">
        <p className="text-[13px] font-extrabold text-ink-900">택배 예측 맞추기</p>
        <p className="mt-1 text-[11px] leading-relaxed text-ink-500">
          부칠 때 주문 카드의 [📦 부칠 때 실제 값 적기]에 무게·상자 수·낸 택배비를 적으면 여기서 어림과 비교해요. 기록이{' '}
          {MIN_RECORDS_FOR_SUGGESTION}건 넘게 모이면 기준값을 얼마로 고치면 좋을지 알려 드려요. 손님 요금이 바뀌는 일이라 자동으로 바꾸지
          않고, 확인해 주시면 바꿔요.
        </p>
        <p className="num mt-2 text-[10px] text-ink-400">
          지금 기준값: A4 1장 {B.sheetGrams}g · 제본 1권 {B.bindingVolumeGrams}g · 여유 {B.marginPercent}% · 봉투 {B.envelopeGrams}g · 박스{' '}
          {B.boxGrams}g · 2kg 넘으면 상자 · 한 상자 A4 {B.boxCapacitySheets.toLocaleString('ko-KR')}장분 · 포장비 봉투{' '}
          {won(B.packagingEnvelopeFee)} / 상자마다 {won(B.packagingBoxFee)}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          ['기록', `${result.count}건`],
          ['실제 ÷ 어림 (가운데)', result.medianRatio === null ? '-' : pct(result.medianRatio)],
          ['택배비 덜 받음', `${result.underCharged}건 · ${won(result.underChargedWon)}`],
          ['상자 더 듦 / 덜 듦', `${result.boxMore} / ${result.boxLess}건`],
        ].map(([label, value]) => (
          <div key={label} className="card px-3 py-2.5">
            <p className="text-[10px] font-semibold text-ink-400">{label}</p>
            <p className="num mt-0.5 text-[15px] font-extrabold text-ink-900">{value}</p>
          </div>
        ))}
      </div>

      <div className="card px-4 py-3" data-testid="parcel-suggestions">
        <p className="text-[12px] font-bold text-ink-800">제안</p>
        {result.count < MIN_RECORDS_FOR_SUGGESTION ? (
          <p className="mt-1 text-[11px] text-ink-500">
            기록이 {MIN_RECORDS_FOR_SUGGESTION}건 모이면 제안해요 (지금 {result.count}건).
          </p>
        ) : (
          <ul className="mt-1 list-disc space-y-1 pl-4 text-[11px] text-ink-700">
            {result.suggestions.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        )}
      </div>

      {result.rows.length > 0 && (
        <div className="card overflow-x-auto px-2 py-2">
          <table className="num w-full min-w-[560px] text-left text-[11px]">
            <thead className="text-[10px] text-ink-400">
              <tr>
                <th className="px-2 py-1">주문</th>
                <th className="px-2 py-1">적은 날</th>
                <th className="px-2 py-1">어림</th>
                <th className="px-2 py-1">실제</th>
                <th className="px-2 py-1">무게 차이</th>
                <th className="px-2 py-1">택배비 (받음 → 냄)</th>
              </tr>
            </thead>
            <tbody>
              {result.rows.map((row) => (
                <tr key={row.orderId} className="border-t border-ink-100" data-testid="parcel-accuracy-row">
                  <td className="px-2 py-1.5 font-semibold text-ink-800">{row.orderNumber}</td>
                  <td className="px-2 py-1.5 text-ink-500">{formatOrderDate(row.record.recordedAt)}</td>
                  <td className="px-2 py-1.5">
                    {row.record.estimate.boxes}개 · {kgText(row.record.estimate.grams)}
                  </td>
                  <td className="px-2 py-1.5">
                    {row.record.actualBoxes}개 · {kgText(row.record.actualGrams)}
                  </td>
                  <td className={`px-2 py-1.5 font-bold ${row.ratio > 1 ? 'text-rose-600' : 'text-ink-600'}`}>{pct(row.ratio)}</td>
                  <td className={`px-2 py-1.5 ${row.feeGap > 0 ? 'font-bold text-rose-600' : 'text-ink-600'}`}>
                    {won(row.record.estimate.fee)} → {won(row.record.actualFee)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
