import { REFUSED_CARDS, REFUSE_NOTE, REFUSE_TITLE } from '../../config/refuse';

/** 받지 않는 명함 — 처음 화면에는 늘, 적은 업종이 걸리면 결제 전에 한 번 더 */
export default function RefuseNote({ found = null }: { found?: string | null }) {
  return (
    <aside
      role={found ? 'alert' : undefined}
      data-testid={found ? 'card-refuse-found' : 'card-refuse'}
      className={`flex items-start gap-3 rounded-2xl border px-4 py-4 sm:px-5 ${found ? 'border-rose-300 bg-rose-50' : 'border-ink-200 bg-white'}`}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" className="h-7 w-7 shrink-0 text-rose-600" fill="none" stroke="currentColor" strokeWidth="2.4">
        <circle cx="12" cy="12" r="9" />
        <path d="m5.6 5.6 12.8 12.8" />
      </svg>
      <div className="min-w-0 break-keep">
        <p className="text-[15px] font-extrabold text-ink-900">{found ? `${found} 명함은 만들지 않아요` : REFUSE_TITLE}</p>
        {!found && (
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {REFUSED_CARDS.map((row) => (
              <li key={row.label} className="rounded-full bg-ink-100 px-2.5 py-1 text-[13px] font-semibold text-ink-800">
                {row.label}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-[13px] text-ink-600">{REFUSE_NOTE}</p>
      </div>
    </aside>
  );
}
