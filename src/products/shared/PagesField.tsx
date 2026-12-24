import type { ReactNode } from 'react';
import { MAX_PAGES, MIN_PAGES } from '../../config/pricing';
import { Stepper } from './Fields';

/** 쪽수 직접 입력 체크 — 체크해야만 쪽수를 고칠 수 있습니다. */
export function ManualPagesCheck({
  id,
  checked,
  onChange,
}: {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label htmlFor={id} className="inline-flex cursor-pointer items-center gap-2 py-1 text-[13px] font-semibold text-ink-700">
      <input
        id={id}
        data-testid={id}
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="h-[18px] w-[18px] shrink-0 rounded border-ink-200 text-brand-600 focus:ring-brand-500"
      />
      직접 입력
    </label>
  );
}

/** 쪽수 칸 오른쪽 위 표시 */
export function PagesBadge({ manual, auto, autoLabel }: { manual: boolean; auto: boolean; autoLabel: string }) {
  if (manual) return <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-600">직접 입력</span>;
  if (auto) return <span className="rounded-full bg-mint/10 px-2 py-0.5 text-[10px] font-bold text-mint">{autoLabel}</span>;
  return null;
}

/** 직접 입력을 체크하지 않았을 때 어떻게 하면 되는지 */
export function pagesHint({ manual, auto, hasFile }: { manual: boolean; auto: boolean; hasFile: boolean }): ReactNode {
  if (manual) return '적은 쪽수로 계산해요. 체크를 풀면 파일 쪽수로 돌아가요.';
  if (auto) return '파일에서 센 쪽수예요. 고치려면 [직접 입력]을 체크하세요.';
  if (hasFile) {
    return <span className="font-bold text-amber-700">쪽수를 세지 못한 파일이 있어요. [직접 입력]을 체크하고 전체 쪽수를 적어 주세요.</span>;
  }
  return '파일을 올리면 자동으로 채워져요. 파일 없이 적으려면 [직접 입력]을 체크하세요.';
}

/** 페이지 수 — 파일에서 센 값으로 잠겨 있고, [직접 입력]을 체크해야 고칠 수 있습니다. */
export default function PagesField({
  testIdPrefix = '',
  pages,
  manual,
  auto,
  hasFile,
  onPages,
  onManual,
}: {
  testIdPrefix?: string;
  pages: number;
  manual: boolean;
  /** 올린 파일의 쪽수를 모두 셌는지 */
  auto: boolean;
  hasFile: boolean;
  onPages: (pages: number) => void;
  onManual: (manual: boolean) => void;
}) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-[13px] font-bold text-ink-800">페이지 수</span>
        <PagesBadge manual={manual} auto={auto} autoLabel="자동 인식" />
      </div>
      <Stepper
        value={pages}
        min={MIN_PAGES}
        max={MAX_PAGES}
        disabled={!manual}
        onChange={onPages}
        label="페이지 수"
        testId={`${testIdPrefix}pages-input`}
      />
      <div className="mt-1.5">
        <ManualPagesCheck id={`${testIdPrefix}pages-manual`} checked={manual} onChange={onManual} />
      </div>
      <p className="mt-0.5 text-[11px] leading-relaxed text-ink-500" data-testid={`${testIdPrefix}pages-hint`}>
        {pagesHint({ manual, auto, hasFile })}
      </p>
    </div>
  );
}
