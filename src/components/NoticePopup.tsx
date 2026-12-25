import { useEffect, useState } from 'react';
import { ANNOUNCEMENT } from '../config/store';
import { IconArrowRight, IconClose } from './Icons';

const DISMISS_KEY = 'copybox.notice.dismissUntil';

function endOfToday(): number {
  const date = new Date();
  date.setHours(23, 59, 59, 999);
  return date.getTime();
}

/** 노란 바탕의 종이 두 장 — 인쇄한 글과 카피박스 로고 */
function PaperPicture() {
  return (
    <svg viewBox="0 0 350 160" className="block w-full bg-sun" aria-hidden="true">
      <g transform="rotate(-7 95 110)">
        <rect x="34" y="28" width="122" height="172" rx="3" fill="#fff" />
        <rect x="50" y="48" width="50" height="5" rx="2.5" fill="#1E4FD8" />
        {[90, 90, 78, 90, 90, 56].map((width, index) => (
          <rect key={index} x="50" y={62 + index * 14} width={width} height="5" rx="2.5" fill="#CBD6EE" />
        ))}
      </g>
      <g transform="rotate(6 203 128)">
        <rect x="143" y="43" width="120" height="170" rx="3" fill="#fff" stroke="#1E4FD8" strokeWidth="2" />
        <g transform="translate(174 82) scale(0.9)">
          <path d="M50 12H22a10 10 0 0 0-10 10v20a10 10 0 0 0 10 10h28" fill="none" stroke="#1E4FD8" strokeWidth="11" strokeLinecap="round" />
          <path d="M36 25h14l6 6v10H36z" fill="#FFD84D" />
          <path d="M50 25v6h6z" fill="#E8B800" />
        </g>
      </g>
    </svg>
  );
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
      <button type="button" aria-label="안내 닫기" tabIndex={-1} onClick={close} className="absolute inset-0 cursor-default bg-ink-900/70" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="notice-title"
        data-testid="notice-popup"
        className="relative max-h-full w-full max-w-[380px] overflow-y-auto rounded-[30px] bg-brand-600 text-white shadow-2xl"
      >
        <button
          type="button"
          data-testid="notice-close"
          onClick={close}
          aria-label="닫기"
          className="absolute right-3 top-3 z-10 grid h-11 w-11 place-items-center rounded-full bg-ink-900 text-white transition hover:bg-ink-800"
        >
          <IconClose className="h-6 w-6" />
        </button>
        <PaperPicture />
        <div className="px-6 pb-2 pt-6">
        <h2 id="notice-title" className="whitespace-pre-line text-[28px] font-extrabold leading-[1.22] tracking-[-0.04em]">
          {ANNOUNCEMENT.title}
        </h2>
        <p className="mt-2.5 whitespace-pre-line text-[15px] leading-relaxed">{ANNOUNCEMENT.body}</p>

        <ul className="mt-4 divide-y divide-brand-500 border-t border-brand-500">
          {ANNOUNCEMENT.points.map((point) => (
              <li key={point.text} className="flex items-center justify-between gap-2.5 py-3 text-[15px]">
                <span>{point.text}</span>
                <strong className="num whitespace-nowrap text-[17px] font-extrabold">{point.price}</strong>
              </li>
          ))}
        </ul>

        <button
          type="button"
          data-testid="notice-order-cta"
          onClick={() => {
            close();
            onOrder();
          }}
          className="btn-sun mt-3 w-full !py-4 !text-[17px]"
        >
          {ANNOUNCEMENT.cta}
          <IconArrowRight className="h-5 w-5" />
        </button>
        <button
          type="button"
          data-testid="notice-dismiss-today"
          onClick={dismissToday}
          className="mt-1 min-h-[44px] w-full text-[14px]"
        >
          {ANNOUNCEMENT.closeOnce}
        </button>
        </div>
      </div>
    </div>
  );
}
