import type { ReactNode } from 'react';
import Uploader, { type UploadedFileMeta } from '../../components/Uploader';
import { CARD_FILE_USE, type CardFileUse } from '../../config/business-card';

export const FILE_USE_ERROR = '올린 파일로 무엇을 할지 골라 주세요.';

/** [직접 만들기] 안의 완성된 명함 파일 — 올리면 그대로 인쇄할지, 내 정보만 바꿀지 고릅니다 (12-25 영민님). */
export default function OwnFileFields({
  file,
  onFileChange,
  use,
  onUseChange,
  warned,
  copyright,
}: {
  file: UploadedFileMeta | null;
  onFileChange: (file: UploadedFileMeta | null) => void;
  use: CardFileUse | null;
  onUseChange: (use: CardFileUse) => void;
  /** 고르지 않고 넘어가려 했을 때 */
  warned: boolean;
  /** 저작권 확인 칸 — 파일을 올린 뒤에만 */
  copyright: ReactNode;
}) {
  const footer = file && (
    <>
      <div id="card-file-use" data-testid="card-file-use" className="border-t border-ink-100 px-5 py-4 md:px-6">
        <p id="card-file-use-title" className="text-[13px] font-bold text-ink-900">
          이 파일로 무엇을 할까요?
        </p>
        <div className="mt-2 grid gap-2 sm:grid-cols-2" role="radiogroup" aria-labelledby="card-file-use-title">
          {(Object.keys(CARD_FILE_USE) as CardFileUse[]).map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={use === value}
              data-testid={`card-file-use-${value}`}
              onClick={() => onUseChange(value)}
              className={`rounded-xl border px-3.5 py-3 text-left transition ${
                use === value ? 'border-brand-500 bg-brand-50 ring-1 ring-brand-500' : 'border-ink-200 bg-white hover:border-ink-300'
              }`}
            >
              <span className="block text-[13px] font-extrabold text-ink-900">{CARD_FILE_USE[value].label}</span>
              <span className="mt-1 block text-[12px] leading-relaxed text-ink-600">{CARD_FILE_USE[value].hint}</span>
            </button>
          ))}
        </div>
        {warned && !use && (
          <p role="alert" data-testid="card-file-use-error" className="mt-2 text-[12px] font-bold text-rose-600">
            {FILE_USE_ERROR}
          </p>
        )}
      </div>
      {copyright}
    </>
  );
  return <Uploader variant="card" file={file} pages={1} onFileChange={onFileChange} onPagesChange={() => undefined} footer={footer} />;
}
