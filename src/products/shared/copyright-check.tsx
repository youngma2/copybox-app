import { useEffect, useState } from 'react';
import { COPYRIGHT_ERROR, COPYRIGHT_LABEL, COPYRIGHT_NOTE } from '../../config/copyright';

const FIELD_ID = 'copyright-check';

function scrollToField() {
  window.setTimeout(() => {
    document.getElementById(FIELD_ID)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, 140);
}

/**
 * 파일 저작권 확인 — 올린 파일이 있으면 체크해야 다음 단계·주문으로 넘어갑니다.
 * 파일을 모두 빼면(다시 주문·새 주문 포함) 체크도 풀립니다.
 */
export function useCopyrightCheck({
  kind,
  hasFiles,
  fileStep,
  current,
  go,
}: {
  kind: keyof typeof COPYRIGHT_NOTE;
  hasFiles: boolean;
  /** 파일을 올리는 단계 번호 */
  fileStep: number;
  current: number;
  go: (step: number) => void;
}) {
  const [checked, setChecked] = useState(false);
  const [warned, setWarned] = useState(false);
  const missing = hasFiles && !checked;

  useEffect(() => {
    if (hasFiles) return;
    setChecked(false);
    setWarned(false);
  }, [hasFiles]);

  /** 파일 단계로 돌아가 체크 칸을 보여 줍니다. */
  function fix() {
    setWarned(true);
    if (current !== fileStep) go(fileStep);
    scrollToField();
  }

  const field = (
    <div id={FIELD_ID} data-testid="copyright-field" className="border-t border-ink-100 bg-ink-50/60 px-5 py-4 md:px-6">
      <label className="flex cursor-pointer items-start gap-2.5 text-[13px] leading-relaxed text-ink-700">
        <input
          type="checkbox"
          checked={checked}
          onChange={(event) => setChecked(event.target.checked)}
          data-testid="copyright-agree"
          aria-describedby="copyright-note"
          aria-invalid={warned && missing}
          className="mt-0.5 h-5 w-5 shrink-0 rounded border-ink-200 text-brand-600 focus:ring-brand-500"
        />
        <span>
          <strong className="font-bold text-ink-900">[필수]</strong> {COPYRIGHT_LABEL}
        </span>
      </label>
      <p id="copyright-note" className="mt-1.5 pl-[30px] text-[12px] leading-relaxed text-ink-500">
        {COPYRIGHT_NOTE[kind]}
      </p>
      {warned && missing && (
        <p role="alert" data-testid="copyright-error" className="mt-1.5 pl-[30px] text-[12px] font-bold text-rose-600">
          {COPYRIGHT_ERROR}
        </p>
      )}
    </div>
  );

  return {
    field,
    confirmed: hasFiles && checked,
    /** 주문서에 넘기는 안내 — 체크가 빠졌을 때만 */
    issue: missing ? { message: COPYRIGHT_ERROR, onFix: fix } : null,
    /** 단계 이동 — 파일 단계에서 체크 없이 앞으로 넘어가지 못하게 합니다. */
    goStep(next: number) {
      if (missing && current === fileStep && next > fileStep) fix();
      else go(next);
    },
  };
}
