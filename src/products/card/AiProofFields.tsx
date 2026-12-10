import {
  AI_CREDIT_NOTICE,
  AI_PROOF,
  AI_PROOF_MODE_HINT,
  AI_PROOF_MODE_LABEL,
  type AiProofMode,
  type CardProofSource,
} from '../../config/ai-proof';
import { useState } from 'react';
import { fileSize } from '../../lib/format';

export interface AiAttachment {
  role: 'logo' | 'sample';
  file: File;
}

/** 명함 시안 받는 방법 — [자동 시안] / [직접 만들기] (영민님 결정 12-10, 주문당 총 3회) */
export default function AiProofFields({
  source,
  mode,
  manualRequest,
  attachments,
  onChange,
  onAttachmentsChange,
}: {
  source: CardProofSource;
  mode: AiProofMode;
  manualRequest: string;
  attachments: AiAttachment[];
  onChange: (next: { proofSource?: CardProofSource; aiMode?: AiProofMode; manualRequest?: string }) => void;
  onAttachmentsChange: (next: AiAttachment[]) => void;
}) {
  const [fileError, setFileError] = useState<string | null>(null);
  if (!AI_PROOF.enabled) return null;
  const logo = attachments.find((row) => row.role === 'logo') ?? null;
  const sample = attachments.find((row) => row.role === 'sample') ?? null;

  function setFile(role: AiAttachment['role'], file: File | null) {
    const rest = attachments.filter((row) => row.role !== role);
    setFileError(null);
    if (file && file.size > AI_PROOF.attachMaxBytes) {
      setFileError(`파일은 ${fileSize(AI_PROOF.attachMaxBytes)}까지 올릴 수 있어요.`);
      return;
    }
    onAttachmentsChange(file ? [...rest, { role, file }] : rest);
  }

  const isPhoto = (file: File | undefined) => Boolean(file && /^image\/(jpeg|png|webp)$/.test(file.type));

  return (
    <section className="card px-4 py-5 sm:px-5 md:px-6" data-testid="card-ai-proof" aria-labelledby="card-ai-proof-title">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <h3 id="card-ai-proof-title" className="text-[15px] font-bold tracking-tight text-ink-900">
          시안 받는 방법
        </h3>
        <span className="text-[11px] text-ink-400">추가 금액 없음</span>
      </div>

      {AI_PROOF.offerDesigner && (
        <div className="mt-3 grid grid-cols-2 gap-1.5">
          {(['ai', 'designer'] as CardProofSource[]).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={source === value}
              data-testid={`card-proof-source-${value}`}
              onClick={() => onChange({ proofSource: value })}
              className={`rounded-lg border px-3 py-2 text-[12px] font-bold ${source === value ? 'border-brand-500 bg-brand-50 text-brand-800' : 'border-ink-200 bg-white text-ink-700'}`}
            >
              {value === 'ai' ? '매장에서 시안 만들기' : '디자이너 시안'}
            </button>
          ))}
        </div>
      )}

      {source === 'ai' && (
        <>
          <div className="mt-3 grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="시안 받는 방법">
            {(['auto', 'manual'] as AiProofMode[]).map((value) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={mode === value}
                data-testid={`card-ai-mode-${value}`}
                onClick={() => onChange({ aiMode: value })}
                className={`rounded-xl border px-3.5 py-3 text-left transition ${
                  mode === value ? 'border-brand-500 bg-brand-50 ring-1 ring-brand-500' : 'border-ink-200 bg-white hover:border-ink-300'
                }`}
              >
                <span className="block text-[13px] font-extrabold text-ink-900">{AI_PROOF_MODE_LABEL[value]}</span>
                <span className="mt-1 block text-[11px] leading-relaxed text-ink-500">{AI_PROOF_MODE_HINT[value]}</span>
              </button>
            ))}
          </div>

          {mode === 'manual' && (
            <div className="mt-3">
              <label htmlFor="card-ai-manual" className="mb-1 block text-[11px] font-semibold text-ink-700">
                원하는 배경 · 색 · 배치 (직접 만들기)
              </label>
              <textarea
                id="card-ai-manual"
                data-testid="card-ai-manual"
                rows={3}
                value={manualRequest}
                maxLength={500}
                onChange={(event) => onChange({ manualRequest: event.target.value })}
                placeholder="예) 남색 바탕에 흰 글씨, 이름은 왼쪽 위에 크게, 오른쪽 아래에 로고"
                className="field resize-none !py-2 !text-[12px]"
              />
            </div>
          )}

          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {(
              [
                { role: 'logo', label: '로고 파일 (선택)', hint: '.ai · .pdf · .svg 는 그대로, 사진·JPG·PNG 는 깨끗하게 다듬어 써요.', accept: 'image/*,.pdf,.ai,.svg,.eps', current: logo },
                { role: 'sample', label: '지금 쓰는 명함 사진 (선택)', hint: '찍어 올리면 글자를 읽고 비슷한 배치로 만들어요.', accept: 'image/*', current: sample },
              ] as const
            ).map((slot) => (
              <div key={slot.role} className="rounded-lg border border-ink-100 bg-ink-50/40 px-3 py-2.5">
                <p className="text-[11px] font-semibold text-ink-700">{slot.label}</p>
                <p className="mt-0.5 text-[10px] leading-relaxed text-ink-500">{slot.hint}</p>
                {slot.current ? (
                  <p className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-ink-700">
                    <span className="min-w-0 truncate">{slot.current.file.name}</span>
                    <button type="button" onClick={() => setFile(slot.role, null)} className="shrink-0 text-[11px] font-semibold text-rose-600">
                      빼기
                    </button>
                  </p>
                ) : (
                  <input
                    type="file"
                    accept={slot.accept}
                    data-testid={`card-ai-${slot.role}`}
                    onChange={(event) => {
                      setFile(slot.role, event.target.files?.[0] ?? null);
                      event.target.value = '';
                    }}
                    className="mt-1.5 block w-full text-[11px]"
                  />
                )}
                {slot.role === 'logo' && isPhoto(slot.current?.file) && (
                  <p className="mt-1 text-[10px] font-semibold text-amber-700">사진·JPG 로고는 인쇄하면 해상도가 떨어질 수 있어요.</p>
                )}
              </div>
            ))}
          </div>

          {fileError && <p role="alert" className="mt-2 text-[11px] font-semibold text-rose-600">{fileError}</p>}
          <p className="mt-3 rounded-lg bg-brand-50 px-3 py-2 text-[11px] leading-relaxed text-brand-900">
            {AI_CREDIT_NOTICE} 사장님이 시안을 확인한 뒤 메일로 알려 드리고, 링크를 누르면 시안 고르는 화면으로 바로 들어가요.
          </p>
          <p className="mt-1.5 text-[10px] leading-relaxed text-ink-400">
            명함에 넣을 글자·로고는 시안을 만들기 위해 매장 컴퓨터로만 보내고, 다른 곳으로 내보내지 않아요.
          </p>
        </>
      )}
    </section>
  );
}
