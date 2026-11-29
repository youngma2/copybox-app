/**
 * 잉크 방식 자동 견적 계산기 (이 메뉴 전용)
 *
 * 색상 메뉴 3종
 *   컬러 : 전체를 컬러로 인쇄
 *   흑백 : 전체를 흑백으로 인쇄
 *   혼합 : PDF 페이지를 자동 판별해 컬러 쪽수·흑백 쪽수를 각각의 단가로 합산
 *          (자동 판별값은 직접 고칠 수 있고, 판별 기준 인쇄·정산 동의를 체크해야 주문됩니다)
 *
 * 인쇄비 = 컬러 단가 × 컬러 쪽수 × 부수 + 흑백 단가 × 흑백 쪽수 × 부수
 * 제본비 = 1부 제본비 × 부수 (A4 흑백 제본비와 같은 금액)
 * 수령 = 방문 수령(배송비 0원 + 고른 박스값) / 택배(4,000원 + 포장 1,000원)
 * 출고 = 영업일 1~2일
 */

import {
  BINDING_OPTIONS,
  MAX_COPIES,
  MAX_PAGES,
  MIN_COPIES,
  SIDES_LABEL,
  bindingById,
  clamp,
  type BindingId,
  type PaperSize,
  type Sides,
} from '../../config/pricing';
import {
  INK_COLOR_LABEL,
  INK_LEAD_LABEL,
  INK_MIXED_AGREEMENT,
  INK_MIXED_NOTICE,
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
import { makeQuote, type Quote } from '../../lib/quote';
import { formatDateLabel } from '../../lib/describe';
import type { QuoteView } from '../types';
import { INK_NAME, INK_ORDER_TITLE } from './config';

/** 잉크 방식 화면에서 고르는 값 (A4 흑백 전용 상품 옵션은 여기에 없습니다) */
export interface InkOptions {
  size: PaperSize;
  color: InkColor;
  sides: Sides;
  /** 컬러·흑백일 때 전체 페이지 수. 혼합일 때는 자동 판별된 전체 쪽수(읽기용)입니다. */
  pages: number;
  /** 혼합 — 자동 판별된 컬러 쪽수 */
  colorPages: number;
  /** 혼합 — 자동 판별된 흑백 쪽수 */
  monoPages: number;
  copies: number;
  binding: BindingId;
  pickup: PickupMethod;
  packaging: PickupPackaging;
  /** 쪽수 직접 입력 체크 — 자동 판별값을 고칠 수 있습니다. */
  pagesManual: boolean;
}

export const DEFAULT_INK_OPTIONS: InkOptions = {
  size: 'A4',
  color: 'color',
  sides: 'single',
  pages: 1,
  colorPages: 0,
  monoPages: 0,
  copies: 1,
  binding: 'none',
  pickup: 'store',
  packaging: 'box',
  pagesManual: false,
};

export interface InkQuote {
  record: Quote;
  view: QuoteView;
}

function isoDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** 색상 메뉴별 실제 쪽수 */
export function inkPages(options: InkOptions): { color: number; mono: number; total: number } {
  if (options.color === 'mixed') {
    const color = clamp(options.colorPages, 0, MAX_PAGES);
    const mono = clamp(options.monoPages, 0, MAX_PAGES);
    return { color, mono, total: color + mono };
  }
  const pages = clamp(options.pages, 1, MAX_PAGES);
  return { color: options.color === 'color' ? pages : 0, mono: options.color === 'mono' ? pages : 0, total: pages };
}

export function calculateInkQuote(options: InkOptions, now: Date = new Date()): InkQuote {
  const counts = inkPages(options);
  const usesPages = counts.total > 0 ? counts.total : 1;
  const copies = clamp(options.copies, MIN_COPIES, MAX_COPIES);
  const colorUnit = inkUnitPrice('color', options.sides);
  const monoUnit = inkUnitPrice('mono', options.sides);
  const colorCost = colorUnit * counts.color * copies;
  const monoCost = monoUnit * counts.mono * copies;
  const printCost = colorCost + monoCost;
  const binding = bindingById(options.binding);
  const bindingCost = binding.price * copies;
  const fees = shippingFeesFor('ink', options.pickup, options.packaging);
  const due = dueShipDate(now, 'normal');
  const total = printCost + bindingCost + fees.total;
  const speed = deliverySpeedOption('normal');
  const packaging = pickupPackagingOption(options.packaging);
  const isStore = options.pickup === 'store';
  const mixed = options.color === 'mixed';
  const colorLabel = INK_COLOR_LABEL[options.color];
  const bindingLine =
    binding.id === 'none' ? '제본 없음' : `${binding.label}${binding.startingAt ? ' (1,500원~)' : ''}`;

  const record = makeQuote({
    product: 'ink',
    size: options.size,
    color: options.color === 'color' ? 'color' : options.color === 'mono' ? 'mono' : 'mixed',
    sides: options.sides,
    pages: usesPages,
    colorPages: mixed ? counts.color : 0,
    monoPages: mixed ? counts.mono : 0,
    copies,
    binding,
    unitPrice: mixed ? 0 : options.color === 'color' ? colorUnit : monoUnit,
    printCost,
    bindingCost,
    discountRate: 0,
    discount: 0,
    shippingFee: fees.shippingFee,
    packagingFee: fees.packagingFee,
    shippingCost: fees.total,
    pickup: options.pickup,
    pickupPackaging: options.packaging,
    deliverySpeed: 'normal',
    total,
    sheetsPerCopy: options.sides === 'double' ? Math.ceil(usesPages / 2) : usesPages,
    dueDate: isoDate(due),
    leadLabel: INK_LEAD_LABEL,
  });

  const countLine = mixed
    ? `컬러 ${counts.color}쪽 + 흑백 ${counts.mono}쪽 = ${counts.total}쪽`
    : `${counts.total}쪽`;

  const view: QuoteView = {
    product: 'ink',
    productName: INK_NAME,
    orderTitle: INK_ORDER_TITLE,
    lines: mixed
      ? [
          {
            label: '인쇄비 · 컬러',
            detail: `A4 컬러 ${SIDES_LABEL[options.sides]} · ${colorUnit.toLocaleString('ko-KR')}원/쪽 × ${counts.color}쪽 × ${copies}부`,
            amount: colorCost,
            testId: 'ink-color-cost',
          },
          {
            label: '인쇄비 · 흑백',
            detail: `A4 흑백 ${SIDES_LABEL[options.sides]} · ${monoUnit.toLocaleString('ko-KR')}원/쪽 × ${counts.mono}쪽 × ${copies}부`,
            amount: monoCost,
            testId: 'ink-mono-cost',
          },
          {
            label: binding.id === 'none' ? '제본' : `${binding.label} 제본`,
            detail:
              binding.price === 0
                ? '낱장 출력 · 추가 비용 없음'
                : `${binding.price.toLocaleString('ko-KR')}원~ × ${copies}부 · A4 흑백 제본과 같은 금액`,
            amount: bindingCost,
            testId: 'binding-cost',
          },
        ]
      : [
          {
            label: `인쇄비 · 잉크 방식 ${colorLabel}`,
            detail: `A4 ${colorLabel} ${SIDES_LABEL[options.sides]} · ${(
              options.color === 'color' ? colorUnit : monoUnit
            ).toLocaleString('ko-KR')}원/페이지 × ${counts.total}페이지 × ${copies}부`,
            amount: printCost,
            testId: 'print-cost',
          },
          {
            label: binding.id === 'none' ? '제본' : `${binding.label} 제본`,
            detail:
              binding.price === 0
                ? '낱장 출력 · 추가 비용 없음'
                : `${binding.price.toLocaleString('ko-KR')}원~ × ${copies}부 · A4 흑백 제본과 같은 금액`,
            amount: bindingCost,
            testId: 'binding-cost',
          },
        ],
    total,
    optionRows: [
      { label: '규격 · 잉크', value: `${options.size} · 안료 잉크 · ${colorLabel}` },
      { label: '색상 메뉴', value: mixed ? `혼합 (${countLine})` : colorLabel },
      { label: '인쇄', value: `${SIDES_LABEL[options.sides]} · ${countLine} × ${copies}부` },
      { label: '제본', value: bindingLine },
      ...(isStore ? [{ label: '포장재', value: packaging.label }] : []),
      { label: '출고', value: `${speed.emoji} ${speed.short} · 마감 ${formatDateLabel(isoDate(due))}` },
    ],
    extras: mixed ? [{ label: '혼합 자동 판별', value: INK_MIXED_NOTICE }] : [],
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
    fileHint: `파일을 올리면 페이지 수가 자동으로 채워져요. 지금은 ${counts.total}쪽 기준입니다.`,
    notesPlaceholder: '예: 사진이 많아 컬러로 뽑아 주세요 / 표는 흑백으로 해도 됩니다',
    emailHint: '접수·출고 안내를 메일로도 보내 드립니다. 비워 두시면 주문 이력·연락처로 안내합니다.',
    steps: ['결제 완료 → 사장님 주문 목록에 표시', '입금 확인 후 안료 잉크로 출력', '출고(택배 접수·수령 준비) → 보관 사진 확인'],
    mobileBarTitle: mixed
      ? `총 예상 금액 · 잉크 방식 혼합 컬러 ${counts.color}쪽·흑백 ${counts.mono}쪽 × ${copies}부`
      : `총 예상 금액 · 잉크 방식 ${colorLabel} ${counts.total}쪽 × ${copies}부`,
    ...(mixed
      ? {
          agreements: [
            {
              id: 'mixed-count',
              label: INK_MIXED_AGREEMENT,
              testId: 'agree-mixed-count',
            },
          ],
        }
      : {}),
  };

  return { record, view };
}

/** 접수증·이력 한 줄 요약 */
export function summarizeInkQuote(record: Quote): string {
  const colorLabel = INK_COLOR_LABEL[record.color === 'mixed' ? 'mixed' : record.color === 'color' ? 'color' : 'mono'];
  const counts =
    record.color === 'mixed'
      ? `컬러 ${record.colorPages ?? 0}쪽 · 흑백 ${record.monoPages ?? 0}쪽`
      : `${record.pages}페이지`;
  return [
    '잉크 방식',
    `A4 ${colorLabel} ${SIDES_LABEL[record.sides]}`,
    `${counts} × ${record.copies}부`,
  ].join(' · ');
}

export { BINDING_OPTIONS };
