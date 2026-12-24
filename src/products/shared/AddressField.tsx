import { useEffect, useRef, useState } from 'react';
import { IconClose, IconPin } from '../../components/Icons';
import { GS_FAR_AREAS, GS_FAR_EXTRA, GS_HALF_NOTE, isGsFarStore } from '../../config/delivery';
import { formatAddress, isFarAddress, removeAddress, saveAddress, useAddressBook, type DeliveryAddress } from '../../lib/address-book';
import { won } from '../../lib/format';
import { hashParam, withParam } from '../../lib/hash';
import { navigate, useHash } from '../../lib/nav';
import { embedPostcode } from '../../lib/postcode';

interface AddressFieldProps {
  value: DeliveryAddress;
  /** 주문서에서 확인을 누른 뒤에만 넘어오는 빈칸 안내 */
  error: string | null;
  note?: string;
  onChange: (value: DeliveryAddress) => void;
}

/** 받을 곳 — 택배는 우편번호 찾기 + 상세 주소, 반값택배는 GS25 점포. 저장해 둔 내 주소를 눌러 채웁니다. */
export default function AddressField({ value, error, note, onChange }: AddressFieldProps) {
  const isStore = value.kind === 'gs_half';
  const hash = useHash();
  // 폰 뒤로가기로 검색 화면만 닫히게 주소에 남깁니다.
  const searching = !isStore && hashParam('zip', hash) === '1';
  const [notice, setNotice] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const detailInput = useRef<HTMLInputElement>(null);
  const latest = useRef({ value, onChange, hash });
  latest.current = { value, onChange, hash };

  const saved = useAddressBook().filter((row) => row.kind === value.kind);
  const line = formatAddress(value);
  const isSaved = saved.some((row) => formatAddress(row) === line && isFarAddress(row) === isFarAddress(value));
  const missingDetail = value.apartment && value.detail.trim() === '';

  function closeSearch() {
    navigate(withParam(latest.current.hash, 'zip', null));
  }

  useEffect(() => {
    const element = box.current;
    if (!searching || !element) return;
    let current = true;
    // 폰에서는 아래 메뉴에 가리지 않게 가운데로 올립니다.
    element.scrollIntoView({ behavior: 'smooth', block: 'center' });
    embedPostcode(
      element,
      (found) => {
        if (!current) return;
        const { value: before, onChange: change } = latest.current;
        // 같은 건물을 다시 고르면 적어 둔 동·호수를 남깁니다.
        change({ ...before, ...found, detail: before.base === found.base ? before.detail : '' });
        closeSearch();
        window.setTimeout(() => detailInput.current?.focus(), 150);
      },
      () => current,
    ).catch((caught) => {
      if (!current) return;
      console.error(caught);
      setNotice('우편번호 찾기를 열지 못했어요. 주소를 아래 칸에 직접 적어 주셔도 됩니다.');
      closeSearch();
    });
    return () => {
      current = false;
      element.replaceChildren();
    };
  }, [searching]);

  function change(next: Partial<DeliveryAddress>) {
    setNotice(null);
    onChange({ ...value, ...next });
  }

  return (
    <div className="mt-3">
      {saved.length > 0 && (
        <div className="mb-3" data-testid="address-book">
          <p className="mb-1.5 text-[12px] font-semibold text-ink-800">{isStore ? '저장한 GS25 점포' : '내 주소'}</p>
          <ul className="space-y-1.5">
            {saved.map((row) => {
              const rowLine = formatAddress(row);
              const selected = rowLine === line;
              return (
                <li
                  key={rowLine}
                  className={`flex items-center rounded-xl border ${selected ? 'border-brand-600 bg-brand-50' : 'border-ink-100 bg-white'}`}
                >
                  <button
                    type="button"
                    aria-pressed={selected}
                    data-testid="saved-address"
                    onClick={() => change(row)}
                    className="flex min-h-11 min-w-0 flex-1 items-center gap-2 px-3 py-2 text-left text-[13px] leading-snug text-ink-800"
                  >
                    <IconPin className="h-4 w-4 shrink-0 text-brand-600" />
                    <span className="min-w-0 break-words">{rowLine}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`${rowLine} 지우기`}
                    data-testid="remove-address"
                    onClick={() => {
                      setNotice(removeAddress(row) ? '내 주소에서 지웠어요.' : '이 브라우저에서 지우지 못했어요.');
                    }}
                    className="grid h-11 w-11 shrink-0 place-items-center text-ink-400 hover:text-rose-600"
                  >
                    <IconClose className="h-4 w-4" />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <label htmlFor="order-address" className="mb-1.5 block text-[12px] font-semibold text-ink-800">
        {isStore ? '받으실 GS25 편의점' : '배송지 주소'} <span className="text-brand-600">*</span>
      </label>

      {!isStore && (
        <div className="mb-2 flex gap-2">
          <input
            data-testid="order-zonecode"
            type="text"
            readOnly
            tabIndex={-1}
            aria-label="우편번호"
            value={value.zonecode}
            placeholder="우편번호"
            className="field num min-w-0 flex-1 bg-ink-50"
          />
          <button
            type="button"
            data-testid="find-postcode"
            aria-expanded={searching}
            onClick={() => {
              setNotice(null);
              if (searching) closeSearch();
              else navigate(withParam(hash, 'zip', '1'));
            }}
            className="shrink-0 rounded-xl bg-brand-600 px-4 text-[14px] font-bold text-white transition hover:bg-brand-700"
          >
            {searching ? '닫기' : '우편번호 찾기'}
          </button>
        </div>
      )}

      {searching && (
        <div className="relative mb-2 h-[440px] overflow-hidden rounded-xl border border-ink-200 bg-white" data-testid="postcode-search">
          <p className="absolute inset-0 grid place-items-center text-[12px] text-ink-400">우편번호 찾기를 여는 중이에요…</p>
          <div ref={box} className="absolute inset-0" />
        </div>
      )}

      <input
        id="order-address"
        data-testid="order-address"
        type="text"
        autoComplete={isStore ? 'off' : 'address-line1'}
        value={value.base}
        // 직접 고친 주소는 찾은 우편번호와 다를 수 있어 우편번호를 비웁니다.
        onChange={(event) => change({ base: event.target.value, zonecode: '', apartment: false })}
        placeholder={
          isStore
            ? '예: GS25 일산중산점'
            : '우편번호 찾기 또는 직접 적기'
        }
        aria-invalid={Boolean(error && !value.base.trim())}
        className="field"
      />
      {!isStore && (
        <input
          ref={detailInput}
          data-testid="order-address-detail"
          type="text"
          autoComplete="address-line2"
          aria-label="상세 주소"
          value={value.detail}
          onChange={(event) => change({ detail: event.target.value })}
          placeholder={value.apartment ? '동·호수 (예: 101동 101호)' : '상세 주소 (동·호수, 층)'}
          aria-invalid={Boolean(error && missingDetail)}
          className="field mt-2"
        />
      )}
      {isStore && (
        <label className="mt-2 flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border border-ink-100 px-3 py-2 text-[13px] leading-snug text-ink-800">
          <input
            type="checkbox"
            data-testid="gs-far"
            checked={isFarAddress(value)}
            // 점포 이름에 제주·섬이 있으면 풀 수 없습니다 (DB 도 같은 이름을 확인).
            disabled={isGsFarStore(line)}
            onChange={(event) => change({ far: event.target.checked })}
            className="h-5 w-5 shrink-0 accent-brand-600"
          />
          <span>
            {GS_FAR_AREAS}에 있는 점포예요 <strong className="num whitespace-nowrap">+{won(GS_FAR_EXTRA)}</strong>
          </span>
        </label>
      )}
      {error && <p className="mt-1 text-[11px] font-medium text-rose-600">{error}</p>}

      {value.base.trim() !== '' && !missingDetail && !isSaved && (
        <button
          type="button"
          data-testid="save-address"
          onClick={() =>
            setNotice(
              saveAddress(value)
                ? '저장했어요. 다음 주문 때 바로 채워집니다.'
                : '이 브라우저가 저장을 막고 있어 저장하지 못했어요. 주문은 그대로 하실 수 있어요.',
            )
          }
          className="mt-2 min-h-11 w-full rounded-xl border border-brand-600 bg-white px-3 text-[13px] font-bold text-brand-700 transition hover:bg-brand-50"
        >
          {isStore ? '이 점포를 저장하기' : '내 주소로 저장'}
        </button>
      )}
      {notice && (
        <p role="status" data-testid="address-notice" className="mt-1.5 text-[12px] font-semibold text-brand-700">
          {notice}
        </p>
      )}
      {(saved.length > 0 || value.base.trim() !== '') && (
        <p className="mt-1.5 text-[11px] leading-relaxed text-ink-400" data-testid="address-book-note">
          저장한 주소는 이 기기의 브라우저에만 남고, ✕를 누르거나 로그아웃하면 지워져요. 여럿이 쓰는 컴퓨터에서는 저장하지 마세요.
        </p>
      )}

      {isStore && (
        <p className="mt-1.5 text-[11px] leading-relaxed text-ink-500" data-testid="gs-half-note">
          {GS_HALF_NOTE}
        </p>
      )}
      {note && <p className="mt-1.5 text-[11px] leading-relaxed text-ink-400">{note}</p>}
    </div>
  );
}
