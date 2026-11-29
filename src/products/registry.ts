/**
 * 상품 등록부 — 메뉴 하나를 추가하려면 여기에 한 줄만 더합니다.
 *
 *   import { posterModule } from './poster';
 *   export const PRODUCT_MODULES = [printModule, cardModule, inkModule, ecoModule, posterModule];
 *
 * 탭·해시 주소·헤더·푸터·견적이 이 목록을 그대로 따라갑니다.
 * 각 상품 폴더는 자기 계산기·옵션·단가표·설명만 가지며, 계산기 안에 다른 상품으로 넘어가는
 * 전환 탭/버튼은 두지 않습니다.
 */

import type { ProductKind } from '../config/pricing';
import type { ProductMeta, ProductModule } from './types';
import PrintProductPage from './print/Page';
import { PRINT_META } from './print/config';
import CardProductPage from './card/Page';
import { CARD_META } from './card/config';
import InkProductPage from './ink/Page';
import { INK_META } from './ink/config';
import EcoProductPage from './eco/Page';
import { ECO_META } from './eco/config';

export const printModule: ProductModule = { meta: PRINT_META, Page: PrintProductPage };
export const cardModule: ProductModule = { meta: CARD_META, Page: CardProductPage };
export const inkModule: ProductModule = { meta: INK_META, Page: InkProductPage };
export const ecoModule: ProductModule = { meta: ECO_META, Page: EcoProductPage };

/** 탭 노출 순서 = 이 배열 순서 */
export const PRODUCT_MODULES: ProductModule[] = [printModule, cardModule, inkModule, ecoModule];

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
