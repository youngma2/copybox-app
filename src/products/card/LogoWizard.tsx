import type { ReactNode } from 'react';
import { LOGO_TRADES } from '../../config/logo-maker';
import { LOGO_COMMON_TRADES, LOGO_LOOKS, LOGO_TONES, type LogoLook, type LogoTone } from '../../config/logo-prompts';

export interface LogoAnswers {
  /** 고른 업종 id. [직접 입력]이면 '' */
  trade: string;
  /** 업종 [직접 입력]. null 이면 목록에서 고름 */
  ownTrade: string | null;
  look: LogoLook;
  tone: LogoTone;
}

export const LOGO_WIZARD_STEPS = 3;

/** AI가 그린 그림을 고르기 전에 한 번에 하나씩 묻는 화면 — 누르면 바로 다음, 마지막 답을 누르면 그림이 나옴. */
export default function LogoWizard({
  step,
  answers,
  onChange,
  onStep,
  onFinish,
}: {
  step: number;
  answers: LogoAnswers;
  onChange: (next: LogoAnswers) => void;
  /** 0 이면 닫기 */
  onStep: (step: number) => void;
  onFinish: (answers: LogoAnswers) => void;
}) {
  const answer = (part: Partial<LogoAnswers>) => {
    const next = { ...answers, ...part };
    onChange(next);
    if (step < LOGO_WIZARD_STEPS) onStep(step + 1);
    else onFinish(next);
  };
  // 아직 안 물은 것까지 모두 알아서. 앞에서 고른 답은 그대로 씁니다.
  const auto = () => {
    const next: LogoAnswers = { ...answers, ...(step <= 2 ? { look: 'auto' as const } : {}), tone: 'auto' };
    onChange(next);
    onFinish(next);
  };
  const { trade, ownTrade, look, tone } = answers;
  const trades = LOGO_TRADES.filter((row) => LOGO_COMMON_TRADES.includes(row.id) || row.id === trade);
  const tile = (on: boolean) =>
    `min-h-12 rounded-xl border px-2 py-2 text-center text-[14px] font-semibold ${on ? 'border-brand-600 bg-brand-50 text-brand-700 ring-1 ring-brand-600' : 'border-ink-200 bg-white text-ink-900'}`;
  const bar = 'min-h-12 rounded-xl border px-3 text-[14px] font-bold';

  return (
    <div data-testid="logo-wizard" className="mt-3 rounded-2xl border border-ink-200 p-4">
      <p className="num text-[12px] font-semibold text-ink-600">
        {step} / {LOGO_WIZARD_STEPS}
      </p>

      {step === 1 && (
        <Question title="어떤 일을 하세요?" className="grid-cols-3">
          {trades.map((row) => (
            <button key={row.id} type="button" aria-pressed={ownTrade === null && trade === row.id} data-testid={`logo-wizard-trade-${row.id}`} onClick={() => answer({ trade: row.id, ownTrade: null })} className={tile(ownTrade === null && trade === row.id)}>
              {row.label}
            </button>
          ))}
          <button type="button" aria-pressed={ownTrade !== null} data-testid="logo-wizard-trade-own" onClick={() => onChange({ ...answers, ownTrade: ownTrade ?? '' })} className={tile(ownTrade !== null)}>
            직접 입력
          </button>
          {ownTrade !== null && (
            <form
              className="col-span-3 flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                answer({ trade: '' });
              }}
            >
              <input
                data-testid="logo-wizard-trade-text"
                aria-label="업종 직접 입력"
                value={ownTrade}
                maxLength={16}
                onChange={(event) => onChange({ ...answers, ownTrade: event.target.value })}
                placeholder="예) 열쇠 가게"
                autoComplete="off"
                className="field min-w-0 flex-1 !px-3 !text-[16px]"
              />
              <button type="submit" data-testid="logo-wizard-trade-next" className={`${bar} shrink-0 border-brand-600 bg-brand-600 text-white`}>
                다음
              </button>
            </form>
          )}
        </Question>
      )}

      {step === 2 && (
        <Question title="어떤 느낌이 좋으세요?" className="grid-cols-3">
          {LOGO_LOOKS.filter((row) => row.id !== 'auto').map((row) => (
            <button key={row.id} type="button" aria-pressed={look === row.id} data-testid={`logo-wizard-look-${row.id}`} onClick={() => answer({ look: row.id })} className={tile(look === row.id)}>
              <LookSample look={row.id} />
              <span className="mt-1 block break-keep text-[13px] leading-snug">{row.label}</span>
            </button>
          ))}
        </Question>
      )}

      {step === 3 && (
        <Question title="어떤 색이 좋으세요?" className="grid-cols-3">
          {LOGO_TONES.filter((row) => row.id !== 'auto').map((row) => (
            <button key={row.id} type="button" aria-pressed={tone === row.id} data-testid={`logo-wizard-tone-${row.id}`} onClick={() => answer({ tone: row.id })} className={tile(tone === row.id)}>
              <span aria-hidden="true" className="mx-auto flex h-12 w-12 overflow-hidden rounded-full border border-ink-100">
                {row.colors.map((color) => (
                  <span key={color} className="flex-1" style={{ background: color }} />
                ))}
              </span>
              <span className="mt-1.5 block break-keep text-[13px] leading-snug">{row.label}</span>
            </button>
          ))}
        </Question>
      )}

      <div className="mt-4 grid grid-cols-[1fr_2fr] gap-2">
        <button type="button" data-testid="logo-wizard-back" onClick={() => onStep(step - 1)} className={`${bar} border-ink-200 bg-white text-ink-800`}>
          이전
        </button>
        <button type="button" data-testid="logo-wizard-auto" onClick={auto} className={`${bar} border-brand-600 bg-white text-brand-700`}>
          알아서 해 주세요
        </button>
      </div>
    </div>
  );
}

function Question({ title, className, children }: { title: string; className: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={title}>
      <p className="mt-0.5 text-[17px] font-extrabold text-ink-900">{title}</p>
      <div className={`mt-3 grid gap-2 ${className}`}>{children}</div>
    </div>
  );
}

/** 같은 커피잔을 세 가지 느낌으로 */
function LookSample({ look }: { look: LogoLook }) {
  return (
    <svg viewBox="0 0 64 56" aria-hidden="true" className="mx-auto h-14 w-16">
      {look === 'shape' && (
        <g fill="#1E4FD8">
          <path d="M8 18h38v14a19 19 0 0 1-38 0z" />
          <path d="M46 20h4a9 9 0 0 1 0 18h-5v-6h5a3 3 0 0 0 0-6h-4z" />
          <rect x="6" y="50" width="42" height="5" />
          <circle cx="27" cy="8" r="5" />
        </g>
      )}
      {look === 'cute' && (
        <>
          <path d="M8 20q0-5 5-5h28q5 0 5 5v14q0 16-19 16T8 34z" fill="#F2A65A" />
          <path d="M46 23q10-2 10 6t-11 8" fill="none" stroke="#F2A65A" strokeWidth="5" strokeLinecap="round" />
          <g fill="#5E3A22">
            <circle cx="20" cy="29" r="2.4" />
            <circle cx="34" cy="29" r="2.4" />
          </g>
          <path d="M23 34q4 4.5 8 0" fill="none" stroke="#5E3A22" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="15" cy="34" r="2.6" fill="#F7C9B0" />
          <circle cx="39" cy="34" r="2.6" fill="#F7C9B0" />
          <path d="M27 11c-7-5-5-9-2-9 1.5 0 2 1.5 2 1.500S27.5 2 29 2c3 0 5 4-2 9z" fill="#E4572E" />
        </>
      )}
      {look === 'hand' && (
        <>
          <path d="M10 21c10-2 24-2 35 0-1 13-3 24-17 25S11 35 10 21z" fill="#FFD9A0" />
          <g fill="none" stroke="#2B2B2B" strokeWidth="2.6" strokeLinecap="round">
            <path d="M9 20c11-3 25-1 36 0-1 14-4 26-17 26S11 36 9 19" />
            <path d="M45 24c10-3 13 8-3 13" />
            <path d="M20 14c-3-4 3-5 0-9M31 14c-3-4 4-6 1-10" />
            <path d="M12 52c10-2 20 1 32-1" />
          </g>
        </>
      )}
      {look === 'brush' && (
        <g fill="none" stroke="#1C1C1C" strokeLinecap="round">
          <path d="M9 23c2 15 8 22 19 22 9 0 14-6 17-17" strokeWidth="6" />
          <path d="M10 21c10-3 22-3 34-1" strokeWidth="2.4" />
          <path d="M47 25c9-1 9 7-2 10" strokeWidth="3.4" />
          <path d="M27 14c-5-4 5-6 1-12" strokeWidth="2.6" />
          <circle cx="54" cy="49" r="2.6" fill="#C2272D" stroke="#C2272D" />
        </g>
      )}
      {look === 'badge' && (
        <g fill="none" stroke="#8A4B1F">
          <circle cx="32" cy="28" r="26" strokeWidth="2.6" />
          <circle cx="32" cy="28" r="21.5" strokeWidth="1.2" />
          <path d="M20 23h20v8a10 9 0 0 1-20 0z" fill="#8A4B1F" />
          <path d="M40 25c6-1 6 7-1 7" strokeWidth="2.4" />
          <path d="M30 19c-2-2 2-3 0-6" strokeWidth="2" strokeLinecap="round" />
        </g>
      )}
      {look === 'korean' && (
        <g fill="#7A2E2A">
          {[0, 45, 90, 135, 180, 225, 270, 315].map((turn) => (
            <path key={turn} d="M32 13c-6-3-6-10 0-11 6 1 6 8 0 11z" transform={`rotate(${turn} 32 28)`} />
          ))}
          <circle cx="32" cy="28" r="13" fill="none" stroke="#7A2E2A" strokeWidth="1.8" />
          <path d="M24 25h14v5a7 6.5 0 0 1-14 0z" />
          <path d="M38 26c4 0 4 5-1 5" fill="none" stroke="#7A2E2A" strokeWidth="1.8" />
        </g>
      )}
      {look === 'block' && (
        <>
          <path d="M8 18h20L16 42z" fill="#0B5563" />
          <path d="M28 18h18l-8 24z" fill="#2F97A6" />
          <path d="M28 18l10 24H16z" fill="#66C3CC" />
          <path d="M46 20l12 5-8 11-7-3 7-6-5-2z" fill="#0B5563" />
          <path d="M8 48h38l-5 6H13z" fill="#0B5563" />
          <path d="M22 12l5-10 5 10z" fill="#66C3CC" />
        </>
      )}
      {look === 'reverse' && (
        <>
          <rect x="5" y="1" width="54" height="54" rx="13" fill="#C2375A" />
          <g fill="#ffffff">
            <path d="M16 23h25v9a12.5 11 0 0 1-25 0z" />
            <path d="M41 25h2a6 6 0 0 1 0 12h-3v-4h3a2 2 0 0 0 0-4h-2z" />
            <rect x="15" y="45" width="27" height="3" rx="1.5" />
            <circle cx="28.5" cy="15" r="3.6" />
          </g>
        </>
      )}
      {look === 'line' && (
        <g fill="none" stroke="#141414" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 20h36c0 16-5 26-18 26S9 36 9 20z" />
          <path d="M44.5 24c9-3 12 3 8 8-2.5 3.2-6 4-10 4.5" />
          <path d="M13 52h28" />
          <path d="M27 14c-5-4 4-6 0-11" />
        </g>
      )}
    </svg>
  );
}
