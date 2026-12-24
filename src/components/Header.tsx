import { PROVIDER_LABEL } from '../lib/auth';
import type { Customer } from '../lib/storage';
import { PRODUCT_MODULES, productMeta } from '../products/registry';
import { isProductView, type View } from '../lib/routing';
import { IconUser } from './Icons';

export type { View } from '../lib/routing';

interface HeaderProps {
  view: View;
  onNavigate: (view: View) => void;
  user: Customer | null;
  onLoginClick: () => void;
  onLogout: () => void;
}

/** 상품 탭은 등록부(PRODUCT_MODULES) 순서를 그대로 따르고, 뒤에 가격표·안내·이력·문의·관리자가 붙습니다. */
const TABS: { id: View; label: string; sub?: string; testId: string }[] = [
  ...PRODUCT_MODULES.map((module) => ({
    id: module.meta.id as View,
    label: module.meta.navLabel,
    sub: module.meta.navSub,
    testId: module.meta.id,
  })),
  { id: 'price', label: '가격표', testId: 'price' },
  { id: 'guide', label: '안내', testId: 'guide' },
  { id: 'history', label: '내 주문 이력', testId: 'history' },
  { id: 'ask', label: '문의 게시판', testId: 'ask' },
  { id: 'admin', label: '관리자', testId: 'admin' },
];

export default function Header({ view, onNavigate, user, onLoginClick, onLogout }: HeaderProps) {
  const productTab: View = isProductView(view) ? view : PRODUCT_MODULES[0].meta.id;
  const ticker = isProductView(view) ? productMeta(view).ticker : PRODUCT_MODULES[0].meta.ticker;

  return (
    <>
      <div className="bg-ink-900 text-white max-lg:hidden">
        <div className="container-page flex h-9 items-center justify-between gap-3 overflow-hidden text-[11px] sm:text-xs">
          <p className="min-w-0 truncate text-white/75">
            <span className="mr-1.5 rounded-full bg-sun px-1.5 py-0.5 font-bold text-ink-900">시안</span>
            {ticker}
          </p>
          <p className="hidden shrink-0 text-white/50 sm:block">비회원도 주문 가능</p>
        </div>
      </div>

      <header className="sticky top-0 z-40 border-b border-ink-100 bg-white/95 backdrop-blur-md">
        <div className="container-page">
          <div className="flex h-14 items-center justify-between gap-2 lg:h-16">
            <button
              type="button"
              onClick={() => onNavigate(productTab)}
              className="flex shrink-0 items-center gap-2.5 text-left"
              aria-label="카피박스 홈"
            >
              <svg viewBox="0 0 64 64" className="h-9 w-9" aria-hidden="true">
                <path d="M50 12H22a10 10 0 0 0-10 10v20a10 10 0 0 0 10 10h28" fill="none" stroke="#1E4FD8" strokeWidth="11" strokeLinecap="round" />
                <path d="M36 25h14l6 6v10H36z" fill="#FFD84D" />
                <path d="M50 25v6h6z" fill="#E8B800" />
              </svg>
              <span className="leading-none">
                <span className="flex items-center gap-1.5 text-[18px] font-black tracking-tight text-ink-900">
                  카피박스
                  <span className="rounded-full bg-sun px-1.5 py-0.5 text-[10px] font-bold tracking-normal lg:hidden">시안</span>
                </span>
                <span className="mt-1 block text-[10px] font-semibold tracking-[0.22em] text-ink-400">COPYBOX</span>
              </span>
            </button>

            <nav className="hidden items-center gap-1 rounded-2xl bg-paper p-1 lg:flex" aria-label="주요 메뉴">
              {TABS.map((tab) => {
                const active = tab.id === (view === 'order' ? 'history' : view);
                return (
                  <button
                    key={tab.id}
                    type="button"
                    data-testid={`tab-${tab.testId}`}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => onNavigate(tab.id)}
                    className={`whitespace-nowrap rounded-xl px-2.5 py-2 text-[13px] font-semibold transition xl:px-3.5 xl:text-sm ${
                      active ? 'bg-brand-600 font-bold text-white' : 'text-ink-600 hover:bg-white hover:text-ink-900'
                    }`}
                  >
                    {tab.label}
                    {tab.sub && <span className="block text-[11px] font-medium leading-tight">{tab.sub}</span>}
                  </button>
                );
              })}
            </nav>

            <div className="flex min-w-0 items-center gap-1.5">

              {user ? (
                <div className="flex min-w-0 items-center gap-1">
                  <span
                    data-testid="user-chip"
                    className="flex min-w-0 items-center gap-1.5 rounded-full border border-ink-200 bg-white py-1 pl-1 pr-2"
                  >
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-50 text-xs font-bold text-brand-700">
                      {user.name.slice(0, 1)}
                    </span>
                    <span className="min-w-0 max-w-[76px] truncate text-xs font-semibold text-ink-800">
                      {user.name}님
                    </span>
                    <span className="hidden shrink-0 text-[10px] font-medium text-ink-400 sm:block">
                      {PROVIDER_LABEL[user.provider]}
                    </span>
                  </span>
                  <button
                    type="button"
                    data-testid="header-logout"
                    onClick={onLogout}
                    className="shrink-0 rounded-lg px-1.5 py-1.5 text-[11px] font-medium text-ink-400 transition hover:bg-ink-50 hover:text-ink-800"
                  >
                    로그아웃
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  data-testid="login-open"
                  onClick={onLoginClick}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-brand-50 px-2.5 py-2 text-[12px] font-bold text-brand-700 transition hover:bg-brand-100 sm:px-3 sm:text-[13px]"
                >
                  <IconUser className="h-4 w-4 shrink-0 text-brand-600" />
                  간편 로그인
                </button>
              )}

              <button
                type="button"
                onClick={() => onNavigate(productTab)}
                className="btn-sun hidden !rounded-xl !px-4 !py-2 !text-[13px] xl:inline-flex"
              >
                견적 내기
              </button>
            </div>
          </div>

          {/* 폰·태블릿 — 주문 화면에서만 상품을 고릅니다. 다른 화면은 아래 메뉴(BottomNav)로 갑니다. */}
          {isProductView(view) && (
            <nav className="flex items-center gap-1.5 pb-2.5 lg:hidden" aria-label="상품">
              {PRODUCT_MODULES.map(({ meta }) => (
                <button
                  key={meta.id}
                  type="button"
                  data-testid={`mtab-${meta.id}`}
                  aria-current={meta.id === view ? 'page' : undefined}
                  onClick={() => onNavigate(meta.id)}
                  className={`min-w-0 flex-1 whitespace-nowrap rounded-2xl px-1 py-2 text-center leading-tight text-[13px] font-semibold transition ${
                    meta.id === view ? 'bg-brand-600 font-bold text-white' : 'bg-paper text-ink-600 hover:bg-brand-50'
                  }`}
                >
                  {meta.navShort}
                  {meta.navSub && <span className="block text-[11px] font-medium leading-tight">{meta.navSub}</span>}
                </button>
              ))}
            </nav>
          )}
        </div>
      </header>
    </>
  );
}
