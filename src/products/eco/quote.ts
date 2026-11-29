/**
 * 여유 제작 특가 자동 견적 계산기 (이 메뉴 전용)
 *
 * 인쇄비 = A4 흑백 페이지 단가 × 페이지 수 × 부수
 * 할인 = 인쇄비의 10% (제본비·택배비는 그대로)
 * 출고 = 영업일 4일 이내 (택배 접수 완료 · 방문 수령 준비 완료 기준)
 * 수령 = 방문 수령(배송비 0원 + 고른 박스값) / 택배(4,000원 + 포장 1,000원)
 */

import {
  A4_MONO_PRICE,
  BINDING_OPTIONS,
  MAX_COPIES,
  MAX_PAGES,
  MIN_COPIES,
  MIN_PAGES,
  SIDES_LABEL,
  a4MonoUnitPrice,
  bindingById,
  clamp,
  type BindingId,
  type PaperSize,
  type Sides,
} from '../../config/pricing';
import {
  ECO_DISCOUNT_RATE,
  PACKAGING_FEE,
  SHIPPING_FEE,
  SHIPPING_TOTAL,
  deliverySpeedOption,
  dueShipDate,
  pickupPackagingOption,
  shippingFeesFor,
  type PickupMethod,
  type PickupPackaging,
} from '../../config/delivery';
import { makeQuote, type Quote } from '../../lib/quote';
import { formatDateLabel } from '../../lib/describe';
import type { QuoteView } from '../types';
import { ECO_NAME, ECO_ORDER_TITLE } from './config';

/** 여유 제작 특가 화면에서 고르는 값 */
export interface EcoOptions {
  size: PaperSize;
  sides: Sides;
  pages: number;
  copies: number;
  binding: BindingId;
  pickup: PickupMethod;
  packaging: PickupPackaging;
}

export const DEFAULT_ECO_OPTIONS: EcoOptions = {
  size: 'A4',
  sides: 'single',
  pages: 1,
  copies: 1,
  binding: 'none',
  pickup: 'store',
  packaging: 'box',
};

export interface EcoQuote {
  record: Quote;
  view: QuoteView;
}

function isoDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function calculateEcoQuote(options: EcoOptions, now: Date = new Date()): EcoQuote {
  const pages = clamp(options.pages, MIN_PAGES, MAX_PAGES);
  const copies = clamp(options.copies, MIN_COPIES, MAX_COPIES);
  const binding = bindingById(options.binding);
  const unitPrice = a4MonoUnitPrice(options.sides);
  const printCost = unitPrice * pages * copies;
  const bindingCost = binding.price * copies;
  const discount = Math.round(printCost * ECO_DISCOUNT_RATE);
  const fees = shippingFeesFor('eco', options.pickup, options.packaging);
  const due = dueShipDate(now, 'eco');
  const total = printCost - discount + bindingCost + fees.total;
  const speed = deliverySpeedOption('eco');
  const packaging = pickupPackagingOption(options.packaging);
  const isStore = options.pickup === 'store';

  const record = makeQuote({
    product: 'eco',
    size: options.size,
    color: 'mono',
    sides: options.sides,
    pages,
    copies,
    binding,
    unitPrice,
    printCost,
    bindingCost,
    discountRate: ECO_DISCOUNT_RATE,
    discount,
    shippingFee: fees.shippingFee,
    packagingFee: fees.packagingFee,
    shippingCost: fees.total,
    pickup: options.pickup,
    pickupPackaging: options.packaging,
    deliverySpeed: 'eco',
    total,
    sheetsPerCopy: options.sides === 'double' ? Math.ceil(pages / 2) : pages,
    dueDate: isoDate(due),
    leadLabel: '영업일 4일 이내 출고',
  });

  const bindingLine =
    binding.id === 'none' ? '제본 없음' : `${binding.label}${binding.startingAt ? ' (1,500원~)' : ''}`;

  const view: QuoteView = {
    product: 'eco',
    productName: ECO_NAME,
    orderTitle: ECO_ORDER_TITLE,
    lines: [
      {
        label: '인쇄비 · A4 흑백',
        detail: `A4 흑백 ${SIDES_LABEL[options.sides]} · ${unitPrice.toLocaleString('ko-KR')}원/페이지 × ${pages}페이지 × ${copies}부`,
        amount: printCost,
        testId: 'print-cost',
      },
      {
        label: '🌿 여유 제작 특가',
        detail: `인쇄비 ${ECO_DISCOUNT_RATE * 100}% 할인 (제본비·택배비는 그대로)`,
        amount: discount,
        tone: 'discount',
        testId: 'discount-row',
      },
      {
        label: binding.id === 'none' ? '제본' : `${binding.label} 제본`,
        detail:
          binding.price === 0
            ? '낱장 출력 · 추가 비용 없음'
            : `${binding.price.toLocaleString('ko-KR')}원~ × ${copies}부 · 사이즈별 금액 추후 확정`,
        amount: bindingCost,
        testId: 'binding-cost',
      },
    ],
    total,
    optionRows: [
      { label: '규격 · 색상', value: `${options.size} · 흑백` },
      { label: '인쇄', value: `${SIDES_LABEL[options.sides]} · ${pages}페이지 × ${copies}부` },
      { label: '제본', value: bindingLine },
      ...(isStore ? [{ label: '포장재', value: packaging.label }] : []),
      { label: '출고', value: `${speed.emoji} ${speed.short} · 마감 ${formatDateLabel(isoDate(due))}` },
    ],
    extras: [],
    shipping: {
      deliveryLabel: '택배비',
      deliveryFee: fees.shippingFee,
      packagingLabel: isStore ? '포장재비 (박스)' : '박스 · 포장재비',
      packagingFee: fees.packagingFee,
      total: fees.total,
      chip: `택배+포장 ${SHIPPING_TOTAL.toLocaleString('ko-KR')}원`,
      deliveryNote: `기본 택배비 ${SHIPPING_FEE.toLocaleString('ko-KR')}원 + 박스·포장재비 ${PACKAGING_FEE.toLocaleString('ko-KR')}원 = ${SHIPPING_TOTAL.toLocaleString('ko-KR')}원 · 제주·도서산간은 별도 · 퀵은 착불`,
      summaryNote: '제주·도서산간·추가 박스는 별도 안내 · 퀵은 착불',
      storeNote: `방문 수령은 배송비 0원 · 박스를 고르면 포장재비 ${PACKAGING_FEE.toLocaleString('ko-KR')}원이 더해집니다`,
    },
    pickupOptions: ['store', 'delivery'],
    lead: {
      headline: `${speed.emoji} ${speed.short}`,
      body: `출고 마감 ${formatDateLabel(isoDate(due))} · 배송 도착일이 아닌 영업일 4일 이내 출고 기준입니다. 일정이 여유로우면 조기 출고됩니다.`,
    },
    fileHint: `파일을 올리면 페이지 수가 자동으로 채워져요. 지금은 ${pages}페이지 기준입니다.`,
    notesPlaceholder: '예: 급하지 않으니 천천히 해 주세요 / 다음 주 수요일에 찾으러 갈게요',
    emailHint: '접수·출고 안내를 메일로도 보내 드립니다. 비워 두시면 주문 이력·연락처로 안내합니다.',
    steps: ['결제 완료 → 사장님 주문 목록에 표시', '입금 확인 후 여유 일정에 맞춰 출력·제본', '영업일 4일 이내 출고 → 보관 사진 확인'],
    mobileBarTitle: `여유특가 견적 · A4 흑백 ${pages}페이지 × ${copies}부`,
  };

  return { record, view };
}

/** 접수증·이력 한 줄 요약 */
export function summarizeEcoQuote(record: Quote): string {
  return [
    '여유 제작 특가',
    `A4 흑백 ${SIDES_LABEL[record.sides]}`,
    `${record.pages}페이지 × ${record.copies}부`,
    record.binding.label,
  ].join(' · ');
}

/** 할인 후 페이지 단가 (단가표 표시용) */
export const ECO_UNIT_PRICE = {
  single: Math.round(A4_MONO_PRICE.single * (1 - ECO_DISCOUNT_RATE)),
  double: Math.round(A4_MONO_PRICE.double * (1 - ECO_DISCOUNT_RATE)),
};

export { BINDING_OPTIONS };
