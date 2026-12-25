import { useEffect, useMemo, useRef, useState } from 'react';
import { won } from '../../lib/format';
import { pageListText } from '../../lib/page-list';
import { PageViewer, type PageView } from '../../lib/page-view';
import type { PageColors } from './quote';

export const GRAY_CONFIRM_ID = 'ink-gray-confirm';
export const GRAY_CONFIRM_ERROR = '흑백으로 뽑을 쪽의 그림을 보고 확인해 주세요.';

/**
 * 컬러 쪽 하나씩 보기 — 색이 어디 있는지 표시하고, 그 쪽만 흑백으로 뽑게 고칩니다.
 * 흑백으로 바꾼 쪽은 바뀐 모습을 보고 확인해야 다음으로 넘어갑니다.
 */
export default function ColorPages({
  files,
  value,
  mono,
  faint,
  saving,
  confirmed,
  onConfirm,
  onGray,
  problem,
  busy,
}: {
  files: { raw: File; pages: number }[];
  value: PageColors;
  /** 원래 흑백인 쪽수 */
  mono: number;
  /** 흑백으로 바꾸면 연한 색이 잘 안 보일 수 있는 쪽 */
  faint: number[];
  /** 한 쪽을 흑백으로 바꾸면 줄어드는 금액 (전체 부수) */
  saving: number;
  confirmed: boolean;
  onConfirm: (confirmed: boolean) => void;
  onGray: (gray: number[]) => void;
  /** 흑백으로 바꿀 수 없는 까닭 */
  problem: string | null;
  busy: boolean;
}) {
  const viewer = useMemo(() => new PageViewer(files), [files]);
  useEffect(() => () => viewer.close(), [viewer]);
  const [open, setOpen] = useState<number | null>(null);
  const gray = new Set(value.gray);
  const color = value.color.filter((page) => !gray.has(page));
  const faintGray = value.gray.filter((page) => faint.includes(page));
  const index = open === null ? -1 : value.color.indexOf(open);

  const toggle = (page: number) =>
    onGray(gray.has(page) ? value.gray.filter((item) => item !== page) : [...value.gray, page].sort((a, b) => a - b));

  return (
    <div data-testid="ink-color-pages" className="mt-3 rounded-xl border border-ink-100 bg-ink-50/50 p-3">
      <p data-testid="ink-page-summary" className="text-[13px] font-bold text-ink-900">
        컬러 {color.length}쪽{color.length > 0 && ` (${pageListText(color)}쪽)`} · 흑백 {mono + value.gray.length}쪽
      </p>
      <p className="mt-1 text-[12px] leading-relaxed text-ink-600">쪽 번호를 누르면 어디에 색이 있는지 보여요. 색이 필요 없는 쪽은 흑백으로 뽑을 수 있어요.</p>

      <div className="mt-2 flex max-h-44 flex-wrap gap-1.5 overflow-y-auto p-0.5" role="group" aria-label="컬러 쪽">
        {value.color.map((page) => (
          <button
            key={page}
            type="button"
            data-testid={`ink-page-${page}`}
            aria-pressed={open === page}
            onClick={() => setOpen(open === page ? null : page)}
            className={`min-h-10 min-w-11 rounded-lg border px-2 text-[12px] font-bold ${
              gray.has(page) ? 'border-ink-300 bg-ink-100 text-ink-600' : 'border-rose-200 bg-white text-rose-700'
            } ${open === page ? 'ring-2 ring-brand-600' : ''}`}
          >
            {page}쪽{gray.has(page) && <span className="block text-[10px] font-semibold">흑백으로</span>}
          </button>
        ))}
      </div>

      {open !== null && index >= 0 && (
        <div data-testid="ink-page-view" className="mt-3 rounded-xl border border-ink-200 bg-white p-2.5">
          <div className="mb-2 flex items-center justify-between gap-2 text-[13px] font-bold text-ink-900">
            <button type="button" disabled={index === 0} onClick={() => setOpen(value.color[index - 1])} className="min-h-10 px-2 text-brand-700 disabled:text-ink-300">
              이전
            </button>
            <span>{open}쪽 · {gray.has(open) ? '흑백으로 뽑아요' : '컬러로 뽑아요'}</span>
            <button
              type="button"
              disabled={index === value.color.length - 1}
              onClick={() => setOpen(value.color[index + 1])}
              className="min-h-10 px-2 text-brand-700 disabled:text-ink-300"
            >
              다음
            </button>
          </div>
          <PagePicture viewer={viewer} page={open} gray={gray.has(open)} />
          <button
            type="button"
            data-testid="ink-page-toggle"
            disabled={busy}
            onClick={() => toggle(open)}
            className={`mt-2 min-h-11 w-full rounded-xl px-3 text-[13px] font-bold disabled:opacity-60 ${
              gray.has(open) ? 'border border-ink-200 bg-white text-ink-800' : 'bg-ink-900 text-white'
            }`}
          >
            {busy ? '확인하는 중이에요…' : gray.has(open) ? '다시 컬러로 뽑기' : `이 쪽은 흑백으로 뽑기 (${won(saving)} 줄어요)`}
          </button>
        </div>
      )}

      <div className="mt-2 grid grid-cols-2 gap-2">
        <button
          type="button"
          data-testid="ink-gray-all"
          disabled={busy || color.length === 0}
          onClick={() => onGray(value.color)}
          className="min-h-11 rounded-xl border border-ink-200 bg-white px-2 text-[12px] font-bold text-ink-800 disabled:opacity-50"
        >
          모두 흑백으로
        </button>
        <button
          type="button"
          data-testid="ink-gray-none"
          disabled={busy || value.gray.length === 0}
          onClick={() => onGray([])}
          className="min-h-11 rounded-xl border border-ink-200 bg-white px-2 text-[12px] font-bold text-ink-800 disabled:opacity-50"
        >
          모두 컬러로 되돌리기
        </button>
      </div>
      {problem && (
        <p role="alert" data-testid="ink-gray-problem" className="mt-2 text-[12px] font-semibold leading-relaxed text-rose-600">
          이 파일은 흑백으로 바꿔 드릴 수 없어요. {problem}
        </p>
      )}

      {value.gray.length > 0 && color.length > 0 && (
        <div id={GRAY_CONFIRM_ID} data-testid="ink-gray-confirm-box" className="mt-3 rounded-xl border border-ink-200 bg-white p-2.5">
          <p className="text-[13px] font-bold text-ink-900">
            흑백으로 뽑는 {value.gray.length}쪽은 이렇게 나와요 <span className="font-semibold text-brand-700">({won(saving * value.gray.length)} 줄었어요)</span>
          </p>
          <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
            {value.gray.map((page) => (
              <button key={page} type="button" onClick={() => setOpen(page)} className="w-24 shrink-0 text-center text-[11px] font-semibold text-ink-700">
                <PagePicture viewer={viewer} page={page} gray small />
                {page}쪽
              </button>
            ))}
          </div>
          {faintGray.length > 0 && <FaintWarning pages={faintGray} />}
          <label className="mt-2 flex cursor-pointer items-start gap-2.5 text-[13px] leading-relaxed text-ink-800">
            <input
              type="checkbox"
              data-testid="ink-gray-agree"
              checked={confirmed}
              onChange={(event) => onConfirm(event.target.checked)}
              className="mt-0.5 h-5 w-5 shrink-0 rounded border-ink-200 text-brand-600 focus:ring-brand-500"
            />
            <span>
              <strong className="font-bold">[필수]</strong> 흑백으로 나올 모습을 확인했어요. 이 쪽들은 색 없이 인쇄해요.
            </span>
          </label>
        </div>
      )}
    </div>
  );
}

function FaintWarning({ pages }: { pages: number[] }) {
  return (
    <p data-testid="ink-gray-faint" className="mt-2 rounded-lg bg-amber-50 px-2.5 py-2 text-[12px] font-semibold leading-relaxed text-amber-800">
      {pageListText(pages, 12)}쪽은 노란색처럼 연한 색이 있어요. 흑백으로 뽑으면 그 글자나 그림이 잘 안 보일 수 있으니 꼭 크게 봐 주세요.
    </p>
  );
}

/** 화면에 들어올 때만 그립니다. */
function PagePicture({ viewer, page, gray, small = false }: { viewer: PageViewer; page: number; gray: boolean; small?: boolean }) {
  const box = useRef<HTMLSpanElement>(null);
  const [state, setState] = useState<{ page: number; view: PageView | null; failed: boolean }>({ page, view: null, failed: false });
  useEffect(() => {
    let alive = true;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      viewer.view(page).then(
        (view) => alive && setState({ page, view, failed: false }),
        () => alive && setState({ page, view: null, failed: true }),
      );
    });
    if (box.current) observer.observe(box.current);
    return () => {
      alive = false;
      observer.disconnect();
    };
  }, [viewer, page]);
  const view = state.page === page ? state.view : null;
  return (
    <span
      ref={box}
      className="relative mx-auto block w-full overflow-hidden rounded-md border border-ink-200 bg-white"
      style={{ aspectRatio: view?.ratio ?? 210 / 297 }}
    >
      {view ? (
        <>
          <img src={gray ? view.gray : view.color} alt={`${page}쪽 ${gray ? '흑백으로 뽑은 모습' : '원본'}`} data-testid={small ? undefined : 'ink-page-picture'} className="block h-full w-full" />
          {!small && !gray &&
            view.marks.map((mark, index) => (
              <span
                key={index}
                aria-hidden="true"
                data-testid="ink-page-mark"
                className="absolute rounded border-2 border-rose-500"
                style={{
                  left: `calc(${mark.left * 100}% - 4px)`,
                  top: `calc(${mark.top * 100}% - 4px)`,
                  width: `calc(${mark.width * 100}% + 8px)`,
                  height: `calc(${mark.height * 100}% + 8px)`,
                }}
              />
            ))}
        </>
      ) : (
        <span className="grid h-full place-items-center px-1 text-[11px] font-medium text-ink-500">{state.failed ? '그리지 못했어요' : '그리는 중…'}</span>
      )}
    </span>
  );
}
