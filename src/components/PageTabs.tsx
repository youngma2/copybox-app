/** 한 화면 안에서 내용을 나눠 보는 탭 (가격표·안내) */
export default function PageTabs<T extends string>({
  label,
  tabs,
  value,
  testIdPrefix,
  onChange,
}: {
  label: string;
  tabs: { id: T; label: string }[];
  value: T;
  testIdPrefix: string;
  onChange: (next: T) => void;
}) {
  return (
    <div className="container-page pt-4 lg:pt-10">
      <div role="group" aria-label={label} className="flex gap-1 rounded-2xl bg-ink-100/60 p-1 lg:max-w-lg">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            aria-pressed={tab.id === value}
            data-testid={`${testIdPrefix}-${tab.id}`}
            onClick={() => onChange(tab.id)}
            className={`min-w-0 flex-1 truncate rounded-xl px-1 py-2.5 text-[13px] transition ${
              tab.id === value ? 'bg-white font-extrabold text-brand-700 shadow-card' : 'font-semibold text-ink-600'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>
    </div>
  );
}
