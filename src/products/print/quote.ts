/**
 * A4 흑백 출력 · 제본 자동 견적 계산기 (이 메뉴 전용)
 *
 * 인쇄비 = A4 흑백 페이지 단가 × 페이지 수 × 부수   (컬러 선택 없음)
 * 제본비 = 1부 제본비 × 부수
 * 표지(선택) = 표지 장당 단가 × 표지 쪽수 × 부수 — 흑백 표지는 A4 흑백 단가, 컬러 표지는 한 쪽 300원 (config/cover.ts)
 * 알뜰 출고 = (인쇄비 + 표지 + 제본비)의 10% 할인 — 배송비(포장·배송비)는 할인 대상이 아닙니다.
 * 수령 = 우체국 택배(기본) / GS25 반값택배 — 무게별 실제 요금 + 포장비(안전봉투 800원 · 상자마다 1,000원) / 방문 수령은 포장을 고를 때만 포장비
 * 출고 = 일반 출고 영업일 1~2일 / 알뜰 출고는 영업일 4일 이내
 */

import { isoDate } from '../../lib/format';
import {
  BINDING_OPTIONS,
  MAX_COPIES,
  MAX_PAGES,
  MIN_COPIES,
  MIN_PAGES,
  SIDES_LABEL,
  a4MonoUnitPrice,
  bindingById,
  bindingPlan,
  artCoverSheets,
  sheetsPerCopy,
  clamp,
  type BindingId,
  type CoverColor,
  type CoverPaper,
  type PaperSize,
  type Sides,
} from '../../config/pricing';
import {
  ECO_DISCOUNT_RATE,
  deliverySpeedOption,
  dueShipDate,
  ORDER_PICKUP_METHODS,
  type DeliverySpeed,
  type PickupMethod,
  type PickupPackaging,
} from '../../config/delivery';
import { bodyPaperText, type BodyPaper } from '../../config/paper';
import { coverText, coverUnitPrice } from '../../config/cover';
import { DEFAULT_SPLIT, evenVolumeEnds, volumeRangesText, type SplitOptions } from '../../lib/volumes';
import { makeQuote, type Quote } from '../../lib/quote';
import { formatDateLabel } from '../../lib/describe';
import type { QuoteView } from '../types';
import { bindingQuoteLine, bindingSummary, ecoUnitDiscount, pageLine, parcelChoice, parcelShippingView, perCopyView } from '../shared/quote-parts';
import { firstOrderQuote } from '../shared/first-order';
import { PRINT_NAME, PRINT_ORDER_TITLE } from './config';

/** A4 흑백 출력 화면에서 고르는 값 (다른 상품 옵션은 여기에 없습니다) */
export interface PrintOptions extends SplitOptions {
  size: PaperSize;
  sides: Sides;
  /** 본문 용지 — 백색 / 미색 */
  paper: BodyPaper;
  pages: number;
  copies: number;
  binding: BindingId;
  pickup: PickupMethod;
  /** 방문 수령 포장 — 포장해서 / 포장 없이(기본) */
  packaging: PickupPackaging;
  /** 반값택배를 받을 GS25 가 제주·섬 점포 (주문서의 점포 칸에서 정해짐) */
  gsFar: boolean;
  /** 출고 속도 — 일반(1~2일) / 알뜰 출고(영업일 4일 · 출력·제본비 10% 할인) */
  speed: DeliverySpeed;
  /** 페이지 수 직접 입력 체크 — 켜야 PDF 자동 인식 값을 고칠 수 있습니다. */
  pagesManual: boolean;
  /** 표지 따로 넣기 — none / 컬러 / 흑백 (단가는 config/cover.ts) */
  cover: CoverColor;
  /** 표지 용지 */
  coverPaper: CoverPaper;
  /** 표지 단면·양면 — 본문과 따로 */
  coverSides: Sides;
  /** 표지 쪽수 (표지 파일에서 자동으로 셉니다) */
  coverPages: number;
}

export const DEFAULT_PRINT_OPTIONS: PrintOptions = {
  size: 'A4',
  sides: 'single',
  paper: 'white80',
  pages: 1,
  copies: 1,
  binding: 'none',
  ...DEFAULT_SPLIT,
  pickup: 'delivery',
  packaging: 'none',
  gsFar: false,
  speed: 'normal',
  pagesManual: false,
  cover: 'none',
  coverPaper: 'plain80',
  coverSides: 'single',
  coverPages: 1,
};

export interface PrintQuote {
  record: Quote;
  view: QuoteView;
}

export function calculatePrintQuote(options: PrintOptions, now: Date = new Date(), firstOrderOpen = false): PrintQuote {
  const pages = clamp(options.pages, MIN_PAGES, MAX_PAGES);
  const copies = clamp(options.copies, MIN_COPIES, MAX_COPIES);
  const binding = bindingById(options.binding);
  const unitPrice = a4MonoUnitPrice(options.sides, options.paper);
  const printCost = unitPrice * pages * copies;
  const hasCover = options.cover !== 'none';
  const coverPages = hasCover ? clamp(options.coverPages, 1, 20) : 0;
  const coverUnit = options.cover === 'none' ? 0 : coverUnitPrice('print', options.cover, options.coverSides, options.coverPaper);
  const coverCost = coverUnit * coverPages * copies;
  const coverPaper = hasCover ? options.coverPaper : null;
  const coverSides = hasCover ? options.coverSides : null;
  const book = { pages, sides: options.sides, coverPages, coverPaper, coverSides };
  const sheets = sheetsPerCopy(book);
  const plan = bindingPlan(binding, sheets, options.singleVolume);
  const bindingCost = plan.unitPrice * copies;
  // 권수가 바뀌면 손님이 적은 끝쪽은 버리고 다시 고르게 나눕니다.
  const volumeEnds =
    plan.volumes === 1
      ? null
      : options.volumeEnds?.length === plan.volumes - 1
        ? options.volumeEnds
        : evenVolumeEnds(book, plan.volumes, plan.sheetsPerVolume);
  const isEco = options.speed === 'eco';
  // 알뜰 출고 할인 기준 = 출력비 + 표지 + 제본비 (배송비·포장비 제외)
  const discountBase = printCost + coverCost + bindingCost;
  const discountRate = isEco ? ECO_DISCOUNT_RATE : 0;
  const firstOrder = firstOrderQuote(firstOrderOpen, discountBase, isEco);
  // 한 부 금액에서 먼저 깎고 부수를 곱해, 화면의 '한 권 × 부수'와 저장 금액이 원 단위까지 같습니다.
  const unitCost = discountBase / copies;
  const unitDiscount = isEco ? ecoUnitDiscount(unitCost) : 0;
  const discount = isEco ? unitDiscount * copies : firstOrder.amount;
  const parcel = parcelChoice('print', options.pickup, options.packaging, sheets, copies, binding.id === 'none' ? 0 : plan.volumes, artCoverSheets(book), options.gsFar);
  const fees = parcel.fees;
  const due = dueShipDate(now, options.speed);
  const total = printCost + coverCost + bindingCost - discount + fees.total;
  const speed = deliverySpeedOption(options.speed);
  const dueLabel = formatDateLabel(isoDate(due));

  const record = makeQuote({
    product: 'print',
    size: options.size,
    color: 'mono',
    sides: options.sides,
    bodyPaper: options.paper,
    pages,
    copies,
    binding,
    coverColor: options.cover,
    coverPaper,
    coverSides,
    coverPages,
    coverCost,
    unitPrice,
    printCost,
    bindingUnitPrice: plan.unitPrice,
    bindingVolumes: plan.volumes,
    singleVolume: plan.singleVolume,
    volumeEnds,
    bindingCost,
    discountRate,
    discount,
    firstOrderDiscount: firstOrder.amount > 0,
    shippingFee: fees.shippingFee,
    packagingFee: fees.packagingFee,
    shippingCost: fees.total,
    pickup: parcel.pickup,
    pickupPackaging: options.packaging,
    deliverySpeed: options.speed,
    total,
    sheetsPerCopy: sheets,
    dueDate: isoDate(due),
    leadLabel: isEco ? '영업일 4일 이내 출고' : '영업일 1~2일 내 출고',
  });

  const bindingLine = bindingSummary(binding, plan);

  const view: QuoteView = {
    product: 'print',
    productName: isEco ? `${PRINT_NAME} · 알뜰 출고` : PRINT_NAME,
    orderTitle: isEco ? 'A4 흑백 출력·제본 · 알뜰 출고 주문 접수' : PRINT_ORDER_TITLE,
    lines: [
      pageLine(`A4 흑백 · ${SIDES_LABEL[options.sides]} · ${bodyPaperText(options.paper)}`, unitPrice, pages, 'print-cost'),
      ...(hasCover ? [pageLine(coverText(options.cover, coverPaper, coverSides), coverUnit, coverPages, 'cover-cost')] : []),
      bindingQuoteLine(binding, plan),
      ...(isEco
        ? [
            {
              label: `알뜰 출고 ${discountRate * 100}% 할인`,
              detail: '택배비·포장비는 할인되지 않아요',
              amount: unitDiscount,
              tone: 'discount' as const,
              testId: 'discount-row',
            },
          ]
        : []),
    ],
    perCopy: perCopyView(binding, plan, unitCost - unitDiscount, copies),
    orderDiscounts: firstOrder.lines,
    firstOrderHint: firstOrder.hint,
    total,
    optionRows: [
      { label: '규격 · 색상', value: `${options.size} · 흑백` },
      { label: '인쇄', value: `${SIDES_LABEL[options.sides]} · ${pages}페이지 × ${copies}부` },
      { label: '용지', value: `본문 ${bodyPaperText(options.paper)}` },
      ...(hasCover ? [{ label: '표지', value: `${coverText(options.cover, coverPaper, coverSides)} · 별도 파일 ${coverPages}쪽` }] : []),
      { label: '제본', value: bindingLine },
      ...(volumeEnds ? [{ label: '나눌 곳', value: volumeRangesText(book, volumeEnds) }] : []),
      {
        label: '출고',
        value: `${speed.emoji} ${speed.short} · 마감 ${dueLabel}${isEco ? ' · 영업일 4일 이내' : ''}`,
      },
    ],
    extras: [],
    shipping: parcelShippingView(fees, parcel),
    pickupOptions: ORDER_PICKUP_METHODS,
    lead: {
      headline: `${speed.emoji} ${speed.short}`,
      body: isEco
        ? `출고 마감 ${dueLabel} · 영업일 4일 이내에 출고하며, 더 빨리 출고될 수도 있어요. 도착일이 아니라 출고일이에요.`
        : `출고 마감 ${dueLabel} · 영업일 1~2일 내 출고를 목표로 합니다.`,
    },
    hasColor: options.cover === 'color',
    fileHint: `파일을 올리면 페이지 수가 자동으로 채워져요. 지금은 ${pages}페이지 기준입니다.`,
    notesPlaceholder: '예: 양면으로 뽑고 크리스탈링으로 묶어 주세요 / 표지는 맨 앞에 넣어 주세요',
    emailHint: '주문 접수와 문의 답글을 이 메일로 알려 드립니다.',
    steps: isEco
      ? ['결제 완료 → 사장님 주문 목록에 표시', '결제 확인 후 여유 일정에 맞춰 출력·제본', '영업일 4일 이내 출고 → 보관 사진 확인']
      : ['결제 완료 → 사장님 주문 목록에 표시', '결제 확인 후 출력·제본', '출고(택배 접수 또는 방문 수령 준비) → 송장·수령 안내'],
    mobileBarTitle: `총 예상 금액 · A4 흑백 ${pages}페이지 × ${copies}부${isEco ? ' (알뜰 출고)' : ''}`,
  };

  return { record, view };
}

export { BINDING_OPTIONS };
