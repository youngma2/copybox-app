/**
 * 화면(탭) 라우팅 — 상품 페이지는 각자 해시 주소를 가집니다.
 *
 * 상품 주소는 `src/products/registry.ts` 의 각 상품 meta.route 를 그대로 씁니다.
 * (#/a4 · #/card · #/price · #/guide · #/history · #/order(비회원 조회) · #/ask · #/admin · #/privacy · #/terms)
 * GitHub Pages(정적 호스팅)에서 새로고침해도 그대로 열리도록 해시 라우팅을 씁니다.
 */

import type { ProductKind } from '../config/pricing';
import { PRODUCT_MODULES } from '../products/registry';
import { hashParam, hashPath } from './hash';

export type ProductView = ProductKind;
export type View = ProductView | 'price' | 'guide' | 'history' | 'order' | 'ask' | 'admin' | 'privacy' | 'terms';
/** 안내 화면 안의 탭 (#/guide?tab=faq) */
export type GuideTab = 'store' | 'faq' | 'reviews';
/** 약관 화면 안의 탭 (#/terms?tab=refund) */
export type TermsTab = 'terms' | 'refund';
/** 약관과 방침 화면이 함께 쓰는 탭 */
export type LegalTab = TermsTab | 'privacy';

export function hashForLegalTab(tab: LegalTab): string {
  if (tab === 'privacy') return '#/privacy';
  return tab === 'refund' ? '#/terms?tab=refund' : '#/terms';
}

export const PRODUCT_VIEWS: ProductView[] = PRODUCT_MODULES.map((module) => module.meta.id);
/** 예전에 공유된 주소도 같은 페이지로 열리게 하는 별칭 */
const ALIASES: Record<string, ProductKind> = {
  card: 'card',
  'business-card': 'card',
  myeongham: 'card',
  bongtu: 'envelope',
  leaflet: 'flyer',
  // 알뜰 출고는 이제 A4 흑백 안의 출고 옵션입니다 — 예전 링크는 A4로 보냅니다.
  eco: 'print',
  'eco-special': 'print',
};

export function hashForView(view: View): string {
  if (view === 'history') return '#/history';
  if (view === 'order') return '#/order';
  if (view === 'ask') return '#/ask';
  if (view === 'admin') return '#/admin';
  if (view === 'price') return '#/price';
  if (view === 'guide') return '#/guide';
  if (view === 'privacy') return '#/privacy';
  if (view === 'terms') return '#/terms';
  const module = PRODUCT_MODULES.find((row) => row.meta.id === view);
  return module?.meta.route ?? PRODUCT_MODULES[0].meta.route;
}

export function isProductView(view: View): view is ProductView {
  return PRODUCT_VIEWS.includes(view as ProductView);
}

export function viewFromHash(hash: string): View {
  const clean = hashPath(hash);
  if (clean === 'history' || clean === 'orders') return 'history';
  // #/o?k=열쇠 는 메일·문자로 보낸 주문 링크입니다.
  if (clean === 'order' || clean === 'o') return 'order';
  if (clean === 'ask') return 'ask';
  if (clean === 'admin') return 'admin';
  if (clean === 'price') return 'price';
  if (clean === 'guide') return 'guide';
  if (clean === 'privacy') return 'privacy';
  if (clean === 'terms') return 'terms';
  if (ALIASES[clean]) return ALIASES[clean];

  const matched = PRODUCT_MODULES.find((module) => hashPath(module.meta.route) === clean);
  return matched?.meta.id ?? PRODUCT_MODULES[0].meta.id;
}

export function guideTabFromHash(hash: string): GuideTab {
  const tab = hashParam('tab', hash);
  return tab === 'faq' || tab === 'reviews' ? tab : 'store';
}

export function termsTabFromHash(hash: string): TermsTab {
  return hashParam('tab', hash) === 'refund' ? 'refund' : 'terms';
}

/** 가격표 화면에서 고른 상품 (#/price?item=card). 없으면 null */
export function priceItemFromHash(hash: string): ProductKind | null {
  const item = hashParam('item', hash);
  return PRODUCT_VIEWS.find((id) => id === item) ?? null;
}
