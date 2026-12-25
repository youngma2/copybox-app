import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { LOGO_COLORS, LOGO_MAKER, LOGO_NOTICE, LOGO_TRADES } from '../../config/logo-maker';
import { cleanLogoName, findTrade, logoFile, makeLogos, renderLogo, type Logo } from '../../lib/logo-maker';
import type { CardImage } from '../../lib/card-image';
import { hashParam, withParam } from '../../lib/hash';
import { navigate, useHash } from '../../lib/nav';
import AiLogos, { BestLogos, aiLogoFile, useAiLogos } from './AiLogos';
import { IconClose } from '../../components/Icons';

/** 창을 닫았다 열어도 본 로고와 고른 색이 남도록 밖에서 들고 있습니다. */
export function useLogoMaker() {
  const hash = useHash();
  /** 손님이 고친 이름. 고치지 않았으면 명함에 적은 상호를 따라갑니다. */
  const [typedName, setTypedName] = useState<string | null>(null);
  const [round, setRound] = useState(1);
  const [color, setColor] = useState(LOGO_COLORS[0]);
  const [pickedId, setPickedId] = useState<string | null>(null);
  /** 손님이 직접 고른 업종. 고르지 않았으면 적은 내용에서 찾습니다. */
  const [tradeChoice, setTradeChoice] = useState<string | null>(null);
  /** 업종 그림을 바꾸기 전에 본 로고 — 같은 이름일 때만 다시 보여 줍니다 */
  const [past, setPast] = useState<{ name: string; logos: Logo[] }>({ name: '', logos: [] });

  const ai = useAiLogos();

  return {
    ai,
    // 폰 뒤로가기로 이 창만 닫히게 주소에 남깁니다.
    open: hashParam('logo', hash) === '1',
    show: () => navigate(withParam(hash, 'logo', '1')),
    hide: useCallback(() => navigate(withParam(window.location.hash, 'logo', null)), []),
    typedName,
    setTypedName,
    round,
    setRound,
    color,
    setColor,
    pickedId,
    setPickedId,
    tradeChoice,
    setTradeChoice,
    past,
    setPast,
  };
}

/** 로고가 없는 손님용 — 상호로 만든 로고 3개 중 하나와 색을 고르면 끝. 시안 횟수는 줄지 않습니다. */
export default function LogoMaker({
  maker,
  businessName,
  industry,
  mood = '',
  onDone,
}: {
  maker: ReturnType<typeof useLogoMaker>;
  businessName: string;
  industry: string;
  mood?: string;
  onDone: (picture: CardImage) => void;
}) {
  const { hide, round, color, pickedId } = maker;
  const name = maker.typedName ?? cleanLogoName(businessName);
  const trade = maker.tradeChoice ?? findTrade(industry, name) ?? '';
  const [logos, setLogos] = useState<Logo[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const newest = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panel.current?.focus();
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && hide();
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      before?.focus?.();
    };
  }, [hide]);

  // 글자를 치는 동안에는 그리지 않고, 잠깐 멈추면 그립니다.
  useEffect(() => {
    let stale = false;
    setLoading(true);
    const timer = window.setTimeout(() => {
      makeLogos(name, trade || null)
        .then((next) => {
          if (stale) return;
          setLogos(next);
          setError(null);
        })
        .catch(() => !stale && setError('로고를 만들지 못했어요. 인터넷 연결을 확인하고 다시 열어 주세요.'))
        .finally(() => !stale && setLoading(false));
    }, 250);
    return () => {
      stale = true;
      window.clearTimeout(timer);
    };
  }, [name, trade]);

  const shown = useMemo(() => logos.slice(0, round * LOGO_MAKER.perRound), [logos, round]);
  const previews = useMemo(
    () => shown.map((logo) => renderLogo(logo, color, LOGO_MAKER.previewPx).toDataURL('image/png')),
    [shown, color],
  );
  const past = useMemo(
    () => (maker.past.name === name ? maker.past.logos.filter((logo) => !shown.some((row) => row.id === logo.id)) : []),
    [maker.past, name, shown],
  );
  const pastPreviews = useMemo(() => past.map((logo) => renderLogo(logo, color, LOGO_MAKER.previewPx).toDataURL('image/png')), [past, color]);
  const picked = [...shown, ...past].find((logo) => logo.id === pickedId) ?? null;
  const pickedSymbol = (name && [...(maker.ai.best[trade] ?? []), ...maker.ai.symbols].find((symbol) => symbol.id === pickedId)) || null;
  const left = LOGO_MAKER.rounds - round;

  async function finish() {
    if (!picked && !pickedSymbol) return;
    setSaving(true);
    try {
      if (pickedSymbol) onDone(await aiLogoFile(maker.ai, pickedSymbol, name, color));
      else if (picked) onDone({ file: await logoFile(picked, name, color) });
      hide();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '로고를 만들지 못했어요. 다시 눌러 주세요.');
      setSaving(false);
    }
  }

  function changeTrade(next: string) {
    if (!loading) maker.setPast({ name, logos: [...past, ...shown] });
    maker.setTradeChoice(next);
  }

  function more() {
    maker.setRound(round + 1);
    window.setTimeout(() => newest.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 60);
  }

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="presentation">
      <button type="button" tabIndex={-1} aria-label="로고 만들기 닫기" onClick={hide} className="absolute inset-0 cursor-default bg-ink-900/50" />
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="logo-maker-title"
        data-testid="logo-maker"
        className="relative flex max-h-[92dvh] w-full max-w-[520px] flex-col rounded-t-3xl bg-white shadow-2xl outline-none sm:rounded-3xl"
      >
        <div className="flex items-center justify-between border-b border-ink-100 py-2 pl-5 pr-2">
          <h2 id="logo-maker-title" className="text-[17px] font-extrabold text-ink-900">
            로고 만들기
          </h2>
          <button type="button" onClick={hide} aria-label="닫기" data-testid="logo-maker-close" className="grid h-11 w-11 place-items-center rounded-full text-ink-600">
            <IconClose className="h-5 w-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="logo-maker-name" className="block text-[13px] font-bold text-ink-800">
                로고에 넣을 이름
              </label>
              <input
                id="logo-maker-name"
                data-testid="logo-maker-name"
                value={name}
                maxLength={LOGO_MAKER.nameMax}
                onChange={(event) => maker.setTypedName(event.target.value)}
                placeholder="상호를 적어 주세요"
                autoComplete="off"
                className="field mt-1.5 !px-3 !text-[16px]"
              />
              <p className="mt-1 text-[12px] text-ink-600">한글·영어·한자 모두 돼요.</p>
            </div>
            <div>
              <label htmlFor="logo-maker-trade" className="block text-[13px] font-bold text-ink-800">
                업종 그림
              </label>
              <select
                id="logo-maker-trade"
                data-testid="logo-maker-trade"
                value={trade}
                onChange={(event) => changeTrade(event.target.value)}
                className="field mt-1.5 !px-3 !text-[16px]"
              >
                <option value="">고르지 않음</option>
                {LOGO_TRADES.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <BestLogos ai={maker.ai} name={name} trade={trade} mood={mood} color={color} pickedId={pickedId} onPick={maker.setPickedId} />

          <p id="logo-maker-colors" className="mt-4 text-[13px] font-bold text-ink-800">
            색
          </p>
          <div role="radiogroup" aria-labelledby="logo-maker-colors" className="mt-1 grid grid-cols-9">
            {LOGO_COLORS.map((row) => (
              <button
                key={row.id}
                type="button"
                role="radio"
                aria-checked={color.id === row.id}
                aria-label={row.label}
                title={row.label}
                data-testid={`logo-color-${row.id}`}
                onClick={() => maker.setColor(row)}
                className="grid h-11 place-items-center"
              >
                <span
                  className={`h-7 w-7 rounded-full ${color.id === row.id ? 'ring-2 ring-ink-900 ring-offset-2' : ''}`}
                  style={{ background: `linear-gradient(135deg, ${row.main} 62%, ${row.accent} 62%)` }}
                />
              </button>
            ))}
          </div>

          <p className="mt-4 text-[13px] font-bold text-ink-800" id="logo-maker-list">
            마음에 드는 로고를 눌러 주세요
          </p>
          {previews.length > 0 ? (
            <div role="radiogroup" aria-labelledby="logo-maker-list" className={`mt-2 grid gap-2 ${loading ? 'opacity-50' : ''}`}>
              {shown.map((logo, index) => (
                <div key={logo.id} ref={index === (round - 1) * LOGO_MAKER.perRound ? newest : undefined} className="scroll-mt-2">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={picked?.id === logo.id}
                    aria-label={`${index + 1}번 로고`}
                    data-testid={`logo-option-${index + 1}`}
                    onClick={() => maker.setPickedId(logo.id)}
                    className={`grid h-28 w-full place-items-center rounded-xl border bg-white p-3 ${
                      picked?.id === logo.id ? 'border-brand-600 ring-2 ring-brand-600' : 'border-ink-200'
                    }`}
                  >
                    <img src={previews[index]} alt="" className="max-h-[88px] max-w-[88%] object-contain" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-2 rounded-xl bg-ink-50 px-4 py-8 text-center text-[13px] text-ink-600" role="status">
              {loading ? '로고를 만드는 중이에요…' : '이름을 적으면 로고가 나와요.'}
            </p>
          )}

          {previews.length > 0 &&
            (left > 0 ? (
              <button type="button" data-testid="logo-maker-more" onClick={more} className="btn-ghost mt-3 w-full !py-3 !text-[14px]">
                다른 로고 보기 ({left}번 남음)
              </button>
            ) : (
              <p data-testid="logo-maker-end" className="mt-3 text-center text-[13px] text-ink-600">
                준비한 로고는 여기까지예요. {maker.ai.plates.length > 0 ? '마음에 드는 게 없으면 아래 AI 로고도 보세요.' : '위에서 골라 주세요.'}
              </p>
            ))}

          {pastPreviews.length > 0 && (
            <>
              <p id="logo-maker-past" className="mt-4 text-[13px] font-bold text-ink-800">
                지나간 로고
              </p>
              <div role="radiogroup" aria-labelledby="logo-maker-past" className="mt-2 grid grid-cols-3 gap-2">
                {past.map((logo, index) => (
                  <button
                    key={logo.id}
                    type="button"
                    role="radio"
                    aria-checked={picked?.id === logo.id}
                    aria-label={`지나간 로고 ${index + 1}번`}
                    data-testid={`logo-past-${index + 1}`}
                    onClick={() => maker.setPickedId(logo.id)}
                    className={`grid h-20 place-items-center rounded-xl border bg-white p-2 ${
                      picked?.id === logo.id ? 'border-brand-600 ring-2 ring-brand-600' : 'border-ink-200'
                    }`}
                  >
                    <img src={pastPreviews[index]} alt="" className="max-h-16 max-w-full object-contain" />
                  </button>
                ))}
              </div>
            </>
          )}
          {previews.length > 0 && (
            <AiLogos
              ai={maker.ai}
              name={name}
              trade={trade}
              industry={industry}
              mood={mood}
              color={color}
              pickedId={pickedId}
              onPick={maker.setPickedId}
            />
          )}
          <p className="mt-3 text-[12px] leading-relaxed text-ink-600">{LOGO_NOTICE}</p>
        </div>

        <div className="border-t border-ink-100 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
          {error && (
            <p role="alert" className="mb-2 text-[13px] font-semibold text-rose-600">
              {error}
            </p>
          )}
          <button
            type="button"
            data-testid="logo-maker-done"
            disabled={(!picked && !pickedSymbol) || loading || saving}
            onClick={() => void finish()}
            className="btn-primary w-full"
          >
            {picked || pickedSymbol ? '이 로고 쓰기' : '로고를 골라 주세요'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
