/**
 * 무한잉크 출력 자동 견적 계산기 (이 메뉴 전용)
 *
 * 인쇄비 = 무한잉크 페이지 단가 × 페이지 수 × 부수 (config/inkjet.ts)
 * 수령 = 방문 수령(배송비 0원 + 고른 박스값) / 택배(4,000원 + 포장 1,000원)
 * 제본은 이 상품에 없습니다(낱장 출력).
 */

import {
  MAX_COPIES,
  MAX_PAGES,
  MIN_COPIES,
  MIN_PAGES,
  SIDES_LABEL,
  clamp,
  type PaperSize,
  type Sides,
} from '../../config/pricing';
import {
  INK_COLOR_LABEL,
  INK_LEAD_LABEL,
  inkUnitPrice,
  type InkColor,
} from '../../config/inkjet';
import {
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
import { BINDING_OPTIONS } from '../../config/pricing';
import { makeQuote, type Quote } from '../../lib/quote';
import { formatDateLabel } from '../../lib/describe';
import type { QuoteView } from '../types';
import { INK_NAME, INK_ORDER_TITLE } from './config';

/** 무한잉크 출력 화면에서 고르는 값 (A4 흑백 전용 상품 옵션은 여기에 없습니다) */
export interface InkOptions {
  size: PaperSize;
  color: InkColor;
  sides: Sides;
  pages: number;
  copies: number;
  pickup: PickupMethod;
  packaging: PickupPackaging;
}

export const DEFAULT_INK_OPTIONS: InkOptions = {
  size: 'A4',
  color: 'color',
  sides: 'single',
  pages: 1,
  copies: 1,
  pickup: 'store',
  packaging: 'box',
};

export interface InkQuote {
  record: Quote;
  view: QuoteView;
}

function isoDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function calculateInkQuote(options: InkOptions, now: Date = new Date()): InkQuote {
  const pages = clamp(options.pages, MIN_PAGES, MAX_PAGES);
  const copies = clamp(options.copies, MIN_COPIES, MAX_COPIES);
  const unitPrice = inkUnitPrice(options.color, options.sides);
  const printCost = unitPrice * pages * copies;
  const fees = shippingFeesFor('ink', options.pickup, options.packaging);
  const due = dueShipDate(now, 'normal');
  const total = printCost + fees.total;
  const speed = deliverySpeedOption('normal');
  const packaging = pickupPackagingOption(options.packaging);
  const isStore = options.pickup === 'store';

  const record = makeQuote({
    product: 'ink',
    size: options.size,
    color: options.color === 'color' ? 'color' : 'mono',
    sides: options.sides,
    pages,
    copies,
    binding: BINDING_OPTIONS[0],
    unitPrice,
    printCost,
    bindingCost: 0,
    discountRate: 0,
    discount: 0,
    shippingFee: fees.shippingFee,
    packagingFee: fees.packagingFee,
    shippingCost: fees.total,
    pickup: options.pickup,
    pickupPackaging: options.packaging,
    deliverySpeed: 'normal',
    total,
    sheetsPerCopy: options.sides === 'double' ? Math.ceil(pages / 2) : pages,
    dueDate: isoDate(due),
    leadLabel: INK_LEAD_LABEL,
  });

  const colorLabel = INK_COLOR_LABEL[options.color];

  const view: QuoteView = {
    product: 'ink',
    productName: INK_NAME,
    orderTitle: INK_ORDER_TITLE,
    lines: [
      {
        label: `인쇄비 · 무한잉크 ${colorLabel}`,
        detail: `A4 ${colorLabel} ${SIDES_LABEL[options.sides]} · ${unitPrice.toLocaleString('ko-KR')}원/페이지 × ${pages}페이지 × ${copies}부`,
        amount: printCost,
        testId: 'print-cost',
      },
    ],
    total,
    optionRows: [
      { label: '규격 · 잉크', value: `${options.size} · 안료 잉크 · ${colorLabel}` },
      { label: '인쇄', value: `${SIDES_LABEL[options.sides]} · ${pages}페이지 × ${copies}부` },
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
      body: `출고 마감 ${formatDateLabel(isoDate(due))} · 영업일 1~2일 내 출고를 목표로 합니다.`,
    },
    fileHint: `파일을 올리면 페이지 수가 자동으로 채워져요. 지금은 ${pages}페이지 기준입니다.`,
    notesPlaceholder: '예: 사진이 많아 컬러로 뽑아 주세요 / 표는 흑백으로 해도 됩니다',
    emailHint: '접수·출고 안내를 메일로도 보내 드립니다. 비워 두시면 주문 이력·연락처로 안내합니다.',
    steps: ['결제 완료 → 사장님 주문 목록에 표시', '입금 확인 후 안료 잉크로 출력', '출고(택배 접수·수령 준비) → 보관 사진 확인'],
    mobileBarTitle: `총 예상 금액 · 무한잉크 ${colorLabel} ${pages}페이지 × ${copies}부`,
  };

  return { record, view };
}

/** 접수증·이력 한 줄 요약 */
export function summarizeInkQuote(record: Quote): string {
  return [
    '무한잉크 출력',
    `A4 ${INK_COLOR_LABEL[record.color === 'color' ? 'color' : 'mono']} ${SIDES_LABEL[record.sides]}`,
    `${record.pages}페이지 × ${record.copies}부`,
  ].join(' · ');
}
