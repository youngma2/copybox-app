import type { ReactNode } from 'react';
import { AI_CREDIT_NOTICE, AI_PROOF, type AiProofMode } from '../../config/ai-proof';
import { CARD_PHOTO_BASE_LABEL, CARD_PHOTO_BASE_NOTE, type CardPhotoBase } from '../../config/business-card';
import type { CardImage } from '../../lib/card-image';
import PicturePicker from './PicturePicker';
import LogoMaker, { useLogoMaker } from './LogoMaker';

export interface AiAttachment {
  role: 'logo' | 'sample';
  file: File;
  /** PDF·AI·SVG를 그림으로 바꿔 넣었을 때의 원본 — 인쇄에 쓰려고 같이 보냅니다 */
  original?: File;
}

/** 시안에 쓸 것 — 자동 시안은 로고·지금 쓰는 명함 사진, 직접 만들기는 원하는 모양 글·로고 (방식은 MakeChoice 에서 고름) */
export default function AiProofFields({
  mode,
  manualRequest,
  photoBase,
  businessName,
  industry,
  mood,
  attachments,
  copyright,
  onChange,
  onAttachmentsChange,
}: {
  mode: AiProofMode;
  manualRequest: string;
  photoBase?: CardPhotoBase;
  /** [로고 만들기]에 먼저 채워 둘 이름 — 회사·상호, 없으면 이름 */
  businessName: string;
  /** 업종 칸 — 로고에 넣을 그림을 고릅니다 */
  industry: string;
  /** 명함에 고른 분위기 — AI가 그린 로고에서 참고합니다 */
  mood: string;
  attachments: AiAttachment[];
  copyright: ReactNode;
  onChange: (next: { manualRequest?: string; photoBase?: CardPhotoBase }) => void;
  onAttachmentsChange: (next: AiAttachment[]) => void;
}) {
  const logoMaker = useLogoMaker();
  if (!AI_PROOF.enabled) return null;
  const pictureOf = (role: AiAttachment['role']) => attachments.find((row) => row.role === role) ?? null;

  const showPhoto = AI_PROOF.cardPhoto && mode === 'auto';

  function setFile(role: AiAttachment['role'], picture: CardImage | null) {
    const rest = attachments.filter((row) => row.role !== role);
    onAttachmentsChange(picture ? [...rest, { role, ...picture }] : rest);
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
              hint="올려 주신 로고를 명함에 그대로 넣어 드려요. 색은 인쇄하면 조금 차분해질 수 있어요. 사진·PNG·PDF·AI·SVG 파일을 넣을 수 있어요."
              sources={['album', 'files']}
              skipLabel="로고 없이 하기"
              value={pictureOf('logo')}
              onChange={(picture) => setFile('logo', picture)}
              extra={
                <button
                  type="button"
                  data-testid="logo-maker-open"
                  onClick={logoMaker.show}
                  className="mt-2 min-h-11 w-full rounded-xl border border-brand-600 bg-white px-3 text-[13px] font-bold text-brand-700"
                >
                  로고가 없으면 여기서 로고 만들기
                </button>
              }
            />
            {showPhoto && (
              <PicturePicker
                testId="card-ai-sample"
                title="지금 쓰는 명함 사진"
                hint="사진을 올려 주시면 최대한 비슷하게 만들어 드려요."
                sources={['camera', 'album']}
                value={pictureOf('sample')}
                onChange={(picture) => {
                  // 참고만 하고 인쇄하지 않으므로 흐림 안내는 뺍니다.
                  setFile('sample', picture && { ...picture, blurry: false });
                  onChange({ photoBase: undefined });
                }}
              />
            )}
          </div>

          {showPhoto && pictureOf('sample') && <PhotoBase value={photoBase} onChange={(next) => onChange({ photoBase: next })} />}
          {logoMaker.open && <LogoMaker maker={logoMaker} businessName={businessName} industry={industry} mood={mood} onDone={(picture) => setFile('logo', picture)} />}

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
