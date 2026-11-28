/**
 * A4 출력 · 제본 자동 견적 계산기 (이 메뉴 전용)
 *
 * 인쇄비 = 페이지 단가 × 페이지 수 × 부수
 * 제본비 = 1부 제본비 × 부수
 * 여유 제작 특가 = 인쇄비 10% 할인
 * 택배 = 4,000원 + 포장 1,000원 (방문 수령 0원)
 */

import {
  BINDING_OPTIONS,
  COLOR_LABEL,
  MAX_COPIES,
  MAX_PAGES,
  MIN_COPIES,
  MIN_PAGES,
  SIDES_LABEL,
  bindingById,
  clamp,
  unitPagePrice,
  type BindingId,
  type ColorMode,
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
  shippingFeesFor,
  type DeliverySpeed,
  type PickupMethod,
} from '../../config/delivery';
import { makeQuote, type Quote } from '../../lib/quote';
import { formatDateLabel } from '../../lib/describe';
import type { QuoteView } from '../types';
import { PRINT_NAME, PRINT_ORDER_TITLE } from './config';

/** A4 출력 화면에서 고르는 값 (다른 상품 옵션은 여기에 없습니다) */
export interface PrintOptions {
  size: PaperSize;
  color: ColorMode;
  sides: Sides;
  pages: number;
  copies: number;
  binding: BindingId;
  pickup: PickupMethod;
  speed: DeliverySpeed;
}

export const DEFAULT_PRINT_OPTIONS: PrintOptions = {
  size: 'A4',
  color: 'mono',
  sides: 'single',
  pages: 1,
  copies: 1,
  binding: 'none',
  pickup: 'store',
  speed: 'normal',
};

export interface PrintQuote {
  record: Quote;
  view: QuoteView;
}

function isoDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function calculatePrintQuote(options: PrintOptions, now: Date = new Date()): PrintQuote {
  const pages = clamp(options.pages, MIN_PAGES, MAX_PAGES);
  const copies = clamp(options.copies, MIN_COPIES, MAX_COPIES);
  const binding = bindingById(options.binding);
  const unitPrice = unitPagePrice(options.size, options.color, options.sides);
  const printCost = unitPrice * pages * copies;
  const bindingCost = binding.price * copies;
  const discountRate = options.speed === 'eco' ? ECO_DISCOUNT_RATE : 0;
  const discount = Math.round(printCost * discountRate);
  const fees = shippingFeesFor('print', options.pickup);
  const due = dueShipDate(now, options.speed);
  const total = printCost - discount + bindingCost + fees.total;
  const speed = deliverySpeedOption(options.speed);
  const leadLabel = options.speed === 'eco' ? '영업일 4일 이내 출고' : '영업일 1~2일 내 출고';

  const record = makeQuote({
    product: 'print',
    size: options.size,
    color: options.color,
    sides: options.sides,
    pages,
    copies,
    binding,
    unitPrice,
    printCost,
    bindingCost,
    discountRate,
    discount,
    shippingFee: fees.shippingFee,
    packagingFee: fees.packagingFee,
    shippingCost: fees.total,
    pickup: options.pickup,
    deliverySpeed: options.speed,
    total,
    sheetsPerCopy: options.sides === 'double' ? Math.ceil(pages / 2) : pages,
    dueDate: isoDate(due),
    leadLabel,
  });

  const optionLine = `${options.size} ${COLOR_LABEL[options.color]} ${SIDES_LABEL[options.sides]}`;
  const bindingLine =
    binding.id === 'none'
      ? '제본 없음'
      : `${binding.label}${binding.startingAt ? ' (1,500원~)' : ''}`;

  const view: QuoteView = {
    product: 'print',
    productName: PRINT_NAME,
    orderTitle: PRINT_ORDER_TITLE,
    lines: [
      {
        label: '인쇄비',
        detail: `${optionLine} · ${unitPrice.toLocaleString('ko-KR')}원/페이지 × ${pages}페이지 × ${copies}부`,
        amount: printCost,
        testId: 'print-cost',
      },
      ...(discount > 0
        ? [
            {
              label: '🌿 여유 제작 특가',
              detail: '인쇄비 10% 할인 (제본비·택배비는 그대로)',
              amount: discount,
              tone: 'discount' as const,
              testId: 'discount-row',
            },
          ]
        : []),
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
      { label: '규격 · 색상', value: `${options.size} · ${COLOR_LABEL[options.color]}` },
      { label: '인쇄', value: `${SIDES_LABEL[options.sides]} · ${pages}페이지 × ${copies}부` },
      { label: '제본', value: bindingLine },
      { label: '출고', value: `${speed.emoji} ${speed.short} · 마감 ${formatDateLabel(isoDate(due))}` },
    ],
    extras: [],
    shipping: {
      deliveryLabel: '택배비',
      deliveryFee: fees.shippingFee,
      packagingLabel: '박스 · 포장재비',
      packagingFee: fees.packagingFee,
      total: fees.total,
      chip: `택배+포장 ${SHIPPING_TOTAL.toLocaleString('ko-KR')}원`,
      deliveryNote: `기본 택배비 ${SHIPPING_FEE.toLocaleString('ko-KR')}원 + 박스·포장재비 ${PACKAGING_FEE.toLocaleString('ko-KR')}원 = ${SHIPPING_TOTAL.toLocaleString('ko-KR')}원 · 제주·도서산간은 별도 · 퀵은 착불`,
      summaryNote: '제주·도서산간·추가 박스는 별도 안내 · 퀵은 착불',
      storeNote: `방문 수령은 배송비 0원 · 택배 선택 시 ${SHIPPING_TOTAL.toLocaleString('ko-KR')}원 추가`,
    },
    lead: {
      headline: `${speed.emoji} ${speed.short}`,
      body:
        options.speed === 'eco'
          ? `출고 마감 ${formatDateLabel(isoDate(due))} · 배송 도착일이 아닌 영업일 4일 이내 출고 기준입니다.`
          : `출고 마감 ${formatDateLabel(isoDate(due))} · 영업일 1~2일 내 출고를 목표로 합니다.`,
    },
    fileHint: `파일을 올리면 페이지 수가 자동으로 채워져요. 지금은 ${pages}페이지 기준입니다.`,
    notesPlaceholder: '예: 표지는 컬러로, 나머지는 흑백 / 오늘 5시까지 찾으러 갈게요',
    emailHint: '접수·출고 안내를 메일로도 보내 드립니다. 비워 두시면 주문 이력·연락처로 안내합니다.',
    steps: ['결제 완료 → 사장님 주문 목록에 표시', '입금 확인 후 출력·제본', '출고(택배 접수·수령 준비) → 보관 사진 확인'],
    mobileBarTitle: `총 예상 금액 · ${pages}페이지 × ${copies}부`,
  };

  return { record, view };
}

/** 접수증·이력 한 줄 요약 */
export function summarizePrintQuote(record: Quote): string {
  return [
    `${record.size} ${COLOR_LABEL[record.color]} ${SIDES_LABEL[record.sides]}`,
    `${record.pages}페이지 × ${record.copies}부`,
    record.binding.label,
  ].join(' · ');
}

export { BINDING_OPTIONS };
