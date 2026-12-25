import { useEffect, useRef, useState } from 'react';
import { FACES } from '../../lib/logo-draw';
import { drawLetters, lineCrop, MAX_LETTERS, rankStyles, type LetterLine, type Letters, type TypedText } from '../../lib/logo-letters';

/** 보정한 로고의 글자 — 안 보이던 글은 글꼴로 다시 넣어 두었습니다. 틀린 글은 눌러서 직접 입력합니다. */
export default function LogoLetters({ testId, letters, picture, onChange }: { testId: string; letters: Letters; picture: string; onChange: (next: Letters) => Promise<void> }) {
  const [open, setOpen] = useState<number | null>(null);
  const editor = useRef<HTMLDivElement>(null);
  const lines = letters.lines.filter((line) => line.canType);
  const editing = lines.find((line) => line.id === open);
  useEffect(() => {
    editor.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [open]);
  if (!lines.length) return null;

  const save = async (line: LetterLine) => {
    await onChange({ ...letters, lines: letters.lines.map((other) => (other.id === line.id ? line : other)) });
    setOpen(null);
  };
  const fixed = lines.filter((line) => line.show !== 'ai');

  return (
    <div data-testid={`${testId}-letters`} className="mt-4 border-t border-ink-100 pt-3">
      <p className="text-[13px] font-bold text-ink-900">글자가 다르면 그 글자를 누르세요</p>
      <p className="mt-0.5 text-[12px] leading-relaxed text-ink-700">{fixed.some((line) => line.show === 'typed') ? '흐려서 안 보이던 글자는 새로 넣었어요. ' : ''}누르면 직접 입력할 수 있어요.</p>
      <div className="mt-2 rounded-xl border border-ink-200 bg-ink-100 p-3">
        <div className="relative mx-auto max-w-md">
          <img src={picture} alt="보정한 로고" className="block w-full" />
          {lines.map((line) => (
            <button
              key={line.id}
              type="button"
              aria-label={`${line.typed?.text || line.text || '글자'} 고치기`}
              aria-expanded={open === line.id}
              data-testid={`${testId}-letters-spot-${line.id}`}
              onClick={() => setOpen(line.id)}
              className={`absolute grid place-items-center rounded-md border-2 ${open === line.id ? 'border-brand-600 bg-brand-600/10' : line.show === 'ai' ? 'border-dashed border-ink-400/60' : 'border-brand-600'}`}
              style={{ left: `calc(${line.x * 100}% - 5px)`, top: `calc(${line.y * 100}% - 5px)`, width: `calc(${line.w * 100}% + 10px)`, height: `calc(${line.h * 100}% + 10px)` }}
            />
          ))}
        </div>
      </div>

      {fixed.map((line) => (
        <button
          key={line.id}
          type="button"
          data-testid={`${testId}-letters-row-${line.id}`}
          onClick={() => setOpen(line.id)}
          className="mt-2 flex min-h-12 w-full items-center gap-3 rounded-xl border border-ink-200 bg-white px-3 py-2 text-left"
        >
          <img src={line.crop} alt="원래 글자" className="h-7 w-20 shrink-0 rounded bg-ink-100 object-contain" />
          <span className="min-w-0 flex-1 text-[13px] leading-snug text-ink-900">
            {line.show === 'typed' ? <b className="block break-words">{line.typed?.text}</b> : '읽지 못해 원래 그대로 두었어요'}
          </span>
          <span className="shrink-0 text-[13px] font-bold text-brand-700">{line.show === 'typed' ? '고치기' : '입력하기'}</span>
        </button>
      ))}

      {editing && (
        <div ref={editor}>
          <LineEditor key={editing.id} testId={testId} letters={letters} line={editing} onSave={save} onClose={() => setOpen(null)} />
        </div>
      )}
    </div>
  );
}

type Ranked = Awaited<ReturnType<typeof rankStyles>>;

function LineEditor({ testId, letters, line, onSave, onClose }: { testId: string; letters: Letters; line: LetterLine; onSave: (line: LetterLine) => Promise<void>; onClose: () => void }) {
  const [text, setText] = useState(line.typed?.text ?? line.text);
  const [ranked, setRanked] = useState<Ranked>([]);
  /** 손님이 고른 글꼴. 안 골랐으면 가장 닮은 것 */
  const [picked, setPicked] = useState<TypedText['style'] | undefined>(line.typed?.style);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const value = text.replace(/\s+/g, ' ').trim();

  useEffect(() => {
    if (!value) return;
    let live = true;
    const timer = window.setTimeout(() => {
      rankStyles(letters, line, value).then(
        (next) => live && setRanked(next),
        () => live && setFailed(true),
      );
    }, 250);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [value, letters, line]);

  const same = (a: TypedText['style'], b?: TypedText['style']) => a.face === b?.face && a.weight === b.weight;
  const chosen = ranked.find(({ style }) => same(style, picked)) ?? ranked[0];
  const next: LetterLine | null = value && chosen ? { ...line, show: 'typed', typed: { text: value, ...chosen } } : null;
  const draft = next && lineCrop(drawLetters({ ...letters, lines: letters.lines.map((other) => (other.id === line.id ? next : other)) }), letters, line);

  async function keep(result: LetterLine) {
    setBusy(true);
    setFailed(false);
    try {
      await onSave(result);
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }

  const button = 'min-h-11 rounded-xl border px-2 text-[13px] font-bold disabled:opacity-60';
  const label = 'block text-[12px] font-semibold text-ink-700';
  return (
    <div data-testid={`${testId}-letters-editor`} className="mt-2 rounded-xl border border-brand-600 bg-white p-3">
      <span className={label}>원래 글자</span>
      <img src={line.crop} alt="" className="mt-1 h-16 w-full rounded-lg bg-ink-100 object-contain p-1" />
      <label className="mt-3 block">
        <span className={label}>글자 입력</span>
        <input
          value={text}
          maxLength={MAX_LETTERS}
          autoComplete="off"
          data-testid={`${testId}-letters-text`}
          onChange={(event) => setText(event.target.value)}
          className="mt-1 min-h-12 w-full rounded-xl border border-ink-200 px-3 text-[16px] text-ink-900"
        />
      </label>
      {draft && (
        <>
          <span className={`mt-3 ${label}`}>이렇게 들어가요</span>
          <img src={draft} alt={value} data-testid={`${testId}-letters-draft`} className="mt-1 h-16 w-full rounded-lg bg-ink-100 object-contain p-1" />
          <div role="radiogroup" aria-label="글꼴" className="mt-2 grid grid-cols-2 gap-2">
            {ranked.slice(0, 6).map(({ style }) => (
              <button
                key={`${style.face}-${style.weight}`}
                type="button"
                role="radio"
                aria-checked={same(style, chosen.style)}
                data-testid={`${testId}-letters-face`}
                onClick={() => setPicked(style)}
                style={{ fontFamily: `"${FACES[style.face].family ?? 'Pretendard Variable'}", "Pretendard Variable"`, fontWeight: style.weight }}
                className={`min-h-11 min-w-0 truncate rounded-xl border bg-white px-3 text-[15px] text-ink-900 ${same(style, chosen.style) ? 'border-brand-600 ring-1 ring-brand-600' : 'border-ink-200'}`}
              >
                {value}
              </button>
            ))}
          </div>
          {ranked[0].different && <p className="mt-1.5 text-[12px] leading-relaxed text-amber-800">똑같은 글꼴이 없어 모양이 조금 달라요.</p>}
        </>
      )}
      {failed && (
        <p role="alert" className="mt-2 text-[12px] font-semibold text-rose-600">
          글자를 넣지 못했어요. 다시 눌러 주세요.
        </p>
      )}
      <button type="button" disabled={!next || busy} data-testid={`${testId}-letters-save`} onClick={() => next && void keep(next)} className={`mt-3 w-full border-brand-600 bg-brand-600 text-white ${button}`}>
        {busy ? '넣는 중이에요…' : '이 글자로 넣기'}
      </button>
      <div className={`mt-2 grid gap-2 ${line.show === 'typed' ? 'grid-cols-2' : ''}`}>
        {line.show === 'typed' && (
          <button type="button" disabled={busy} data-testid={`${testId}-letters-undo`} onClick={() => void keep({ ...line, show: line.kept ? 'ai' : 'original', typed: undefined })} className={`border-ink-200 bg-white text-ink-800 ${button}`}>
            원래 글자로 두기
          </button>
        )}
        <button type="button" disabled={busy} data-testid={`${testId}-letters-close`} onClick={onClose} className={`border-ink-200 bg-white text-ink-800 ${button}`}>
          닫기
        </button>
      </div>
    </div>
  );
}
