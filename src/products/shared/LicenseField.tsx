import { licenseLabel, licenseRow, type LicenseTrade } from '../../config/license';

/** 등록번호 칸과 [필수] 확인 — 등록한 업체만 광고할 수 있는 업종의 인쇄물에 씁니다 */
export default function LicenseField({
  id,
  item,
  trade,
  number,
  checked,
  error = null,
  onNumberChange,
  onCheckedChange,
}: {
  id: string;
  /** 만드는 것 — 명함, 전단지 */
  item: string;
  trade: LicenseTrade;
  number: string;
  /** 미리 체크해 두지 않습니다 */
  checked: boolean;
  /** 빠뜨리고 넘어가려 했을 때 보일 말 */
  error?: string | null;
  onNumberChange: (number: string) => void;
  onCheckedChange: (checked: boolean) => void;
}) {
  const row = licenseRow(trade);
  if (!row) return null;
  return (
    <section id={id} data-testid={id} className="card px-4 py-5 sm:px-5 md:px-6">
      <label htmlFor={`${id}-number`} className="opt-title">
        {row.label} 등록번호
      </label>
      <input
        id={`${id}-number`}
        data-testid={`${id}-number`}
        value={number}
        maxLength={40}
        aria-describedby={`${id}-note`}
        onChange={(event) => onNumberChange(event.target.value)}
        placeholder="등록증에 적힌 번호 그대로"
        className="field mt-2"
      />
      <p id={`${id}-note`} className="mt-1.5 text-[13px] text-ink-600">
        {row.paper}에 있어요. {item}에도 넣어 드려요.
      </p>
      <label className="mt-3 flex cursor-pointer items-start gap-2.5 text-[13px] leading-relaxed text-ink-700">
        <input
          type="checkbox"
          checked={checked}
          onChange={(event) => onCheckedChange(event.target.checked)}
          data-testid={`${id}-agree`}
          className="mt-0.5 h-5 w-5 shrink-0 rounded border-ink-200 text-brand-600 focus:ring-brand-500"
        />
        <span>
          <strong className="font-bold text-ink-900">[필수]</strong> {licenseLabel(item)}
        </span>
      </label>
      {error && (
        <p role="alert" data-testid={`${id}-error`} className="mt-2 text-[13px] font-bold text-rose-600">
          {error}
        </p>
      )}
    </section>
  );
}
