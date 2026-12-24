import type { Consent } from '../../config/consents';

/** 주문서 동의 한 칸 — [필수]/[선택] 표시, 항목·목적·기간, 동의하지 않으면 어떻게 되는지 */
export default function ConsentField({
  consent,
  checked,
  testId,
  missing = false,
  disabledNote,
  link,
  onChange,
}: {
  consent: Consent;
  checked: boolean;
  testId: string;
  /** [결제하기]를 눌렀는데 빠뜨린 필수 항목 */
  missing?: boolean;
  /** 지금 고를 수 없는 까닭 — 있으면 체크를 막습니다 */
  disabledNote?: string;
  link?: { href: string; label: string };
  onChange: (checked: boolean) => void;
}) {
  return (
    <div
      data-testid={`${testId}-box`}
      className={`rounded-xl border px-3.5 py-3 ${missing ? 'border-rose-400 bg-rose-50 ring-1 ring-rose-400' : 'border-ink-100 bg-white'}`}
    >
      <label className={`flex items-start gap-2.5 ${disabledNote ? 'text-ink-400' : 'cursor-pointer text-ink-900'}`}>
        <input
          type="checkbox"
          checked={checked}
          disabled={Boolean(disabledNote)}
          onChange={(event) => onChange(event.target.checked)}
          data-testid={testId}
          aria-invalid={missing}
          aria-describedby={`${testId}-detail`}
          className="mt-0.5 h-5 w-5 shrink-0 rounded border-ink-200 text-brand-600 focus:ring-brand-500"
        />
        <span className="min-w-0 text-[13px] font-bold leading-relaxed">
          <span
            className={`mr-1.5 inline-block rounded px-1.5 text-[11px] ${consent.required ? 'bg-brand-600 text-white' : 'bg-ink-100 text-ink-600'}`}
          >
            {consent.required ? '필수' : '선택'}
          </span>
          {consent.title}
        </span>
      </label>
      <div id={`${testId}-detail`} className="mt-2 pl-[30px] text-[12px] leading-relaxed text-ink-600">
        {disabledNote && <p className="mb-1.5 font-semibold text-ink-800">{disabledNote}</p>}
        <dl className="space-y-1">
          {consent.rows.map((row) => (
            <div key={row.label} className="flex gap-2">
              <dt className="w-[52px] shrink-0 text-ink-400">{row.label}</dt>
              <dd className={`min-w-0 ${row.strong ? 'font-bold text-ink-900' : ''}`}>{row.text}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-1.5">{consent.note}</p>
        {link && (
          <a href={link.href} target="_blank" rel="noopener" className="mt-1 inline-block py-1 font-semibold underline underline-offset-4">
            {link.label}
          </a>
        )}
      </div>
    </div>
  );
}
