/**
 * 상품 등록부 — 메뉴 하나를 추가하려면 여기에 한 줄만 더합니다.
 *
 *   import { posterModule } from './poster';
 *   export const PRODUCT_MODULES = [printModule, cardModule, inkModule, posterModule];
 *
 * 알뜰 출고는 독립 탭이 아니라 A4 흑백 화면 안의 출고 옵션입니다(4차 통합).
 *
 * 탭·해시 주소·헤더·푸터·견적이 이 목록을 그대로 따라갑니다.
 * 각 상품 폴더는 자기 계산기·옵션·단가표·설명만 가지며, 계산기 안에 다른 상품으로 넘어가는
 * 전환 탭/버튼은 두지 않습니다.
 */

import type { ProductKind } from '../config/pricing';
import type { ProductMeta, ProductModule } from './types';
import PrintProductPage from './print/Page';
import { PRINT_META } from './print/config';
import PrintPriceSection from './print/PriceSection';
import CardProductPage from './card/Page';
import { CARD_META } from './card/config';
import CardPriceSection from './card/PriceSection';
import InkProductPage from './ink/Page';
import { INK_META } from './ink/config';
import InkPriceSection from './ink/PriceSection';
import EnvelopeProductPage from './envelope/Page';
import { ENVELOPE_META } from './envelope/config';
import EnvelopePriceSection from './envelope/PriceSection';
import FlyerProductPage from './flyer/Page';
import { FLYER_META } from './flyer/config';
import FlyerPriceSection from './flyer/PriceSection';

export const printModule: ProductModule = { meta: PRINT_META, Page: PrintProductPage, PriceSection: PrintPriceSection };
export const cardModule: ProductModule = { meta: CARD_META, Page: CardProductPage, PriceSection: CardPriceSection };
export const inkModule: ProductModule = { meta: INK_META, Page: InkProductPage, PriceSection: InkPriceSection };
export const envelopeModule: ProductModule = { meta: ENVELOPE_META, Page: EnvelopeProductPage, PriceSection: EnvelopePriceSection };
export const flyerModule: ProductModule = { meta: FLYER_META, Page: FlyerProductPage, PriceSection: FlyerPriceSection };

/** 탭 노출 순서 = 이 배열 순서 */
export const PRODUCT_MODULES: ProductModule[] = [printModule, cardModule, envelopeModule, flyerModule, inkModule];

export function productModule(id: ProductKind): ProductModule {
  return PRODUCT_MODULES.find((module) => module.meta.id === id) ?? PRODUCT_MODULES[0];
}

export function productMeta(id: ProductKind): ProductMeta {
  return productModule(id).meta;
}

