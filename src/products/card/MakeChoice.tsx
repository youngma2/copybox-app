import { AI_PROOF, AI_PROOF_MODE_HINT, AI_PROOF_MODE_LABEL, type AiProofMode } from '../../config/ai-proof';

const HINT: Record<AiProofMode, string> = {
  auto: AI_PROOF_MODE_HINT.auto,
  manual: '틀을 고르고 글자와 로고를 손가락으로 옮겨 꾸며요. 완성된 파일이 있으면 그 파일로 만들어요.',
};

/** 명함 만드는 방법 — [자동 시안] / [직접 만들기](손님이 직접) (영민님 결정 12-10, 화면 맨 위로 12-25) */
export default function MakeChoice({ mode, onChange }: { mode: AiProofMode; onChange: (mode: AiProofMode) => void }) {
  if (!AI_PROOF.enabled) return null;
  return (
    <section className="card px-4 py-5 sm:px-5 md:px-6" data-testid="card-make-choice">
      <h3 id="card-make-title" className="text-[15px] font-bold tracking-tight text-ink-900">
        명함을 어떻게 만들까요?
      </h3>
      <div className="mt-3 grid gap-2 sm:grid-cols-2" role="radiogroup" aria-labelledby="card-make-title">
        {(['auto', 'manual'] as AiProofMode[]).map((value) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={mode === value}
            data-testid={`card-ai-mode-${value}`}
            onClick={() => onChange(value)}
            className={`rounded-xl border px-3.5 py-3 text-left transition ${
              mode === value ? 'border-brand-500 bg-brand-50 ring-1 ring-brand-500' : 'border-ink-200 bg-white hover:border-ink-300'
            }`}
          >
            <span className="block text-[14px] font-extrabold text-ink-900">{AI_PROOF_MODE_LABEL[value]}</span>
            <span className="mt-1 block text-[12px] leading-relaxed text-ink-600">{HINT[value]}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
