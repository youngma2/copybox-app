import { useRef, useState } from 'react';
import PostcodeSearch from '../../components/PostcodeSearch';
import { CARD_DUMMY } from '../../config/business-card';
import { hashParam, withParam } from '../../lib/hash';
import { navigate, useHash } from '../../lib/nav';

/** 명함에 인쇄할 주소 — 찾은 도로명 주소를 넣고 층·호수는 이어서 적습니다. 배송지와는 따로입니다. */
export default function CardAddressField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const hash = useHash();
  const searching = hashParam('zip', hash) === 'card';
  const [failed, setFailed] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const toggle = (open: boolean) => navigate(withParam(hash, 'zip', open ? 'card' : null));

  return (
    <>
      <label htmlFor="card-info-address" className="mb-1 block text-[11px] font-semibold text-ink-700">
        주소 (선택)
      </label>
      <div className="mb-1.5 flex gap-2">
        <input
          ref={input}
          id="card-info-address"
          data-testid="card-info-address"
          type="text"
          autoComplete="off"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={CARD_DUMMY.address}
          className="field min-w-0 flex-1 !py-2 !text-[12px]"
        />
        <button
          type="button"
          data-testid="card-find-address"
          aria-expanded={searching}
          onClick={() => {
            setFailed(false);
            toggle(!searching);
          }}
          className="min-h-11 shrink-0 rounded-xl border border-brand-600 bg-white px-3 text-[13px] font-bold text-brand-700"
        >
          {searching ? '닫기' : '주소 찾기'}
        </button>
      </div>
      {searching && (
        <PostcodeSearch
          onFound={({ base }) => {
            // 같은 건물을 다시 고르면 적어 둔 층·호수를 남깁니다.
            if (!value.startsWith(base)) onChange(`${base} `);
            toggle(false);
            window.setTimeout(() => input.current?.focus(), 150);
          }}
          onFail={() => {
            setFailed(true);
            toggle(false);
          }}
        />
      )}
      <p role={failed ? 'status' : undefined} data-testid="card-address-note" className="text-[11px] text-ink-600">
        {failed ? '주소 찾기를 열지 못했어요. 칸에 직접 적어 주세요.' : '명함에 인쇄할 주소예요. 층·호수는 뒤에 이어서 적어 주세요.'}
      </p>
    </>
  );
}
