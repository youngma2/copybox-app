import { useEffect, useRef, useState } from 'react';
import { LOGO_ENHANCE } from '../../config/logo-maker';
import { prepareLogo, type CardImage, type EnhancePick } from '../../lib/card-image';
import { cropLogo, readEnhanced, redrawEnhanced, type Enhanced } from '../../lib/logo-enhance';
import type { Letters } from '../../lib/logo-letters';
import { store } from '../../lib/storage';
import LogoLetters from './LogoLetters';

type Status = 'idle' | 'waiting' | 'failed' | 'off' | 'changed';

const NOTICE: Record<Exclude<Status, 'idle' | 'waiting'>, string> = {
  off: '지금은 AI가 쉬고 있어요. 원래 로고로 계속하실 수 있어요.',
  failed: '보정한 로고를 받지 못했어요. 원래 로고로 계속하실 수 있어요.',
  changed: '보정하면서 로고 모양이 달라져 쓰지 않았어요. 원래 로고로 계속하거나 더 큰 파일을 넣어 주세요.',
};

/** 보정한 그림도 손님이 올린 로고처럼 안쪽 흰색과 크기를 봅니다 */
async function ready(made: Enhanced): Promise<NonNullable<CardImage['enhanced']>> {
  const { file, white, blurry } = await prepareLogo(made.file);
  return { ...made, file, white, blurry };
}

/** 작은 로고 — 더 큰 파일이 없으면 보정할지 묻고, 결과를 나란히 보여 줘 고르게 합니다. 고르기 전에는 원래 로고 그대로입니다.
 *  보정은 파일마다 한 번. 결과를 보고 보정한 로고·원래 로고·새 파일 가운데 정합니다(영민님 2026-12-25). */
export default function LogoEnhance({ testId, value, onChange, onBigger }: { testId: string; value: CardImage; onChange: (next: CardImage) => void; onBigger: () => void }) {
  const [status, setStatus] = useState<Status>('idle');
  /** 지금 기다리는 부탁. 그만두거나 로고를 바꾸면 앞의 답은 버립니다. */
  const current = useRef(0);
  useEffect(() => () => void (current.current = -1), []);
  const latest = useRef({ value, onChange });
  latest.current = { value, onChange };
  const small = value.small;
  if (!small) return null;

  async function ask({ file: source, pixels }: NonNullable<CardImage['small']>) {
    const mine = (current.current += 1);
    const live = () => current.current === mine;
    setStatus('waiting');
    try {
      const before = await cropLogo(source, pixels);
      const blob = await new Promise<Blob | null>((resolve) => before.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('그림을 읽지 못했어요.');
      const deadline = Date.now() + LOGO_ENHANCE.timeoutMs;
      let job = await store.requestLogoEnhance(blob);
      while (live() && job.status === 'waiting') {
        if (Date.now() > deadline) throw new Error('기다리는 시간이 지났어요.');
        await new Promise((resolve) => window.setTimeout(resolve, LOGO_ENHANCE.pollMs));
        if (live()) job = await store.getLogoEnhance(job.id);
      }
      if (!live()) return;
      if (job.status !== 'done' || !job.image) {
        setStatus(job.status === 'off' ? 'off' : 'failed');
        return;
      }
      const made = await readEnhanced(before, job, source.name);
      if (!live()) return;
      if (!made) {
        setStatus('changed');
        return;
      }
      const enhanced = await ready(made);
      if (!live()) return;
      setStatus('idle');
      latest.current.onChange({ ...latest.current.value, enhanced });
    } catch {
      if (live()) setStatus('failed');
    }
  }

  /** 고른 모습을 로고로. 안쪽 흰색을 이미 골랐으면 그 선택을 이어 갑니다 */
  function pick(choice: EnhancePick, from: CardImage = value) {
    const version = choice === 'after' ? from.enhanced : small;
    if (!version) return;
    const whitePicked = version.white ? from.whitePicked : undefined;
    onChange({
      ...from,
      enhancedPicked: choice,
      file: version.white && whitePicked ? version.white[whitePicked] : version.file,
      white: version.white,
      whitePicked,
      blurry: choice === 'after' ? version.blurry : true,
    });
  }

  /** 글자를 고쳤습니다. 보정한 로고를 이미 골랐으면 고친 것으로 바꿉니다 */
  async function retype(made: Enhanced, letters: Letters) {
    const mine = (current.current += 1);
    const enhanced = await ready(await redrawEnhanced(made, letters));
    if (current.current !== mine) return;
    const next = { ...latest.current.value, enhanced };
    if (next.enhancedPicked === 'after') pick('after', next);
    else latest.current.onChange(next);
  }

  if (value.enhanced) {
    const made = value.enhanced;
    const { previews, sample, letters } = made;
    return (
      <div data-testid={`${testId}-compare`} className="mt-3">
        <p id={`${testId}-compare-title`} className="text-[13px] font-bold text-ink-900">
          어느 로고로 할까요?
        </p>
        <p className="mt-0.5 text-[12px] leading-relaxed text-ink-700">글자와 숫자가 원래와 같은지 확인해 주세요. 아래쪽은 한 곳을 크게 본 거예요. 안 고르면 원래 로고로 만들어요.</p>
        {sample && (
          <p data-testid={`${testId}-compare-sample`} className="mt-1.5 rounded-lg bg-amber-50 px-3 py-2 text-[12px] font-semibold text-amber-800">
            지금 보이는 것은 견본이에요. AI가 보정한 그림이 아니에요.
          </p>
        )}
        <div role="radiogroup" aria-labelledby={`${testId}-compare-title`} className="mt-2 grid grid-cols-2 gap-2">
          {(['before', 'after'] as const).map((choice) => (
            <button
              key={choice}
              type="button"
              role="radio"
              aria-checked={value.enhancedPicked === choice}
              data-testid={`${testId}-compare-${choice}`}
              onClick={() => pick(choice)}
              className={`min-w-0 rounded-xl border bg-white p-1.5 text-center transition ${value.enhancedPicked === choice ? 'border-brand-600 ring-2 ring-brand-600' : 'border-ink-200'}`}
            >
              <span className="grid h-24 place-items-center overflow-hidden rounded-lg bg-ink-100 p-2">
                <img src={previews[choice].whole} alt="" className="h-full min-h-0 w-full object-contain" />
              </span>
              <span className="mt-1.5 grid h-28 place-items-center overflow-hidden rounded-lg bg-ink-100">
                <img src={previews[choice].detail} alt="" className="h-full min-h-0 w-full object-contain" />
              </span>
              <span className="mt-1.5 block pb-0.5 text-[13px] font-bold text-ink-900">{choice === 'before' ? '원래 로고' : '보정한 로고'}</span>
            </button>
          ))}
        </div>
        {letters && <LogoLetters testId={testId} letters={letters} picture={previews.after.whole} onChange={(next) => retype(made, next)} />}
        <button type="button" data-testid={`${testId}-compare-new`} onClick={onBigger} className="mt-2 min-h-11 w-full rounded-xl border border-ink-200 bg-white px-2 text-[13px] font-bold text-ink-800">
          새 파일 올리기
        </button>
      </div>
    );
  }

  if (status === 'waiting') {
    return (
      <div role="status" data-testid={`${testId}-enhance-waiting`} className="mt-3 rounded-xl bg-brand-50 px-4 py-4 text-center">
        <span aria-hidden="true" className="mx-auto block h-7 w-7 animate-spin rounded-full border-[3px] border-brand-200 border-t-brand-600" />
        <p className="mt-2 text-[14px] font-bold text-ink-900">AI가 로고를 보정하고 있어요</p>
        <p className="mt-1 text-[13px] leading-relaxed text-ink-700">{LOGO_ENHANCE.waitSeconds}초쯤 걸려요.</p>
        <button
          type="button"
          data-testid={`${testId}-enhance-stop`}
          onClick={() => {
            current.current += 1;
            setStatus('idle');
          }}
          className="mt-1 min-h-11 px-4 text-[13px] font-semibold text-ink-600"
        >
          그만두기
        </button>
      </div>
    );
  }

  // 한 번 보정한 결과를 쓸 수 없으면 다시 해도 같으므로 다시 묻지 않습니다
  const changed = status === 'changed';
  const button = 'min-h-11 rounded-xl border px-2 text-[13px] font-bold';
  return (
    <div data-testid={`${testId}-enhance`} className="mt-3">
      {status !== 'idle' && (
        <p role="alert" data-testid={`${testId}-enhance-notice`} className="mb-2 rounded-xl bg-ink-100 px-3 py-2.5 text-[13px] leading-relaxed text-ink-800">
          {NOTICE[status]}
        </p>
      )}
      {!changed && (
        <>
          <p className="text-[13px] font-bold text-ink-900">더 큰 파일이 없으면 보정을 할까요?</p>
          <p className="mt-0.5 text-[12px] leading-relaxed text-ink-700">AI가 또렷하게 만들어요. 결과를 보고 고르실 수 있어요. 보내신 로고는 하루 뒤 지워요.</p>
        </>
      )}
      <div className={`mt-2 grid gap-2 ${changed ? '' : 'grid-cols-2'}`}>
        <button type="button" data-testid={`${testId}-enhance-bigger`} onClick={onBigger} className={`${button} border-ink-200 bg-white text-ink-800`}>
          더 큰 파일 넣기
        </button>
        {!changed && (
          <button type="button" data-testid={`${testId}-enhance-ask`} onClick={() => void ask(small)} className={`${button} border-brand-600 bg-white text-brand-700`}>
            {status === 'idle' ? '보정해 보기' : '다시 해 보기'}
          </button>
        )}
      </div>
    </div>
  );
}
