/** 한 화면 안에서 내용을 나눠 보는 탭 (가격표·안내·약관) — 머리의 파란 바탕에 이어집니다 */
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
    <div className="bg-brand-600 pt-1.5 lg:py-8">
      <div className="container-page">
      <div role="group" aria-label={label} className="flex rounded-[26px] bg-brand-deep p-1 lg:max-w-lg">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            aria-pressed={tab.id === value}
            data-testid={`${testIdPrefix}-${tab.id}`}
            onClick={() => onChange(tab.id)}
            className={`min-w-0 flex-1 truncate rounded-[22px] px-1 py-3 text-[14px] transition ${
              tab.id === value ? 'bg-white font-extrabold text-brand-600' : 'font-semibold text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>
      </div>
      <div className="sheet-top mt-5" />
    </div>
  );
}
