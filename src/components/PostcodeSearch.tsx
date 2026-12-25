import { useEffect, useRef, useState } from 'react';
import { embedPostcode, retryPostcode, type FoundAddress } from '../lib/postcode';

/** 이만큼 기다려도 검색 화면이 안 뜨면 다시 열기·직접 적기를 보여 줍니다. */
const SLOW_MS = 6000;

interface PostcodeSearchProps {
  onFound: (found: FoundAddress) => void;
  /** [직접 적기] — 검색을 닫고 주소 칸으로 갑니다. */
  onManual: () => void;
}

/** 카카오 우편번호 검색 화면 — 열려 있는 동안만 그립니다. 열고 닫기는 주소(zip)로 해서 폰 뒤로가기로 검색만 닫힙니다. */
export default function PostcodeSearch({ onFound, onManual }: PostcodeSearchProps) {
  const box = useRef<HTMLDivElement>(null);
  const latest = useRef(onFound);
  latest.current = onFound;
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<'opening' | 'slow' | 'failed' | 'ready'>('opening');

  useEffect(() => {
    // 폰에서는 아래 메뉴에 가리지 않게 가운데로 올립니다.
    box.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, []);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    let current = true;
    setState('opening');
    const timer = window.setTimeout(() => setState('slow'), SLOW_MS);
    embedPostcode(
      element,
      (found) => current && latest.current(found),
      () => {
        if (!current) return;
        window.clearTimeout(timer);
        setState('ready');
      },
      () => current,
    ).catch((caught) => {
      if (!current) return;
      console.error(caught);
      window.clearTimeout(timer);
      setState('failed');
    });
    return () => {
      current = false;
      window.clearTimeout(timer);
      element.replaceChildren();
    };
  }, [attempt]);

  const stuck = state === 'slow' || state === 'failed';
  return (
    <div
      className="mb-2 flex h-[440px] flex-col overflow-hidden rounded-xl border border-ink-200 bg-white"
      data-testid="postcode-search"
    >
      {stuck && (
        <div role="status" data-testid="postcode-stuck" className="border-b border-ink-100 bg-ink-50 p-3">
          <p className="text-[13px] font-semibold leading-snug text-ink-800">
            {state === 'failed' ? '우편번호 찾기를 열지 못했어요.' : '우편번호 찾기가 늦게 열리고 있어요.'} 주소를 직접 적으셔도 돼요.
          </p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              data-testid="postcode-retry"
              onClick={() => {
                retryPostcode();
                setAttempt((count) => count + 1);
              }}
              className="min-h-11 flex-1 rounded-xl border border-brand-600 bg-white px-3 text-[13px] font-bold text-brand-700"
            >
              다시 열기
            </button>
            <button
              type="button"
              data-testid="postcode-manual"
              onClick={onManual}
              className="min-h-11 flex-1 rounded-xl border border-ink-200 bg-white px-3 text-[13px] font-bold text-ink-800"
            >
              직접 적기
            </button>
          </div>
        </div>
      )}
      <div className="relative min-h-0 flex-1">
        {(state === 'opening' || state === 'slow') && (
          <p className="absolute inset-0 grid place-items-center text-[12px] text-ink-600">우편번호 찾기를 여는 중이에요…</p>
        )}
        <div ref={box} className="absolute inset-0" />
      </div>
    </div>
  );
}
