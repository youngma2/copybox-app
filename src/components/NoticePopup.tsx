import { useEffect, useState } from 'react';
import { ANNOUNCEMENT } from '../config/store';
import { IconBook, IconClose, IconPrinter, IconPercent } from './Icons';

const DISMISS_KEY = 'copybox.notice.dismissUntil';
const POINT_ICON = { print: IconPrinter, binding: IconBook, eco: IconPercent };

function endOfToday(): number {
  const date = new Date();
  date.setHours(23, 59, 59, 999);
  return date.getTime();
}

/** 홈페이지를 처음 열 때 한 번 나오는 안내 */
export default function NoticePopup({ onOrder }: { onOrder: () => void }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  useEffect(() => {
    let dismissedUntil = 0;
    try {
      dismissedUntil = Number(localStorage.getItem(DISMISS_KEY) ?? 0);
    } catch {
      dismissedUntil = 0;
    }
    if (Number.isFinite(dismissedUntil) && dismissedUntil > Date.now()) return;
    const timer = window.setTimeout(() => setOpen(true), 450);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [open]);

  function dismissToday() {
    try {
      localStorage.setItem(DISMISS_KEY, String(endOfToday()));
    } catch {
      /* 저장할 수 없으면 이번만 닫습니다. */
    }
    close();
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[55] flex items-center justify-center p-5" role="presentation">
      <button type="button" aria-label="안내 닫기" tabIndex={-1} onClick={close} className="absolute inset-0 cursor-default bg-ink-900/55" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="notice-title"
        data-testid="notice-popup"
        className="relative max-h-full w-full max-w-[380px] overflow-y-auto rounded-3xl bg-white px-6 pb-3 pt-6 shadow-2xl"
      >
        <button
          type="button"
          data-testid="notice-close"
          onClick={close}
          aria-label="닫기"
          className="absolute right-3 top-3 grid h-11 w-11 place-items-center rounded-full text-ink-600 transition hover:bg-ink-50"
        >
          <IconClose className="h-6 w-6" />
        </button>
        <img src={`${import.meta.env.BASE_URL}logo/copybox-app-icon.svg`} alt="" className="h-11 w-11" />
        <h2 id="notice-title" className="mt-5 whitespace-pre-line text-[25px] font-extrabold leading-[1.3] tracking-tight text-ink-900">
          {ANNOUNCEMENT.title}
        </h2>
        <p className="mt-2.5 whitespace-pre-line text-[14px] leading-relaxed text-ink-600">{ANNOUNCEMENT.body}</p>

        <ul className="mt-5 divide-y divide-ink-100 border-y border-ink-100">
          {ANNOUNCEMENT.points.map((point) => {
            const Icon = POINT_ICON[point.icon];
            return (
              <li key={point.text} className="flex items-center gap-2.5 py-3 text-[14px] text-ink-800">
                <Icon className="h-5 w-5 shrink-0 text-brand-600" />
                <span>{point.text}</span>
                <strong className="num ml-auto whitespace-nowrap font-bold text-ink-900">{point.price}</strong>
              </li>
            );
          })}
        </ul>

        <button
          type="button"
          data-testid="notice-order-cta"
          onClick={() => {
            close();
            onOrder();
          }}
          className="btn-primary mt-6 w-full !py-4 !text-[16px]"
        >
          {ANNOUNCEMENT.cta}
        </button>
        <button
          type="button"
          data-testid="notice-dismiss-today"
          onClick={dismissToday}
          className="mt-1 min-h-[44px] w-full text-[13px] text-ink-600"
        >
          {ANNOUNCEMENT.closeOnce}
        </button>
      </div>
    </div>
  );
}
