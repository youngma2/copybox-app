import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LOGO_AI, LOGO_FACE_LABEL, LOGO_MAKER, type LogoColor } from '../../config/logo-maker';
import { logoKeepsWhite, type LogoPictureOrder } from '../../config/logo-prompts';
import { needPixels, type CardImage } from '../../lib/card-image';
import { fontOf, loadFaces, type Face } from '../../lib/logo-draw';
import { logoFile, renderLogo } from '../../lib/logo-maker';
import { loadSymbol, symbolLogo, type LogoSymbol } from '../../lib/logo-symbol';
import { store } from '../../lib/storage';
import LogoWizard, { type LogoAnswers } from './LogoWizard';

type Status = 'idle' | 'waiting' | 'failed' | 'off';

/** 창을 닫아도 그림을 계속 기다리고, 받은 그림과 고른 글꼴이 남습니다. */
export function useAiLogos() {
  const [status, setStatus] = useState<Status>('idle');
  const [symbols, setSymbols] = useState<LogoSymbol[]>([]);
  /** 그림을 받은 횟수 — 실패한 것은 세지 않습니다 */
  const [round, setRound] = useState(0);
  const [sample, setSample] = useState(false);
  const [face, setFace] = useState<Face>('sans');
  const [layout, setLayout] = useState<'above' | 'beside'>('above');
  const [tinted, setTinted] = useState(false);
  /** 묻는 화면 차례. 0 이면 닫힘 */
  const [step, setStep] = useState(0);
  /** 고른 답. 아직 안 물었으면 null */
  const [answers, setAnswers] = useState<LogoAnswers | null>(null);
  /** 지금 기다리는 부탁. 그만두거나 새로 부탁하면 앞의 답은 버립니다. */
  const current = useRef(0);
  useEffect(() => () => void (current.current = -1), []);

  const ask = useCallback(
    async (order: Omit<LogoPictureOrder, 'round'>) => {
      const mine = (current.current += 1);
      const live = () => current.current === mine;
      setStatus('waiting');
      try {
        const deadline = Date.now() + LOGO_AI.timeoutMs;
        const request = { ...order, round: round + 1 };
        const white = logoKeepsWhite(request);
        let job = await store.requestLogoPictures(request);
        while (live() && job.status === 'waiting') {
          if (Date.now() > deadline) throw new Error('기다리는 시간이 지났어요.');
          await new Promise((resolve) => window.setTimeout(resolve, LOGO_AI.pollMs));
          if (live()) job = await store.getLogoPictures(job.id);
        }
        if (!live()) return;
        if (job.status !== 'done') {
          setStatus(job.status === 'off' ? 'off' : 'failed');
          return;
        }
        const loaded = await Promise.allSettled(job.images.map((url, index) => loadSymbol(`ai-${round + 1}-${index + 1}`, url, white[index])));
        if (!live()) return;
        const next = loaded.flatMap((row) => (row.status === 'fulfilled' ? [row.value] : []));
        if (!next.length) throw new Error('그림을 열지 못했어요.');
        setSymbols((before) => [...before, ...next]);
        setSample(Boolean(job.sample));
        setRound(round + 1);
        setStatus('idle');
      } catch {
        if (live()) setStatus('failed');
      }
    },
    [round],
  );

  const stop = useCallback(() => {
    current.current += 1;
    setStatus('idle');
  }, []);

  return { status, symbols, round, sample, face, setFace, layout, setLayout, tinted, setTinted, step, setStep, answers, setAnswers, ask, stop };
}

type Ai = ReturnType<typeof useAiLogos>;

export async function aiLogoFile(ai: Ai, symbol: LogoSymbol, name: string, color: LogoColor): Promise<CardImage> {
  const built = symbolLogo(symbol, name, { face: ai.face, layout: ai.layout, tint: ai.tinted ? color : null });
  return { file: await logoFile(built.logo, name, built.color), blurry: built.edge < needPixels };
}

/** [로고 만들기] 창 아래쪽 — 그림은 매장 PC가 그리고, 상호는 앱이 진짜 글꼴로 넣습니다. */
export default function AiLogos({
  ai,
  name,
  trade,
  industry,
  mood,
  color,
  pickedId,
  onPick,
}: {
  ai: Ai;
  name: string;
  /** 고른 업종 id. 없으면 '' */
  trade: string;
  /** 명함에 적은 업종 글 */
  industry: string;
  /** 명함에 고른 분위기 */
  mood: string;
  color: LogoColor;
  pickedId: string | null;
  onPick: (id: string) => void;
}) {
  const { status, symbols, round, face, layout, tinted, setLayout, setTinted } = ai;
  const [faces, setFaces] = useState<Face[]>([]);
  const root = useRef<HTMLElement>(null);
  const left = LOGO_AI.rounds - round;

  useEffect(() => {
    let stale = false;
    if (symbols.length && name) void loadFaces(name).then((next) => !stale && setFaces(next));
    return () => void (stale = true);
  }, [symbols.length, name]);

  // 이름을 고쳐 지금 글꼴에 없는 글자가 생기면 다른 글꼴로
  const setFace = ai.setFace;
  useEffect(() => {
    if (faces.length && !faces.includes(face)) setFace(faces[0]);
  }, [faces, face, setFace]);

  const previews = useMemo(
    () =>
      faces.length
        ? symbols.map((symbol) => {
            const built = symbolLogo(symbol, name, { face, layout, tint: tinted ? color : null });
            return { id: symbol.id, src: renderLogo(built.logo, built.color, LOGO_MAKER.previewPx).toDataURL('image/png') };
          })
        : [],
    [symbols, faces, name, face, layout, tinted, color],
  );

  // 배치·색 단추에는 지금 고른 로고를 그 모양 그대로 넣어 보여 줍니다
  const example = symbols.find((symbol) => symbol.id === pickedId) ?? symbols[symbols.length - LOGO_AI.perRound] ?? symbols[0];
  const styles = useMemo(() => {
    if (!example || !faces.length) return [];
    const draw = (at: typeof layout, tint: boolean) => {
      const built = symbolLogo(example, name, { face, layout: at, tint: tint ? color : null });
      return renderLogo(built.logo, built.color, 240).toDataURL('image/png');
    };
    return [
      { id: 'above', label: '위아래', on: layout === 'above', src: draw('above', tinted), pick: () => setLayout('above') },
      { id: 'beside', label: '나란히', on: layout === 'beside', src: draw('beside', tinted), pick: () => setLayout('beside') },
      { id: 'own-color', label: '그림 색', on: !tinted, src: draw(layout, false), pick: () => setTinted(false) },
      { id: 'tint', label: '고른 색', on: tinted, src: draw(layout, true), pick: () => setTinted(true) },
    ];
  }, [example, faces, name, face, layout, tinted, color, setLayout, setTinted]);

  // 답이 오면(그림·실패) 그 자리를 보여 줍니다
  const seen = useRef(`${round}-${status}-${ai.step > 0}`);
  useEffect(() => {
    const now = `${round}-${status}-${ai.step > 0}`;
    if (seen.current === now) return;
    seen.current = now;
    window.setTimeout(() => root.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 80);
  }, [round, status, ai.step]);

  // 처음에는 명함에 적은 업종이 골라진 채로. 목록에 없는 업종이면 [직접 입력]에 넣어 둡니다.
  const answers: LogoAnswers = ai.answers ?? { trade, ownTrade: trade ? null : industry.trim().slice(0, 16) || null, look: 'auto', tone: 'auto' };
  const ask = ({ ownTrade, ...rest }: LogoAnswers) => {
    ai.setStep(0);
    void ai.ask({ name, mood, trade: ownTrade === null ? rest.trade : '', tradeText: ownTrade ?? '', look: rest.look, tone: rest.tone });
  };
  const tile = (on: boolean) => `min-h-12 min-w-0 rounded-xl border px-1.5 py-2 text-center ${on ? 'border-brand-600 bg-brand-50 font-bold text-brand-700 ring-1 ring-brand-600' : 'border-ink-200 bg-white text-ink-800'}`;

  return (
    <section ref={root} data-testid="logo-ai" aria-labelledby="logo-ai-title" className="mt-5 border-t border-ink-100 pt-4">
      <h3 id="logo-ai-title" className="text-[15px] font-extrabold text-ink-900">
        AI가 그린 로고
      </h3>

      {ai.sample && symbols.length > 0 && (
        <p data-testid="logo-ai-sample" className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-[13px] font-semibold text-amber-800">
          지금 보이는 것은 견본 도형이에요. AI가 그린 그림이 아니에요.
        </p>
      )}

      {previews.length > 0 && (
        <>
          <div role="radiogroup" aria-labelledby="logo-ai-title" className="mt-2 grid grid-cols-3 gap-2">
            {previews.map((row, index) => (
              <button
                key={row.id}
                type="button"
                role="radio"
                aria-checked={pickedId === row.id}
                aria-label={`AI 로고 ${index + 1}번`}
                data-testid={`logo-ai-option-${index + 1}`}
                onClick={() => onPick(row.id)}
                className={`grid aspect-square place-items-center rounded-xl border bg-white p-2 ${pickedId === row.id ? 'border-brand-600 ring-2 ring-brand-600' : 'border-ink-200'}`}
              >
                <img src={row.src} alt="" className="max-h-full max-w-full object-contain" />
              </button>
            ))}
          </div>

          <p className="mt-3 text-[13px] font-bold text-ink-800" id="logo-ai-face">
            글꼴
          </p>
          <div role="radiogroup" aria-labelledby="logo-ai-face" className="mt-1.5 grid grid-cols-3 gap-2">
            {faces.map((row) => (
              <button key={row} type="button" role="radio" aria-checked={face === row} data-testid={`logo-ai-face-${row}`} onClick={() => ai.setFace(row)} className={tile(face === row)}>
                <span className="block h-7 truncate leading-7" style={{ font: fontOf(row, 17), lineHeight: '28px' }}>
                  {name.split(' ')[0]}
                </span>
                <span className="block text-[12px]">{LOGO_FACE_LABEL[row]}</span>
              </button>
            ))}
          </div>

          <p className="mt-3 text-[13px] font-bold text-ink-800">배치와 색</p>
          <div className="mt-1.5 grid grid-cols-4 gap-2">
            {styles.map((row) => (
              <button key={row.id} type="button" aria-pressed={row.on} data-testid={`logo-ai-${row.id}`} onClick={row.pick} className={tile(row.on)}>
                <span className="grid h-14 place-items-center">
                  <img src={row.src} alt="" className="max-h-14 max-w-full object-contain" />
                </span>
                <span className="mt-1 block break-keep text-[12px]">{row.label}</span>
              </button>
            ))}
          </div>
        </>
      )}

      {status === 'waiting' ? (
        <div role="status" data-testid="logo-ai-waiting" className="mt-3 rounded-xl bg-brand-50 px-4 py-4 text-center">
          <span aria-hidden="true" className="mx-auto block h-7 w-7 animate-spin rounded-full border-[3px] border-brand-200 border-t-brand-600" />
          <p className="mt-2 text-[14px] font-bold text-ink-900">AI가 그림 {LOGO_AI.perRound}개를 그리고 있어요</p>
          <p className="mt-1 text-[13px] leading-relaxed text-ink-700">{LOGO_AI.waitText} 걸려요. 창을 닫고 명함을 계속 적으셔도 그림이 와 있어요.</p>
          <button type="button" data-testid="logo-ai-stop" onClick={ai.stop} className="mt-1 min-h-11 px-4 text-[13px] font-semibold text-ink-600">
            그만 기다리기
          </button>
        </div>
      ) : (
        <>
          {(status === 'failed' || status === 'off') && (
            <p role="alert" data-testid="logo-ai-error" className="mt-3 rounded-xl bg-ink-50 px-4 py-3 text-[13px] leading-relaxed text-ink-800">
              {status === 'off' ? '지금은 AI가 쉬고 있어요.' : '그림을 받지 못했어요.'} 위 로고 가운데 골라서 계속하실 수 있어요.
            </p>
          )}
          {left > 0 && ai.step > 0 ? (
            <LogoWizard step={ai.step} answers={answers} onChange={ai.setAnswers} onStep={ai.setStep} onFinish={ask} />
          ) : left > 0 ? (
            <>
              {round === 0 && status === 'idle' && (
                <p className="mt-3 text-[13px] leading-relaxed text-ink-700">세 가지만 고르면 AI가 새로 그려요. {LOGO_AI.waitText} 걸리고, 시안 횟수는 줄지 않아요.</p>
              )}
              <button type="button" data-testid="logo-ai-ask" onClick={() => (ai.answers ? ask(answers) : ai.setStep(1))} className="btn-ghost mt-3 w-full !py-3 !text-[14px]">
                {status === 'failed' || status === 'off' ? '다시 해 보기' : round === 0 ? 'AI가 그린 로고 보기' : `다른 그림 보기 (${left}번 남음)`}
              </button>
              {ai.answers && (
                <button type="button" data-testid="logo-ai-again" onClick={() => ai.setStep(1)} className="mt-1 min-h-11 w-full text-[13px] font-semibold text-ink-700">
                  업종·느낌·색 다시 고르기
                </button>
              )}
            </>
          ) : (
            <p data-testid="logo-ai-end" className="mt-3 text-center text-[13px] text-ink-600">
              그림을 모두 보여 드렸어요. 위에서 골라 주세요.
            </p>
          )}
        </>
      )}
    </section>
  );
}
