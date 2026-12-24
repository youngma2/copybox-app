import {
  AI_CREDIT_NOTICE,
  AI_PROOF,
  AI_PROOF_MODE_HINT,
  AI_PROOF_MODE_LABEL,
  type AiProofMode,
  type CardProofSource,
} from '../../config/ai-proof';
import type { CardImage } from '../../lib/card-image';
import PicturePicker from './PicturePicker';
import LogoMaker, { useLogoMaker } from './LogoMaker';

export interface AiAttachment {
  role: 'logo' | 'sample';
  file: File;
  /** PDF·AI·SVG를 그림으로 바꿔 넣었을 때의 원본 — 인쇄에 쓰려고 같이 보냅니다 */
  original?: File;
}

/** 명함 시안 받는 방법 — [자동 시안] / [직접 만들기](손님이 직접) (영민님 결정 12-10, 주문당 총 3회) */
export default function AiProofFields({
  source,
  mode,
  manualRequest,
  businessName,
  industry,
  attachments,
  onChange,
  onAttachmentsChange,
}: {
  source: CardProofSource;
  mode: AiProofMode;
  manualRequest: string;
  /** [로고 만들기]에 먼저 채워 둘 이름 — 회사·상호, 없으면 이름 */
  businessName: string;
  /** 업종 칸 — 로고에 넣을 그림을 고릅니다 */
  industry: string;
  attachments: AiAttachment[];
  onChange: (next: { aiMode?: AiProofMode; manualRequest?: string }) => void;
  onAttachmentsChange: (next: AiAttachment[]) => void;
}) {
  const logoMaker = useLogoMaker();
  if (!AI_PROOF.enabled) return null;
  const pictureOf = (role: AiAttachment['role']) => attachments.find((row) => row.role === role) ?? null;

  function setFile(role: AiAttachment['role'], picture: CardImage | null) {
    const rest = attachments.filter((row) => row.role !== role);
    onAttachmentsChange(picture ? [...rest, { role, ...picture }] : rest);
  }

  return (
    <section className="card px-4 py-5 sm:px-5 md:px-6" data-testid="card-ai-proof" aria-labelledby="card-ai-proof-title">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <h3 id="card-ai-proof-title" className="text-[15px] font-bold tracking-tight text-ink-900">
          시안 받는 방법
        </h3>
        <span className="text-[11px] text-ink-400">추가 금액 없음</span>
      </div>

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

          <div className="mt-3 grid items-start gap-2 sm:grid-cols-2">
            <PicturePicker
              testId="card-ai-logo"
              title="로고"
              hint="사진·PNG·PDF·AI·SVG 파일을 넣을 수 있어요."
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
            <PicturePicker
              testId="card-ai-sample"
              title="지금 쓰는 명함 사진"
              hint="똑같이 만들어 드리지는 못해요."
              sources={['camera', 'album']}
              value={pictureOf('sample')}
              // 참고만 하고 인쇄하지 않으므로 흐림 안내는 뺍니다.
              onChange={(picture) => setFile('sample', picture && { ...picture, blurry: false })}
            />
          </div>

          {logoMaker.open && <LogoMaker maker={logoMaker} businessName={businessName} industry={industry} onDone={(file) => setFile('logo', { file })} />}

          <p className="mt-3 rounded-lg bg-brand-50 px-3 py-2 text-[11px] leading-relaxed text-brand-900">
            {AI_CREDIT_NOTICE} 시안이 나오면 메일로 알려 드리고, 링크를 누르면 시안 고르는 화면으로 바로 들어가요.
          </p>
          <p className="mt-1.5 text-[10px] leading-relaxed text-ink-400">
            명함에 넣을 글자·로고는 시안을 만들기 위해 매장 컴퓨터로만 보내고, 다른 곳으로 내보내지 않아요.
          </p>
        </>
      )}
    </section>
  );
}
