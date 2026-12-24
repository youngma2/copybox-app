import type { ReactNode } from 'react';
import { isProductView, type View } from '../lib/routing';
import { IconChat, IconFile, IconPrinter, IconStore, IconUser } from './Icons';

type Tab = 'order' | 'price' | 'history' | 'ask' | 'guide';

const TABS: { id: Tab; label: string; icon: ReactNode }[] = [
  { id: 'order', label: '주문', icon: <IconPrinter className="h-[22px] w-[22px]" /> },
  { id: 'price', label: '가격표', icon: <IconFile className="h-[22px] w-[22px]" /> },
  { id: 'history', label: '내 주문', icon: <IconUser className="h-[22px] w-[22px]" /> },
  { id: 'ask', label: '문의', icon: <IconChat className="h-[22px] w-[22px]" /> },
  { id: 'guide', label: '안내', icon: <IconStore className="h-[22px] w-[22px]" /> },
];

/** 폰·태블릿 아래 고정 메뉴 (PC는 위쪽 메뉴) */
export default function BottomNav({
  view,
  onOrder,
  onNavigate,
}: {
  view: View;
  /** 보던 상품·단계로 돌아갑니다. */
  onOrder: () => void;
  onNavigate: (view: View) => void;
}) {
  return (
    <nav
      aria-label="아래 메뉴"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-ink-100 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <div className="mx-auto grid h-14 max-w-lg grid-cols-5">
        {TABS.map((tab) => {
          const active = tab.id === 'order' ? isProductView(view) : tab.id === (view === 'order' ? 'history' : view);
          return (
            <button
              key={tab.id}
              type="button"
              data-testid={`mtab-${tab.id}`}
              aria-current={active ? 'page' : undefined}
              onClick={() => (tab.id === 'order' ? onOrder() : onNavigate(tab.id))}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] ${
                active ? 'font-extrabold text-brand-600' : 'font-medium text-ink-400'
              }`}
            >
              {tab.icon}
              {tab.label}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
