import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LOGO_AI, LOGO_FACE_LABEL, LOGO_MAKER, type LogoColor } from '../../config/logo-maker';
import { aiUses, saveAiUses } from '../../lib/ai-uses';
import { needPixels, type CardImage } from '../../lib/card-image';
import { fontOf, loadFaces, type Face } from '../../lib/logo-draw';
import { loadLibrary, nextPlates, plateUrl, shuffled, toneColors, toneFor, type LogoWish, type Plate } from '../../lib/logo-library';
import { findTrade, logoFile, renderLogo } from '../../lib/logo-maker';
import { loadSymbol, symbolLogo, type LogoSymbol } from '../../lib/logo-symbol';
import LogoWizard, { type LogoAnswers } from './LogoWizard';

type Status = 'idle' | 'loading' | 'failed';

/** 창을 닫았다 열어도 본 그림과 고른 글꼴이 남습니다. */
export function useAiLogos() {
  const [status, setStatus] = useState<Status>('idle');
  /** 미리 뽑아 둔 그림 목록. 비어 있으면 이 칸을 보이지 않습니다 */
  const [plates, setPlates] = useState<Plate[]>([]);
  const [symbols, setSymbols] = useState<LogoSymbol[]>([]);
  /** 그림을 본 횟수 — 못 받은 것은 세지 않습니다 */
  const [round, setRound] = useState(() => aiUses().rounds);
  /** 고른 글꼴. 고르기 전에는 그림마다 다른 글꼴로 보여 줍니다 */
  const [face, setFace] = useState<Face | null>(null);
  const [layout, setLayout] = useState<'above' | 'beside'>('above');
  const [tinted, setTinted] = useState(false);
  /** 묻는 화면 차례. 0 이면 닫힘 */
  const [step, setStep] = useState(0);
  /** 고른 답. 아직 안 물었으면 null */
  const [answers, setAnswers] = useState<LogoAnswers | null>(null);

  /** 지금 들고 있는 그림 수 — 창을 다시 열 때 또 받지 않게 */
  const kept = useRef(0);
  kept.current = symbols.length;

  const open = useCallback(() => {
    loadLibrary().then(async (all) => {
      // 새로고침했거나 다른 화면([자동 시안]·[직접 만들기])에서 본 것도 그대로 보여 줍니다
      const { rounds, logos } = aiUses();
      if (kept.current >= logos.length) return setPlates(all);
      const before = await Promise.allSettled(
        logos.flatMap(({ id, tone }) => {
          const plate = all.find((row) => row.id === id);
          return plate ? [loadSymbol(id, plateUrl(plate), toneColors(tone))] : [];
        }),
      );
      const seen = before.flatMap((row) => (row.status === 'fulfilled' ? [row.value] : []));
      setSymbols(seen);
      setRound(rounds);
      setPlates(all);
    }, () => undefined);
  }, []);

  const ask = useCallback(
    async (wish: LogoWish) => {
      setStatus('loading');
      const next = nextPlates(plates, wish, symbols.map((row) => row.id), LOGO_AI.perRound);
      const tones = next.map((_, index) => toneFor(wish, symbols.length + index));
      const loaded = await Promise.allSettled(next.map((plate, index) => loadSymbol(plate.id, plateUrl(plate), toneColors(tones[index]))));
      const got = loaded.flatMap((row) => (row.status === 'fulfilled' ? [row.value] : []));
      if (!got.length) return setStatus('failed');
      setSymbols([...symbols, ...got]);
      setRound(round + 1);
      saveAiUses({
        rounds: round + 1,
        logos: [...aiUses().logos, ...next.flatMap((plate, index) => (loaded[index].status === 'fulfilled' ? [{ id: plate.id, tone: tones[index] }] : []))],
      });
      setStatus('idle');
    },
    [plates, symbols, round],
  );

  return { status, plates, open, symbols, round, face, setFace, layout, setLayout, tinted, setTinted, step, setStep, answers, setAnswers, ask };
}

type Ai = ReturnType<typeof useAiLogos>;

/** 손글씨·붓글씨는 어울리는 그림이 적어 손님이 고를 때만 씁니다 */
const PICKED_ONLY: Face[] = ['hand', 'brush', 'hanBrush', 'enScript'];

/** 고른 글꼴. 안 골랐으면 상호와 그림 차례마다 다르게 */
function faceFor(ai: Ai, faces: Face[], name: string, symbol: LogoSymbol): Face {
  if (ai.face && faces.includes(ai.face)) return ai.face;
  const usual = faces.filter((row) => !PICKED_ONLY.includes(row));
  const order = shuffled(usual.length ? usual : faces, name);
  return order[ai.symbols.indexOf(symbol) % order.length];
}

export async function aiLogoFile(ai: Ai, symbol: LogoSymbol, name: string, color: LogoColor): Promise<CardImage> {
  const face = faceFor(ai, await loadFaces(name), name, symbol);
  const built = symbolLogo(symbol, name, { face, layout: ai.layout, tint: ai.tinted ? color : null });
  return { file: await logoFile(built.logo, name, built.color), blurry: built.edge < needPixels };
}

/** [로고 만들기] 창 아래쪽 — 그림은 미리 뽑아 둔 것에서 고르고, 상호는 앱이 진짜 글꼴로 넣습니다. */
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
  const { status, plates, open, symbols, round, layout, tinted, setLayout, setTinted } = ai;
  const [faces, setFaces] = useState<Face[]>([]);
  const root = useRef<HTMLElement>(null);
  // 준비한 그림을 다 봤으면 횟수가 남아도 끝
  const left = symbols.length < plates.length ? LOGO_AI.rounds - round : 0;

  useEffect(open, [open]);

  useEffect(() => {
    let stale = false;
    if (symbols.length && name) void loadFaces(name).then((next) => !stale && setFaces(next));
    return () => void (stale = true);
  }, [symbols.length, name]);

  const previews = useMemo(
    () =>
      faces.length
        ? symbols.map((symbol) => {
            const built = symbolLogo(symbol, name, { face: faceFor(ai, faces, name, symbol), layout, tint: tinted ? color : null });
            return { id: symbol.id, src: renderLogo(built.logo, built.color, LOGO_MAKER.previewPx).toDataURL('image/png') };
          })
        : [],
    [symbols, faces, name, ai.face, layout, tinted, color],
  );

  // 배치·색 단추에는 지금 고른 로고를 그 모양 그대로 넣어 보여 줍니다
  const example = symbols.find((symbol) => symbol.id === pickedId) ?? symbols[symbols.length - LOGO_AI.perRound] ?? symbols[0];
  const face = example && faces.length ? faceFor(ai, faces, name, example) : null;
  const styles = useMemo(() => {
    if (!example || !face) return [];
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
  }, [example, name, face, layout, tinted, color, setLayout, setTinted]);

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
    void ai.ask({ name, mood, trade: ownTrade === null ? rest.trade : (findTrade(ownTrade, '') ?? ''), look: rest.look, tone: rest.tone });
  };
  const tile = (on: boolean) => `min-h-12 min-w-0 rounded-xl border px-1.5 py-2 text-center ${on ? 'border-brand-600 bg-brand-50 font-bold text-brand-700 ring-1 ring-brand-600' : 'border-ink-200 bg-white text-ink-800'}`;

  if (!plates.length) return null;

  return (
    <section ref={root} data-testid="logo-ai" aria-labelledby="logo-ai-title" className="mt-5 border-t border-ink-100 pt-4">
      <h3 id="logo-ai-title" className="text-[15px] font-extrabold text-ink-900">
        AI가 그린 로고
      </h3>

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

      {status === 'loading' ? (
        <p role="status" className="mt-3 rounded-xl bg-ink-50 px-4 py-6 text-center text-[13px] text-ink-600">
          그림을 가져오고 있어요…
        </p>
      ) : (
        <>
          {status === 'failed' && (
            <p role="alert" data-testid="logo-ai-error" className="mt-3 rounded-xl bg-ink-50 px-4 py-3 text-[13px] leading-relaxed text-ink-800">
              그림을 받지 못했어요. 위 로고 가운데 골라서 계속하실 수 있어요.
            </p>
          )}
          {left > 0 && ai.step > 0 ? (
            <LogoWizard step={ai.step} answers={answers} onChange={ai.setAnswers} onStep={ai.setStep} onFinish={ask} />
          ) : left > 0 ? (
            <>
              {round === 0 && status === 'idle' && (
                <p className="mt-3 text-[13px] leading-relaxed text-ink-700">업종·느낌·색을 고르면 AI가 그린 로고 {LOGO_AI.perRound}개를 바로 보여 드려요. {left - 1}번 더 볼 수 있어요.</p>
              )}
              <button type="button" data-testid="logo-ai-ask" onClick={() => (ai.answers ? ask(answers) : ai.setStep(1))} className="btn-ghost mt-3 w-full !py-3 !text-[14px]">
                {status === 'failed' ? '다시 해 보기' : round === 0 ? 'AI가 그린 로고 보기' : `다른 그림 보기 (${left}번 남음)`}
              </button>
              {ai.answers && (
                <button type="button" data-testid="logo-ai-again" onClick={() => ai.setStep(1)} className="mt-1 min-h-11 w-full text-[13px] font-semibold text-ink-700">
                  업종·느낌·색 다시 고르기
                </button>
              )}
            </>
          ) : (
            <p data-testid="logo-ai-end" className="mt-3 text-center text-[13px] text-ink-600">
              준비한 그림은 여기까지예요. 위에서 골라 주세요.
            </p>
          )}
        </>
      )}
    </section>
  );
}
