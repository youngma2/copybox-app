/**
 * 주문 견적 스냅샷 (저장소 계약)
 *
 * 화면 계산기는 상품별 모듈(`src/products/<상품>/quote.ts`)이 각자 가집니다.
 * 이 파일은 그 계산 결과를 주문(orders)에 그대로 박제할 때 쓰는 **기록 형식**만 정의합니다.
 * 손님 화면에서는 상품별 옵션 타입만 쓰고, 다른 상품의 입력 필드는 보이지 않습니다.
 */

import { BINDING_OPTIONS, type BindingId, type BindingOption, type ColorMode, type CoverColor, type CoverPaper, type PaperSize, type ProductKind, type Sides } from '../config/pricing';
import type { CardInfo, CardPaper, CardPrintMode, CardSize } from '../config/business-card';
import { EMPTY_CARD_INFO } from '../config/business-card';
import type { BodyPaper } from '../config/paper';
import type { GoodsSpec, GoodsText } from '../config/goods';
import type { DeliverySpeed, PickupMethod, PickupPackaging } from '../config/delivery';

export interface Quote {
  product: ProductKind;
  size: PaperSize;
  color: ColorMode;
  sides: Sides;
  pages: number;
  copies: number;
  /** 안료 잉크 혼합일 때 컬러 쪽수 (1부 기준) — 그 외에는 0 */
  colorPages: number;
  /** 안료 잉크 혼합일 때 흑백 쪽수 (1부 기준) — 그 외에는 0 */
  monoPages: number;
  /** 혼합 — 컬러로 뽑는 쪽 번호와, 색이 있지만 손님이 흑백으로 뽑기로 한 쪽 번호 (본문을 이어 붙인 순서). 직접 적은 쪽수면 null */
  colorPageList: number[] | null;
  grayPageList: number[] | null;
  binding: BindingOption;
  /** 본문 용지 — 명함은 null */
  bodyPaper: BodyPaper | null;
  /** 표지 따로 — none / 컬러 / 흑백 */
  coverColor: CoverColor;
  /** 표지 용지 — 표지 없으면 null */
  coverPaper: CoverPaper | null;
  /** 표지 단면·양면 — 표지 없으면 null */
  coverSides: Sides | null;
  /** 표지 쪽수 (1부 기준, 표지 없으면 0) */
  coverPages: number;
  /** 표지 금액 합계 (A4: 1권당 금액 × 부수 / 잉크: 단가 × 표지 쪽수 × 부수) */
  coverCost: number;
  cardPaper: CardPaper;
  cardPrint: CardPrintMode;
  /** 명함 재단 규격 — 90×50(표준) / 86×52(카드형) */
  cardSize: CardSize;
  cardInfo: CardInfo;
  cardUnits: number;
  cardQty: number;
  cardText: string;
  /** 봉투·전단지에서 고른 것과 넣을 내용 — 다른 상품은 null */
  goods: GoodsSpec | null;
  goodsText: GoodsText | null;
  /** 적용 단가 (원/페이지, 명함은 원/200매) */
  unitPrice: number;
  /** 인쇄비 합계 (할인 전) */
  printCost: number;
  /** 1부 제본비 (1권 제본비 × 권수) */
  bindingUnitPrice: number;
  /** 1부를 나눈 권수 (분권 — 제본 없으면 1) */
  bindingVolumes: number;
  /** 한 권 최대를 넘지만 손님이 원해서 한 권으로 만드는지 */
  singleVolume: boolean;
  /** 나눌 때 마지막 권을 뺀 권마다 끝쪽 (본문 기준, lib/volumes.ts) — 한 권이면 null */
  volumeEnds: number[] | null;
  /** 제본비 합계 (부수 × 1부 제본비) */
  bindingCost: number;
  /** 알뜰 출고 할인율 (A4만) */
  discountRate: number;
  /** 할인 금액 (알뜰 출고 또는 첫 주문 할인 — 둘은 함께 쓰지 않음) */
  discount: number;
  /** 할인 금액이 첫 주문 할인인지 */
  firstOrderDiscount: boolean;
  /** 택배비 (방문 수령 0원) */
  shippingFee: number;
  /** 포장비 (방문 수령은 고른 박스값 · 명함은 없음) */
  packagingFee: number;
  shippingCost: number;
  pickup: PickupMethod;
  /** 방문 수령 포장재 — box(박스 있음 +1,000원) / none(0원) */
  pickupPackaging: PickupPackaging;
  deliverySpeed: DeliverySpeed;
  /** 예상 총액 (할인·배송비 반영) */
  total: number;
  /** 실제 사용하는 종이 장수 (1부 기준) */
  sheetsPerCopy: number;
  /** 오늘 접수 기준 출고 마감일 (YYYY-MM-DD) */
  dueDate: string;
  /** 화면에 보여줄 출고 안내 한 줄 */
  leadLabel: string;
}

/** 상품 계산기가 공통 필드를 빠뜨리지 않도록 채워 주는 기본값 */
export const QUOTE_FALLBACK: Quote = {
  product: 'print',
  size: 'A4',
  color: 'mono',
  sides: 'single',
  pages: 1,
  copies: 1,
  colorPages: 0,
  monoPages: 0,
  colorPageList: null,
  grayPageList: null,
  binding: BINDING_OPTIONS[0],
  bodyPaper: null,
  coverColor: 'none',
  coverPaper: null,
  coverSides: null,
  coverPages: 0,
  coverCost: 0,
  cardPaper: 'snow250',
  cardPrint: 'single4',
  cardSize: 'standard',
  cardInfo: EMPTY_CARD_INFO,
  cardUnits: 1,
  cardQty: 0,
  cardText: '',
  goods: null,
  goodsText: null,
  unitPrice: 0,
  printCost: 0,
  bindingUnitPrice: 0,
  bindingVolumes: 1,
  singleVolume: false,
  volumeEnds: null,
  bindingCost: 0,
  discountRate: 0,
  discount: 0,
  firstOrderDiscount: false,
  shippingFee: 0,
  packagingFee: 0,
  shippingCost: 0,
  pickup: 'delivery',
  pickupPackaging: 'none',
  deliverySpeed: 'normal',
  total: 0,
  sheetsPerCopy: 1,
  dueDate: '',
  leadLabel: '',
};

export function makeQuote(patch: Partial<Quote> & { product: ProductKind }): Quote {
  return { ...QUOTE_FALLBACK, ...patch };
}

export type { BindingId, ColorMode, CoverColor, PaperSize, Sides };
