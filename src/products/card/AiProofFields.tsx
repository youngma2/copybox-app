import type { ReactNode } from 'react';
import { AI_CREDIT_NOTICE, AI_PROOF, type AiProofMode } from '../../config/ai-proof';
import { CARD_PHOTO_BASE_LABEL, CARD_PHOTO_BASE_NOTE, type CardPhotoBase } from '../../config/business-card';
import PicturePicker from './PicturePicker';

export interface AiAttachment {
  role: 'logo' | 'sample';
  file: File;
}

/** 시안에 쓸 것 — 자동 시안은 로고·지금 쓰는 명함 사진, 직접 만들기는 원하는 모양 글·로고 (방식은 MakeChoice 에서 고름) */
export default function AiProofFields({
  mode,
  manualRequest,
  photoBase,
  attachments,
  copyright,
  onChange,
  onAttachmentsChange,
}: {
  mode: AiProofMode;
  manualRequest: string;
  photoBase?: CardPhotoBase;
  attachments: AiAttachment[];
  copyright: ReactNode;
  onChange: (next: { manualRequest?: string; photoBase?: CardPhotoBase }) => void;
  onAttachmentsChange: (next: AiAttachment[]) => void;
}) {
  if (!AI_PROOF.enabled) return null;
  const fileOf = (role: AiAttachment['role']) => attachments.find((row) => row.role === role)?.file ?? null;

  const showPhoto = AI_PROOF.cardPhoto && mode === 'auto';

  function setFile(role: AiAttachment['role'], file: File | null) {
    const rest = attachments.filter((row) => row.role !== role);
    onAttachmentsChange(file ? [...rest, { role, file }] : rest);
  }

  return (
    <section className="card overflow-hidden" data-testid="card-ai-proof" aria-labelledby="card-ai-proof-title">
      <div className="px-4 py-5 sm:px-5 md:px-6">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <h3 id="card-ai-proof-title" className="text-[15px] font-bold tracking-tight text-ink-900">
          시안에 쓸 것
        </h3>
        <span className="text-[11px] text-ink-400">추가 금액 없음</span>
      </div>

          {mode === 'manual' && (
            <div className="mt-3">
              <label htmlFor="card-ai-manual" className="mb-1 block text-[11px] font-semibold text-ink-700">
                원하는 색 · 정렬 · 방향 (직접 만들기)
              </label>
              <textarea
                id="card-ai-manual"
                data-testid="card-ai-manual"
                rows={3}
                value={manualRequest}
                maxLength={500}
                onChange={(event) => onChange({ manualRequest: event.target.value })}
                placeholder="예) 남색, 글자는 왼쪽 정렬, 가로 명함, 고급스러운 느낌"
                className="field resize-none !py-2 !text-[12px]"
              />
            </div>
          )}

          <div className={`mt-3 grid items-start gap-2 ${showPhoto ? 'sm:grid-cols-2' : ''}`}>
            <PicturePicker
              testId="card-ai-logo"
              title="로고"
              hint="올려 주신 로고를 명함에 그대로 넣어 드려요. 색은 인쇄하면 조금 차분해질 수 있어요. JPG·PNG로 올려 주세요."
              sources={['album', 'files']}
              skipLabel="로고 없이 하기"
              value={fileOf('logo')}
              onChange={(file) => setFile('logo', file)}
            />
            {showPhoto && (
              <PicturePicker
                testId="card-ai-sample"
                title="지금 쓰는 명함 사진"
                hint="사진을 올려 주시면 최대한 비슷하게 만들어 드려요."
                sources={['camera', 'album']}
                value={fileOf('sample')}
                onChange={(file) => {
                  setFile('sample', file);
                  onChange({ photoBase: undefined });
                }}
              />
            )}
          </div>

          {showPhoto && fileOf('sample') && <PhotoBase value={photoBase} onChange={(next) => onChange({ photoBase: next })} />}

          <p className="mt-3 rounded-lg bg-brand-50 px-3 py-2 text-[11px] leading-relaxed text-brand-900">
            {AI_CREDIT_NOTICE} 시안이 나오면 메일로 알려 드리고, 링크를 누르면 시안 고르는 화면으로 바로 들어가요.
          </p>
          <p className="mt-1.5 text-[10px] leading-relaxed text-ink-400">
            명함에 넣을 글자·로고는 시안을 만들기 위해 매장 컴퓨터로만 보내고, 다른 곳으로 내보내지 않아요.
          </p>
      </div>
      {copyright}
    </section>
  );
}

/** 사진 바탕이 인쇄한 색인지 종이 색인지 — 안 골라도 막지 않고 '잘 모르겠어요'로 접수합니다. */
function PhotoBase({ value, onChange }: { value?: CardPhotoBase; onChange: (value: CardPhotoBase) => void }) {
  return (
    <div data-testid="card-photo-base" className="mt-2 rounded-xl border border-ink-100 bg-ink-50/40 p-3">
      <p id="card-photo-base-title" className="text-[13px] font-bold text-ink-800">
        바탕에 색이 있나요?
      </p>
      <div className="mt-2 grid grid-cols-2 gap-2" role="radiogroup" aria-labelledby="card-photo-base-title">
        {(Object.keys(CARD_PHOTO_BASE_LABEL) as CardPhotoBase[]).map((key) => (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={value === key}
            data-testid={`card-photo-base-${key}`}
            onClick={() => onChange(key)}
            className={`min-h-11 rounded-xl border px-2 text-[13px] font-bold transition ${
              value === key ? 'border-brand-500 bg-brand-50 text-brand-700 ring-1 ring-brand-500' : 'border-ink-200 bg-white text-ink-800'
            }`}
          >
            {CARD_PHOTO_BASE_LABEL[key]}
          </button>
        ))}
      </div>
      {(value === 'paper' || value === 'unknown') && (
        <p data-testid="card-photo-base-note" className="mt-2 text-[12px] leading-relaxed text-ink-600">
          {CARD_PHOTO_BASE_NOTE}
        </p>
      )}
    </div>
  );
}
