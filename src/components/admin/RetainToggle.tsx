import { useState } from 'react';

/**
 * 사장님 전용 [보관] 체크 — 손님이 (선택) 보관에 동의하면 켜진 채 시작합니다. 켜 두면 4개월 자동 파기에서 빠지고, 마지막 주문 3년 뒤나 탈퇴 때 손님 정보와 함께 지워집니다.
 * 동의한 주문만 켤 수 있습니다(DB도 같은 규칙으로 막습니다).
 */
export default function RetainToggle({
  retained,
  consent,
  testId,
  onChange,
  onNotice,
}: {
  retained: boolean;
  consent: boolean;
  testId?: string;
  onChange: (retain: boolean) => Promise<void>;
  onNotice: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const disabled = busy || (!consent && !retained);

  async function toggle(next: boolean) {
    setBusy(true);
    try {
      await onChange(next);
      onNotice(next ? '보관으로 표시했어요. 마지막 주문 3년 뒤 손님 정보와 함께 지워집니다.' : '보관을 풀었어요. 파기 예정일에 함께 지워집니다.');
    } catch (error) {
      onNotice(error instanceof Error ? error.message : '보관 여부를 바꾸지 못했어요.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <label
      className={`ml-1.5 inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${
        retained ? 'border-brand-300 bg-brand-50 text-brand-700' : 'border-ink-200 bg-white text-ink-500'
      } ${disabled ? 'opacity-60' : 'cursor-pointer'}`}
      title={consent ? '체크하면 마지막 주문 3년 뒤까지 보관합니다. 탈퇴하면 바로 지웁니다.' : '손님이 주문 때 보관에 동의하지 않은 주문입니다.'}
    >
      <input
        type="checkbox"
        checked={retained}
        disabled={disabled}
        onChange={(event) => void toggle(event.target.checked)}
        data-testid={testId}
        className="h-3 w-3 rounded border-ink-300 text-brand-600"
      />
      {consent || retained ? '보관(파기 예외)' : '보관 동의 없음'}
    </label>
  );
}
