import { useEffect, useMemo, useRef, useState } from 'react';
import type { CardSizeOption } from '../../config/business-card';
import { CARD_BACKS, cardBackLabel, type CardBackId } from '../../config/card-back';
import { drawCardBack, loadBackLogo, type BackLogo } from '../../lib/card-back';
import { won } from '../../lib/format';

/** 단면 손님에게 보여 주는 추천 뒷면 — [이 뒷면 넣기]를 눌러야만 양면으로 바뀝니다. */
export default function CardBackPicker({
  size,
  portrait,
  logoFile,
  company,
  industry,
  price,
  value,
  onChange,
}: {
  size: CardSizeOption;
  portrait: boolean;
  logoFile: File | null;
  company: string;
  industry: string;
  /** 양면으로 바꿀 때 더하는 금액 */
  price: number;
  /** 넣은 뒷면. 단면이면 null */
  value: CardBackId | null;
  onChange: (next: CardBackId | null) => void;
}) {
  const root = useRef<HTMLElement>(null);
  const [seen, setSeen] = useState(false);
  const [logo, setLogo] = useState<BackLogo | null>(null);
  const [picked, setPicked] = useState<CardBackId | null>(null);
  const [closed, setClosed] = useState(false);

  // 이 칸이 보일 때 처음 그립니다(상호 글꼴을 미리 받지 않게).
  useEffect(() => {
    if (!root.current) return;
    const observer = new IntersectionObserver((rows) => rows.some((row) => row.isIntersecting) && setSeen(true), { rootMargin: '800px' });
    observer.observe(root.current);
    return () => observer.disconnect();
  }, []);

  const latest = useRef({ value, onChange });
  latest.current = { value, onChange };
  useEffect(() => {
    if (!seen && !latest.current.value) return;
    let stale = false;
    const timer = window.setTimeout(() => {
      loadBackLogo(logoFile, company, industry)
        .catch(() => null)
        .then((next) => {
          if (stale) return;
          setLogo(next);
          // 로고와 상호를 모두 빼면 채울 것이 없으므로 단면으로 돌립니다.
          if (!next && latest.current.value) latest.current.onChange(null);
        });
    }, 300);
    return () => {
      stale = true;
      window.clearTimeout(timer);
    };
  }, [seen, logoFile, company, industry]);

  const previews = useMemo(
    () => (logo ? CARD_BACKS.map((back) => ({ ...back, src: drawCardBack(back.id, logo, { size, portrait }, 720, false).toDataURL('image/png') })) : []),
    [logo, size, portrait],
  );
  const chosen = previews.find((row) => row.id === value);
  const pickedPreview = previews.find((row) => row.id === picked);
  const button = 'min-h-12 rounded-xl border px-3 py-2 text-[14px] font-bold transition disabled:opacity-50';

  return (
    <section ref={root} data-testid="card-back" aria-labelledby="card-back-title" className={previews.length ? 'card px-4 py-5 sm:px-5 md:px-6' : ''}>
      {previews.length > 0 && (
        <h3 id="card-back-title" className="text-[15px] font-bold tracking-tight text-ink-900">
          {value ? '뒷면' : '추천 뒷면'}
        </h3>
      )}

      {previews.length > 0 && value && chosen && (
        <div data-testid="card-back-added">
          <p className="mt-1 text-[13px] text-ink-700">
            {cardBackLabel(value)} 뒷면을 넣었어요. 양면이라 <strong className="num text-ink-900">{won(price)}</strong>이 더해졌어요.
          </p>
          <img src={chosen.src} alt={`${chosen.label} 뒷면`} className="mt-3 max-h-56 w-auto max-w-full rounded-md border border-ink-200" />
          <button type="button" data-testid="card-back-undo" onClick={() => onChange(null)} className={`${button} mt-3 w-full border-ink-300 bg-white text-ink-900 sm:w-auto sm:px-6`}>
            뒷면 빼고 단면으로
          </button>
        </div>
      )}

      {previews.length > 0 && !value && closed && (
        <div className="mt-2 flex items-center justify-between gap-2 text-[13px] text-ink-800" data-testid="card-back-closed">
          <span>단면으로 만들어요. 뒷면은 비워 둬요.</span>
          <button type="button" data-testid="card-back-reopen" onClick={() => setClosed(false)} className="min-h-11 shrink-0 font-bold text-brand-700">
            뒷면 보기
          </button>
        </div>
      )}

      {previews.length > 0 && !value && !closed && (
        <>
          <p className="mt-1 text-[13px] leading-relaxed text-ink-700">
            지금은 단면이라 뒷면이 비어 있어요. {logo?.letters ? '상호로' : '로고로'} 채우면 이렇게 나와요.
          </p>
          <div className="mt-3 grid grid-cols-3 gap-2 sm:gap-3" role="radiogroup" aria-label="추천 뒷면">
            {previews.map((row) => (
              <button
                key={row.id}
                type="button"
                role="radio"
                aria-checked={picked === row.id}
                data-testid={`card-back-${row.id}`}
                onClick={() => setPicked(row.id)}
                className={`rounded-xl border p-1.5 text-center sm:p-2 transition ${picked === row.id ? 'border-brand-600 ring-2 ring-brand-600' : 'border-ink-200 hover:border-ink-300'}`}
              >
                <img src={row.src} alt="" className="w-full rounded-md border border-ink-100" />
                <span className="mt-1.5 block text-[13px] font-semibold text-ink-900">{row.label}</span>
              </button>
            ))}
          </div>
          {pickedPreview && <img src={pickedPreview.src} alt={`${pickedPreview.label} 뒷면 크게 보기`} data-testid="card-back-large" className="mx-auto mt-3 max-h-72 w-auto max-w-full rounded-md border border-ink-200 sm:hidden" />}
          {logo?.letters && <p className="mt-2 text-[12px] text-ink-600">위에서 로고를 넣거나 만들면 그 로고로 바뀌어요.</p>}
          <p data-testid="card-back-price" className="mt-3 text-[13px] text-ink-700">
            양면 출력으로 바꾸면 <span className="num">{won(price)}</span>이 더해져요.
          </p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              data-testid="card-back-add"
              disabled={!picked}
              onClick={() => picked && onChange(picked)}
              className={`${button} border-brand-600 bg-brand-600 text-white`}
            >
              이 뒷면 넣기
              <span className="block text-[13px] font-semibold">양면 출력으로 변경</span>
            </button>
            <button type="button" data-testid="card-back-keep" onClick={() => setClosed(true)} className={`${button} border-ink-300 bg-white text-ink-900`}>
              단면 그대로
              <span className="block text-[13px] font-semibold text-ink-600">뒷면은 비워 두기</span>
            </button>
          </div>
        </>
      )}
    </section>
  );
}
