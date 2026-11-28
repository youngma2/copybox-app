/** 이력에서 '다시 주문'을 눌렀을 때 옵션을 불러온 안내 */
export default function ReorderHint({ orderNumber, onDismiss }: { orderNumber: string; onDismiss: () => void }) {
  return (
    <div
      data-testid="reorder-hint"
      className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-200 bg-brand-50 px-3.5 py-2.5"
    >
      <p className="min-w-0 break-words text-[12px] font-semibold text-brand-800">
        접수번호 <span className="num">{orderNumber}</span>의 옵션을 불러왔어요. 파일만 다시 올려 주세요.
      </p>
      <button
        type="button"
        onClick={onDismiss}
        className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-bold text-brand-700 shadow-card"
      >
        닫기
      </button>
    </div>
  );
}
