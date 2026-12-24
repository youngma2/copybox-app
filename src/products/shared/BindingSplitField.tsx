import { won } from '../../lib/format';
import { bindingPlan, canBindSingle, BINDING_BOOK_MAX } from '../../config/pricing';
import type { Quote } from '../../lib/quote';
import { volumeError, volumeRanges, volumeTips, type SplitOptions } from '../../lib/volumes';

export const SPLIT_FIELD_ID = 'binding-split';

/** 파일을 합쳐 센 쪽 범위 — "1장.pdf 1~120쪽" */
export interface FileRange {
  id: string;
  name: string;
  from: number;
  to: number;
}

export function fileRanges(files: { id: string; name: string; pages: number | null }[]): FileRange[] {
  let end = 0;
  return files.map((file) => {
    const from = end + 1;
    end += file.pages ?? 0;
    return { id: file.id, name: file.name, from, to: end };
  });
}

/**
 * 한 권 최대를 넘는 두꺼운 책 — 나누는 이유를 알리고, 링에 들어가면 [한 권으로 만들기]를 고르게 합니다.
 * 나눠 만들 때는 권마다 끝나는 쪽과 메모를 받습니다.
 */
export default function BindingSplitField({
  quote,
  value,
  files,
  onChange,
}: {
  quote: Quote;
  value: SplitOptions;
  /** 본문 파일이 여러 개일 때 파일마다의 쪽 범위 (쪽수를 직접 적었으면 빈 배열) */
  files: FileRange[];
  onChange: (patch: Partial<SplitOptions>) => void;
}) {
  const { binding, sheetsPerCopy: sheets } = quote;
  if (binding.tiers.length === 0 || sheets <= BINDING_BOOK_MAX) return null;

  const split = bindingPlan(binding, sheets);
  const canSingle = canBindSingle(binding, sheets);
  const splitText = `${sheets % split.volumes === 0 ? '' : '약 '}${split.sheetsPerVolume}장씩 ${split.volumes}권으로`;

  return (
    <div id={SPLIT_FIELD_ID} data-testid="binding-split" className="mt-2.5 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2.5 text-[12px] leading-relaxed text-amber-900">
      <p data-testid="binding-split-note">
        {!canSingle
          ? `${binding.label}은 한 권에 ${binding.ringMax}장까지만 들어가요. ${sheets}장은 한 권으로 만들 수 없어서 ${splitText} 나눠 만들어 드려요.`
          : quote.singleVolume
            ? `${sheets}장을 한 권으로 만들어 드려요. 두껍고 무거워서 넘기기 힘들 수 있어요.`
            : `${sheets}장을 한 권으로 묶으면 두껍고 무거워서 넘기기 힘들어요. ${splitText} 나누는 게 편해서 그렇게 만들어 드려요.`}
      </p>
      {canSingle && (
        <label className="mt-1.5 flex cursor-pointer items-start gap-2 py-1 text-[13px] font-semibold text-ink-800">
          <input
            data-testid="binding-single"
            type="checkbox"
            checked={value.singleVolume}
            onChange={(event) => onChange({ singleVolume: event.target.checked })}
            className="mt-0.5 h-[18px] w-[18px] shrink-0 rounded border-ink-200 text-brand-600 focus:ring-brand-500"
          />
          <span>
            한 권으로 만들기
            <span className="block text-[11px] font-normal text-ink-500">
              1부 제본비 {won(bindingPlan(binding, sheets, true).unitPrice)} (나누면 {won(split.unitPrice)})
            </span>
          </span>
        </label>
      )}
      {quote.volumeEnds && <VolumeFields quote={quote} ends={quote.volumeEnds} value={value} files={files} onChange={onChange} />}
    </div>
  );
}

function VolumeFields({
  quote,
  ends,
  value,
  files,
  onChange,
}: {
  quote: Quote;
  ends: number[];
  value: SplitOptions;
  files: FileRange[];
  onChange: (patch: Partial<SplitOptions>) => void;
}) {
  const ranges = volumeRanges(quote, ends);
  const error = volumeError(ranges, quote.binding);

  return (
    <div className="mt-2 border-t border-amber-200 pt-2.5 text-ink-700">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[13px] font-bold text-ink-800">어디서 나눌까요?</p>
        {value.volumeEnds && (
          <button
            type="button"
            data-testid="volume-even"
            onClick={() => onChange({ volumeEnds: null })}
            className="py-1 text-[12px] font-bold text-brand-700 underline underline-offset-4"
          >
            고르게 나누기
          </button>
        )}
      </div>
      <p className="text-[11px] text-ink-500">
        책에 찍힌 번호가 아니라 파일의 첫 쪽부터 센 쪽수예요.
        {files.length > 1 && ' 파일이 여러 개면 올린 순서대로 이어서 세요.'}
      </p>
      {files.length > 1 && (
        <ul data-testid="volume-files" className="mt-1.5 space-y-0.5 rounded-lg bg-white/70 px-2.5 py-2 text-[11px] text-ink-600">
          {files.map((file) => (
            <li key={file.id} className="flex justify-between gap-2">
              <span className="min-w-0 truncate">{file.name}</span>
              <span className="num shrink-0 font-semibold">
                {file.from}~{file.to}쪽
              </span>
            </li>
          ))}
        </ul>
      )}
      <ul className="mt-2 space-y-1.5">
        {ranges.map((range, index) => (
          <li key={index} data-testid={`volume-${index + 1}`} className="flex items-center gap-1.5 text-[13px]">
            <strong className="w-8 shrink-0 text-ink-900">{index + 1}권</strong>
            <span className="num shrink-0">
              {index === 0 && quote.coverPages > 0 ? '표지 + ' : ''}
              {range.from}쪽 ~
            </span>
            {index < ends.length ? (
              <>
                <input
                  type="text"
                  inputMode="numeric"
                  aria-label={`${index + 1}권 끝쪽`}
                  data-testid={`volume-end-${index + 1}`}
                  value={ends[index] || ''}
                  onChange={(event) => {
                    const page = Number(event.target.value.replace(/\D/g, '').slice(0, 4));
                    onChange({ volumeEnds: ends.map((end, at) => (at === index ? page : end)) });
                  }}
                  className="num w-16 rounded-lg border border-ink-200 bg-white px-2 py-1.5 text-center text-[16px] font-bold text-ink-900"
                />
                <span>쪽</span>
              </>
            ) : (
              <span className="num">{range.to}쪽(끝)</span>
            )}
            {range.to >= range.from && <span className="num ml-auto shrink-0 text-[11px] text-ink-500">{range.sheets}장</span>}
          </li>
        ))}
      </ul>
      {error ? (
        <p role="alert" data-testid="volume-error" className="mt-1.5 font-bold text-rose-600">
          {error}
        </p>
      ) : (
        volumeTips(ranges).map((tip) => (
          <p key={tip} data-testid="volume-tip" className="mt-1.5 text-amber-900">
            {tip}
          </p>
        ))
      )}
      <label className="mt-2 block text-[12px] font-semibold text-ink-700">
        나눌 곳 메모 <span className="font-normal text-ink-500">(선택)</span>
        <textarea
          data-testid="volume-note"
          rows={2}
          maxLength={200}
          value={value.volumeNote}
          onChange={(event) => onChange({ volumeNote: event.target.value })}
          placeholder="예: 1장부터 3장까지 1권, 나머지 2권"
          className="field mt-1 resize-none"
        />
      </label>
    </div>
  );
}

/** 나눈 쪽수가 맞지 않으면 옵션 단계를 넘어가거나 주문하지 못하게 합니다. */
export function splitCheck({
  quote,
  optionStep,
  current,
  go,
}: {
  quote: Quote;
  /** 제본을 고르는 단계 번호 */
  optionStep: number;
  current: number;
  go: (step: number) => void;
}) {
  const message = quote.volumeEnds && volumeError(volumeRanges(quote, quote.volumeEnds), quote.binding);

  function fix() {
    if (current !== optionStep) go(optionStep);
    window.setTimeout(() => {
      document.getElementById(SPLIT_FIELD_ID)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 140);
  }

  return {
    issue: message ? { message, onFix: fix } : null,
    go(next: number) {
      if (message && next > optionStep) fix();
      else go(next);
    },
  };
}
