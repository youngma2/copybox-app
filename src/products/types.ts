/**
 * 상품 모듈 계약 — 메뉴 하나 = 폴더 하나
 *
 * 새 메뉴(예: 포스터·배너)를 추가할 때는
 *   1) `src/products/<새 메뉴>/` 폴더에 meta · 설명 · 자동 견적 계산기 · 옵션 · 단가표 · 페이지를 만든다
 *   2) `src/products/registry.ts` 의 PRODUCT_MODULES 에 한 줄 등록한다
 * 이 두 단계만 하면 상단 탭 · 해시 주소 · 자동 견적 · 상품 설명이 함께 붙습니다.
 * 다른 상품의 옵션·문구는 이 폴더 안으로 들어오지 않습니다(완전 독립).
 */

import type { ComponentType } from 'react';
import type { ProductKind } from '../config/pricing';
import type { PickupMethod } from '../config/delivery';
import type { OrderFormValues } from '../lib/order';
import type { Quote } from '../lib/quote';
import type { CardProofLog, Customer, Order, OrderFileInput, StoreMode } from '../lib/storage/types';

/** 상단 탭·해시 주소·안내 띠 */
export interface ProductMeta {
  id: ProductKind;
  /** 해시 라우트 — 새로고침·링크 공유해도 그 상품 페이지가 열립니다. */
  route: string;
  /** 데스크톱 탭 이름 */
  navLabel: string;
  /** 모바일 탭 이름 */
  navShort: string;
  /** 상단 안내 띠 문구 */
  ticker: string;
}

/** 견적 요약·주문서에 그대로 찍히는 한 줄 */
export interface QuoteLine {
  label: string;
  detail: string;
  amount: number;
  /** 할인 줄이면 민트색으로 보여 줍니다. */
  tone?: 'discount';
  testId?: string;
}

/** 수령 방법·배송비 표시 묶음 */
export interface ShippingView {
  /** '택배비 · 포장재비' / '배송비 (인쇄소 직배송)' */
  deliveryLabel: string;
  deliveryFee: number;
  packagingLabel: string;
  packagingFee: number;
  total: number;
  /** 수령 방법 버튼 아래 작은 글씨 */
  chip: string;
  /** 주소 입력 아래 안내 */
  deliveryNote: string;
  /** 요약 카드 택배 안내 */
  summaryNote: string;
  /** 방문 수령 안내 */
  storeNote: string;
  /** 이 주문을 포장할 때 금액 (방문 수령에서 고르기) */
  wrapFee?: number;
  /** 어림 무게 (g, 포장 포함) — 무게별 택배비 기준 */
  weightGrams?: number;
  /** 상자 수 (택배) */
  boxes?: number;
  /** 수령 방법별 택배비 (고를 수 없으면 null) — 버튼에 금액 표시 */
  methodFees?: Partial<Record<PickupMethod, number | null>>;
  /** 수령 방법별 안내 (예: 반값택배 약 4일) */
  methodNotes?: Partial<Record<PickupMethod, string>>;
}

/** 주문 전 반드시 체크해야 하는 동의 (상품이 다르면 다른 동의를 붙입니다) */
export interface QuoteAgreement {
  id: string;
  label: string;
  testId: string;
}

/**
 * 화면이 그리는 견적 (상품과 무관한 공통 모양)
 * — 각 상품 계산기가 자기 숫자로 이 모양을 만들어 냅니다.
 */
export interface QuoteView {
  product: ProductKind;
  /** 'A4 출력 · 제본' / '명함' */
  productName: string;
  orderTitle: string;
  /** 금액 줄 — perCopy 가 있으면 1부 기준, 없으면(명함) 주문 전체 */
  lines: QuoteLine[];
  /** 한 권(한 부) 금액 × 부수 */
  perCopy?: { label: string; amount: number; copies: number };
  /** 부수를 곱한 뒤 빼는 할인 (첫 주문 할인) */
  orderDiscounts?: QuoteLine[];
  total: number;
  /** 접수 내용 요약 — 고른 옵션 그대로 */
  optionRows: { label: string; value: string }[];
  /** 명함 문구·정보처럼 상품에만 있는 추가 내용 */
  extras: { label: string; value: string }[];
  /** 첫 주문 할인이 열려 있지만 아직 조건이 안 맞을 때의 안내 */
  firstOrderHint?: string;
  shipping: ShippingView;
  /** 이 상품에서 고를 수 있는 수령 방법 — 명함은 ['delivery'] 하나뿐입니다. */
  pickupOptions: PickupMethod[];
  /** 출고 안내 */
  lead: { headline: string; body: string };
  /** 파일이 없을 때 요약 카드 문구 */
  fileHint: string;
  notesPlaceholder: string;
  emailHint: string;
  /** '이렇게 진행돼요' 3단계 */
  steps: string[];
  /** 폰·태블릿 아래 금액 바 제목 */
  mobileBarTitle: string;
  /** 주문 접수 전 필수 동의 (예: 혼합 자동 판별 기준 인쇄·정산 동의) */
  agreements?: QuoteAgreement[];
}

/** 다시 주문 — 이력에서 옵션을 불러올 때 */
export interface ReorderSignal {
  order: Order;
  /** 같은 주문을 다시 눌러도 반영되도록 증가하는 값 */
  token: number;
  /** 명함 — 매장이 보관 중인 지난 시안 (있으면 '지난번 확정 시안과 같게'를 고를 수 있음) */
  proof?: CardProofLog | null;
}

export interface ProductOrderDraft {
  quote: Quote;
  /** 저장소에 넘기는 파일 — 본문(순서대로) + 표지 */
  files: OrderFileInput[];
  /** 파일 저작권 확인에 체크했는지 — 파일이 있으면 꼭 필요합니다. */
  copyrightConfirmed: boolean;
  /** 명함 재주문 — 지난 확정 시안을 다시 쓸 원래 주문 id */
  reorderOf?: string | null;
}

export interface ProductPageProps {
  customer: Customer | null;
  receipt: Order | null;
  storeMode: StoreMode;
  reorder: ReorderSignal | null;
  onLoginClick: () => void;
  /** 가격표 화면에서 이 상품 단가표 열기 */
  onViewPrice: () => void;
  onNotice: (message: string) => void;
  onClearReceipt: () => void;
  onViewHistory: () => void;
  /** 토스 결제창 열기 (접수증의 [결제하기]) */
  onPay: (order: Order) => void;
  payingOrderId: string | null;
  /** '다시 주문' 옵션을 화면에 반영했을 때 호출 — 같은 신호가 다시 적용되지 않게 합니다. */
  onReorderConsumed: () => void;
  onSubmit: (values: OrderFormValues, draft: ProductOrderDraft) => Promise<void>;
}

export interface ProductModule {
  meta: ProductMeta;
  Page: ComponentType<ProductPageProps>;
  /** 가격표 화면에 그리는 단가표 */
  PriceSection: ComponentType;
}
