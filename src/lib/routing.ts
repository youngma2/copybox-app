/**
 * 화면(탭) 라우팅 — 상품 페이지는 각자 해시 주소를 가집니다.
 *
 * 상품 주소는 `src/products/registry.ts` 의 각 상품 meta.route 를 그대로 씁니다.
 * (#/a4 · #/card · #/history · #/admin)
 * GitHub Pages(정적 호스팅)에서 새로고침해도 그대로 열리도록 해시 라우팅을 씁니다.
 */

import type { ProductKind } from '../config/pricing';
import { PRODUCT_MODULES } from '../products/registry';

export type ProductView = ProductKind;
export type View = ProductView | 'history' | 'admin';

export const PRODUCT_VIEWS: ProductView[] = PRODUCT_MODULES.map((module) => module.meta.id);
export const VIEWS: View[] = [...PRODUCT_VIEWS, 'history', 'admin'];

/** 예전에 공유된 주소도 같은 페이지로 열리게 하는 별칭 */
const ALIASES: Record<string, ProductKind> = {
  card: 'card',
  'business-card': 'card',
  myeongham: 'card',
  // 여유 제작 특가는 이제 A4 흑백 안의 출고 옵션입니다 — 예전 링크는 A4로 보냅니다.
  eco: 'print',
  'eco-special': 'print',
};

export function hashForView(view: View): string {
  if (view === 'history') return '#/history';
  if (view === 'admin') return '#/admin';
  const module = PRODUCT_MODULES.find((row) => row.meta.id === view);
  return module?.meta.route ?? PRODUCT_MODULES[0].meta.route;
}

export function isProductView(view: View): view is ProductView {
  return PRODUCT_VIEWS.includes(view as ProductView);
}

export function viewFromHash(hash: string): View {
  const clean = hash.replace(/^#\/?/, '').split(/[?&]/)[0].trim().toLowerCase();
  if (clean === 'history' || clean === 'orders') return 'history';
  if (clean === 'admin') return 'admin';
  if (ALIASES[clean]) return ALIASES[clean];

  const matched = PRODUCT_MODULES.find((module) => module.meta.route.replace(/^#\/?/, '').toLowerCase() === clean);
  return matched?.meta.id ?? PRODUCT_MODULES[0].meta.id;
}

/** 상품 페이지의 canonical-ish 주소 (문서 링크·공유용) */
export function productHash(product: ProductKind): string {
  return hashForView(product);
}
