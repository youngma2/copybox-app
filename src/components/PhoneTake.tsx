import { useCallback, useEffect, useState } from 'react';
import { DropError, phoneKeyFromHash, takeGiven } from '../lib/qr-drop';
import PhotoSave from './PhotoSave';

type Step = { name: 'loading' } | { name: 'ready'; files: File[] } | { name: 'failed'; title: string; again: boolean };

/** PC의 사진 명함 QR을 찍으면 열리는 휴대폰 화면 (#/p?k=열쇠) — 로그인 없이 사진만 저장합니다. */
export default function PhoneTake() {
  const [key, setKey] = useState(() => phoneKeyFromHash(window.location.hash));
  const [step, setStep] = useState<Step>({ name: 'loading' });
  const [round, setRound] = useState(0);
  const again = useCallback(() => setRound((value) => value + 1), []);

  // 같은 창에서 다른 QR을 열면 처음부터 다시 합니다.
  useEffect(() => {
    const onHash = () => setKey(phoneKeyFromHash(window.location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    let alive = true;
    setStep({ name: 'loading' });
    takeGiven(key).then(
      (files) => alive && setStep(files.length > 0 ? { name: 'ready', files } : { name: 'failed', title: '사진을 찾지 못했어요.', again: false }),
      (error: unknown) => {
        if (!alive) return;
        const over = error instanceof DropError && [401, 404, 410].includes(error.status);
        setStep({ name: 'failed', title: over ? error.message : '사진을 받지 못했어요.', again: !over });
      },
    );
    return () => {
      alive = false;
    };
  }, [key, round]);

  return (
    <div className="flex min-h-[100dvh] flex-col bg-white">
      <header className="flex h-14 items-center justify-center border-b border-ink-100">
        <span className="flex items-center gap-2 text-[17px] font-extrabold tracking-tight text-ink-900">
          <img src="./logo/copybox-mark.svg" alt="" className="h-7 w-7" />
          카피박스
        </span>
      </header>
      <main className="mx-auto flex w-full max-w-[460px] flex-1 flex-col px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-7" data-testid="phone-take">
        {step.name === 'ready' ? (
          <>
            <h1 className="text-center text-[24px] font-extrabold tracking-tight text-ink-900">사진 명함이 왔어요</h1>
            <PhotoSave files={step.files} />
          </>
        ) : step.name === 'failed' ? (
          <div role="status" data-testid="phone-take-over" className="grid flex-1 content-center pb-16 text-center">
            <h2 className="break-keep text-[23px] font-extrabold leading-snug tracking-tight text-ink-900">{step.title}</h2>
            <p className="mt-2 break-keep text-[16px] leading-relaxed text-ink-700">{step.again ? '인터넷 연결을 확인하고 다시 눌러 주세요.' : 'PC의 내 주문에서 [사진 명함 만들기]를 누르고 새 QR을 찍어 주세요.'}</p>
            {step.again && (
              <button type="button" onClick={again} className="btn-primary mt-6 w-full !py-4 !text-[17px]">
                다시 받기
              </button>
            )}
          </div>
        ) : (
          <div className="grid flex-1 place-items-center">
            <span className="h-9 w-9 animate-spin-slow rounded-full border-[3px] border-brand-100 border-t-brand-600" />
          </div>
        )}
      </main>
    </div>
  );
}
