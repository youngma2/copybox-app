import { useEffect, useRef } from 'react';
import { embedPostcode, type FoundAddress } from '../lib/postcode';

/** 카카오 우편번호 검색 화면 — 열려 있는 동안만 그립니다. 열고 닫기는 주소(zip)로 해서 폰 뒤로가기로 검색만 닫힙니다. */
export default function PostcodeSearch({ onFound, onFail }: { onFound: (found: FoundAddress) => void; onFail: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const latest = useRef({ onFound, onFail });
  latest.current = { onFound, onFail };

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    let current = true;
    // 폰에서는 아래 메뉴에 가리지 않게 가운데로 올립니다.
    element.scrollIntoView({ behavior: 'smooth', block: 'center' });
    embedPostcode(
      element,
      (found) => current && latest.current.onFound(found),
      () => current,
    ).catch((caught) => {
      if (!current) return;
      console.error(caught);
      latest.current.onFail();
    });
    return () => {
      current = false;
      element.replaceChildren();
    };
  }, []);

  return (
    <div className="relative mb-2 h-[440px] overflow-hidden rounded-xl border border-ink-200 bg-white" data-testid="postcode-search">
      <p className="absolute inset-0 grid place-items-center text-[12px] text-ink-600">우편번호 찾기를 여는 중이에요…</p>
      <div ref={box} className="absolute inset-0" />
    </div>
  );
}
