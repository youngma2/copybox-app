/**
 * 상품 등록부 — 메뉴 하나를 추가하려면 여기에 한 줄만 더합니다.
 *
 *   import { posterModule } from './poster';
 *   export const PRODUCT_MODULES = [printModule, cardModule, posterModule];
 *
 * 탭·해시 주소·헤더·푸터가 이 목록을 그대로 따라갑니다.
 */

import type { ProductKind } from '../config/pricing';
import type { ProductMeta, ProductModule } from './types';
import PrintProductPage from './print/Page';
import { PRINT_META } from './print/config';
import CardProductPage from './card/Page';
import { CARD_META } from './card/config';

export const printModule: ProductModule = { meta: PRINT_META, Page: PrintProductPage };
export const cardModule: ProductModule = { meta: CARD_META, Page: CardProductPage };

/** 탭 노출 순서 = 이 배열 순서 */
export const PRODUCT_MODULES: ProductModule[] = [printModule, cardModule];

export const PRODUCT_ORDER: ProductKind[] = PRODUCT_MODULES.map((module) => module.meta.id);

export function productModule(id: ProductKind): ProductModule {
  return PRODUCT_MODULES.find((module) => module.meta.id === id) ?? PRODUCT_MODULES[0];
}

export function productMeta(id: ProductKind): ProductMeta {
  return productModule(id).meta;
}

export function isProductId(value: unknown): value is ProductKind {
  return PRODUCT_MODULES.some((module) => module.meta.id === value);
}
