import { useState } from 'react';
import { won } from '../../lib/format';
import { kgText } from '../../lib/describe';
import { orderParcelEstimate } from '../../lib/parcel-accuracy';
import { store, type OrderWithCustomer } from '../../lib/storage';

interface ParcelRecordFormProps {
  order: OrderWithCustomer;
  onSaved: () => void;
  onNotice: (message: string) => void;
}

/** 부칠 때 실제 무게·상자 수·낸 택배비 적기 — 어림과 비교해 기준값을 고치는 데 씁니다 */
export default function ParcelRecordForm({ order, onSaved, onNotice }: ParcelRecordFormProps) {
  const estimate = orderParcelEstimate(order);
  const record = order.parcelRecord;
  const [kg, setKg] = useState(record ? String(record.actualGrams / 1000) : '');
  const [boxes, setBoxes] = useState(String(record?.actualBoxes ?? estimate?.boxes ?? 1));
  const [fee, setFee] = useState(record ? String(record.actualFee) : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!estimate) return null;
  const est = estimate;

  async function save() {
    setError(null);
    const grams = Math.round(Number(kg.replace(',', '.')) * 1000);
    const boxCount = Number(boxes);
    const paid = Number(fee.replace(/[^0-9]/g, ''));
    if (!Number.isFinite(grams) || grams < 1 || grams > 1500000) return setError('실제 무게를 kg으로 적어 주세요. 예: 1.35');
    if (!Number.isInteger(boxCount) || boxCount < 1 || boxCount > 50) return setError('상자·봉투 수는 1~50개로 적어 주세요.');
    if (!fee.trim() || !Number.isFinite(paid) || paid > 1000000) return setError('실제 낸 택배비를 원 단위로 적어 주세요.');
    setBusy(true);
    try {
      await store.recordParcel(order.id, {
        actualBoxes: boxCount,
        actualGrams: grams,
        actualFee: paid,
        estimate: { boxes: est.boxes, perBoxGrams: est.perBoxGrams, grams: est.grams, envelope: est.envelope, fee: est.fee },
      });
      onNotice('실제 택배 기록을 남겼어요. [택배 예측] 탭에서 어림과 비교해 볼 수 있어요.');
      onSaved();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '기록하지 못했어요.');
    } finally {
      setBusy(false);
    }
  }

  const input = 'num w-full rounded-lg border border-ink-200 bg-white px-2 py-1.5 text-[12px] font-semibold text-ink-900 outline-none focus:border-brand-500';
  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50/50 px-3 py-2.5" data-testid="parcel-record">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] font-bold text-amber-800">📦 부칠 때 실제 값 적기</p>
        <p className="num text-[10px] text-amber-700">
          어림: {est.boxes > 1 ? `상자 ${est.boxes}개 · ` : est.envelope ? '봉투 · ' : '상자 · '}
          {kgText(est.grams)} · 택배비 {won(est.fee)}
        </p>
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2">
        <label className="text-[10px] font-semibold text-ink-500">
          실제 무게(kg, 모두 더해)
          <input className={input} inputMode="decimal" value={kg} onChange={(e) => setKg(e.target.value)} placeholder="1.35" data-testid="parcel-kg" />
        </label>
        <label className="text-[10px] font-semibold text-ink-500">
          상자·봉투 수
          <input className={input} inputMode="numeric" value={boxes} onChange={(e) => setBoxes(e.target.value)} data-testid="parcel-boxes" />
        </label>
        <label className="text-[10px] font-semibold text-ink-500">
          낸 택배비(원)
          <input className={input} inputMode="numeric" value={fee} onChange={(e) => setFee(e.target.value)} placeholder={String(est.fee)} data-testid="parcel-fee" />
        </label>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void save()}
          disabled={busy}
          data-testid="parcel-save"
          className="rounded-lg bg-ink-900 px-3 py-1.5 text-[11px] font-bold text-white disabled:opacity-50"
        >
          {busy ? '저장 중…' : record ? '다시 적기' : '기록하기'}
        </button>
        {record && (
          <span className="num text-[10px] text-ink-500" data-testid="parcel-recorded">
            적음: {kgText(record.actualGrams)} · {record.actualBoxes}개 · {won(record.actualFee)}
            {record.actualFee > record.estimate.fee ? ` (덜 받음 ${won(record.actualFee - record.estimate.fee)})` : ''}
          </span>
        )}
      </div>
      {error && <p className="mt-1 text-[10px] font-medium text-rose-600">{error}</p>}
    </div>
  );
}
