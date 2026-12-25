import { LICENSE_TRADES, type LicenseTrade } from '../../config/license';

/** 처음 화면 — 등록번호가 필요한 업종. 누르면 다음 단계에 번호 칸이 생깁니다 */
export default function LicensePick({ value, onChange }: { value: LicenseTrade | null; onChange: (trade: LicenseTrade | null) => void }) {
  return (
    <section className="card px-4 py-5 sm:px-5 md:px-6" data-testid="card-license-pick" aria-labelledby="card-license-pick-title">
      <p id="card-license-pick-title" className="opt-title">
        등록번호가 필요한 명함
      </p>
      <div className="mt-2.5 grid grid-cols-3 gap-2" role="group" aria-labelledby="card-license-pick-title">
        {LICENSE_TRADES.map((row) => (
          <button
            key={row.id}
            type="button"
            aria-pressed={value === row.id}
            data-testid={`card-license-${row.id}`}
            onClick={() => onChange(value === row.id ? null : row.id)}
            className={`min-w-0 px-2 py-3 text-center text-[14px] font-extrabold ${value === row.id ? 'pick-on' : 'pick'}`}
          >
            {row.label}
          </button>
        ))}
      </div>
      <p className="mt-2 text-[13px] text-ink-600">해당하면 눌러 주세요. 다음 단계에서 번호를 적어요.</p>
    </section>
  );
}
