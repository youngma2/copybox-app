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
 * 표지(선택) = 표지 단가(컬러 300원 · 흑백은 잉크 흑백 단가, config/cover.ts) × 표지 쪽수 × 부수
 * 수령 = 우체국 택배(기본) / GS25 반값택배 — 무게별 실제 요금 + 포장비(안전봉투 800원 · 상자마다 1,000원) / 방문 수령은 포장을 고를 때만 포장비
 * 출고 = 영업일 1~2일
 */

import { isoDate } from '../../lib/format';
import {
  BINDING_OPTIONS,
  MAX_COPIES,
  MAX_PAGES,
  MIN_COPIES,
  SIDES_LABEL,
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
  INK_COLOR_LABEL,
  INK_LEAD_LABEL,
  INK_MIXED_AGREEMENT,
  INK_MIXED_NOTICE,
  inkUnitPrice,
  type InkColor,
} from '../../config/inkjet';
import {
  deliverySpeedOption,
  dueShipDate,
  ORDER_PICKUP_METHODS,
  type PickupMethod,
  type PickupPackaging,
} from '../../config/delivery';
import { bodyPaperText, type BodyPaper } from '../../config/paper';
import { coverText, coverUnitPrice } from '../../config/cover';
import { DEFAULT_SPLIT, evenVolumeEnds, volumeRangesText, type SplitOptions } from '../../lib/volumes';
import { makeQuote, type Quote } from '../../lib/quote';
import { formatDateLabel } from '../../lib/describe';
import type { QuoteView } from '../types';
import { bindingQuoteLine, bindingSummary, pageLine, parcelChoice, parcelShippingView, perCopyView } from '../shared/quote-parts';
import { firstOrderQuote } from '../shared/first-order';
import { INK_NAME, INK_ORDER_TITLE } from './config';

/** 잉크 방식 화면에서 고르는 값 (A4 흑백 전용 상품 옵션은 여기에 없습니다) */
export interface InkOptions extends SplitOptions {
  size: PaperSize;
  color: InkColor;
  sides: Sides;
  /** 본문 용지 — 백색 / 미색 */
  paper: BodyPaper;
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
  /** 표지 따로 넣기 — none / 컬러 / 흑백 (단가는 config/cover.ts) */
  cover: CoverColor;
  /** 표지 용지 */
  coverPaper: CoverPaper;
  /** 표지 단면·양면 — 본문과 따로 */
  coverSides: Sides;
  /** 표지 쪽수 (표지 파일에서 자동으로 셉니다) */
  coverPages: number;
}

export const DEFAULT_INK_OPTIONS: InkOptions = {
  size: 'A4',
  color: 'color',
  sides: 'single',
  paper: 'white80',
  pages: 1,
  colorPages: 0,
  monoPages: 0,
  copies: 1,
  binding: 'none',
  ...DEFAULT_SPLIT,
  pickup: 'delivery',
  packaging: 'none',
  pagesManual: false,
  cover: 'none',
  coverPaper: 'plain80',
  coverSides: 'single',
  coverPages: 1,
};

export interface InkQuote {
  record: Quote;
  view: QuoteView;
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

export function calculateInkQuote(options: InkOptions, now: Date = new Date(), firstOrderOpen = false): InkQuote {
  const counts = inkPages(options);
  const usesPages = counts.total > 0 ? counts.total : 1;
  const copies = clamp(options.copies, MIN_COPIES, MAX_COPIES);
  const colorUnit = inkUnitPrice('color', options.sides, options.paper);
  const monoUnit = inkUnitPrice('mono', options.sides, options.paper);
  const colorCost = colorUnit * counts.color * copies;
  const monoCost = monoUnit * counts.mono * copies;
  const printCost = colorCost + monoCost;
  const hasCover = options.cover !== 'none';
  const coverPages = hasCover ? clamp(options.coverPages, 1, 20) : 0;
  const coverUnit = options.cover === 'none' ? 0 : coverUnitPrice('ink', options.cover, options.coverSides, options.coverPaper);
  const coverCost = coverUnit * coverPages * copies;
  const binding = bindingById(options.binding);
  const coverPaper = hasCover ? options.coverPaper : null;
  const coverSides = hasCover ? options.coverSides : null;
  const book = { pages: usesPages, sides: options.sides, coverPages, coverPaper, coverSides };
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
  const parcel = parcelChoice('ink', options.pickup, options.packaging, sheets, copies, binding.id === 'none' ? 0 : plan.volumes, artCoverSheets(book));
  const fees = parcel.fees;
  const due = dueShipDate(now, 'normal');
  const firstOrder = firstOrderQuote(firstOrderOpen, printCost + coverCost + bindingCost, false);
  const total = printCost + coverCost + bindingCost - firstOrder.amount + fees.total;
  const speed = deliverySpeedOption('normal');
  const mixed = options.color === 'mixed';
  const colorLabel = INK_COLOR_LABEL[options.color];
  const bindingLine = bindingSummary(binding, plan);

  const record = makeQuote({
    product: 'ink',
    size: options.size,
    color: options.color === 'color' ? 'color' : options.color === 'mono' ? 'mono' : 'mixed',
    sides: options.sides,
    bodyPaper: options.paper,
    pages: usesPages,
    colorPages: mixed ? counts.color : 0,
    monoPages: mixed ? counts.mono : 0,
    copies,
    binding,
    coverColor: options.cover,
    coverPaper,
    coverSides,
    coverPages,
    coverCost,
    unitPrice: mixed ? 0 : options.color === 'color' ? colorUnit : monoUnit,
    printCost,
    bindingUnitPrice: plan.unitPrice,
    bindingVolumes: plan.volumes,
    singleVolume: plan.singleVolume,
    volumeEnds,
    bindingCost,
    discountRate: 0,
    discount: firstOrder.amount,
    firstOrderDiscount: firstOrder.amount > 0,
    shippingFee: fees.shippingFee,
    packagingFee: fees.packagingFee,
    shippingCost: fees.total,
    pickup: parcel.pickup,
    pickupPackaging: options.packaging,
    deliverySpeed: 'normal',
    total,
    sheetsPerCopy: sheets,
    dueDate: isoDate(due),
    leadLabel: INK_LEAD_LABEL,
  });

  const countLine = mixed
    ? `컬러 ${counts.color}쪽 + 흑백 ${counts.mono}쪽 = ${counts.total}쪽`
    : `${counts.total}쪽`;

  const paperLabel = `${SIDES_LABEL[options.sides]} · ${bodyPaperText(options.paper)}`;

  const view: QuoteView = {
    product: 'ink',
    productName: INK_NAME,
    orderTitle: INK_ORDER_TITLE,
    lines: [
      ...(mixed
        ? [
            pageLine(`A4 컬러 · ${paperLabel}`, colorUnit, counts.color, 'ink-color-cost'),
            pageLine(`A4 흑백 · ${paperLabel}`, monoUnit, counts.mono, 'ink-mono-cost'),
          ]
        : [pageLine(`A4 ${colorLabel} · ${paperLabel}`, options.color === 'color' ? colorUnit : monoUnit, counts.total, 'print-cost')]),
      ...(hasCover ? [pageLine(coverText(options.cover, coverPaper, coverSides), coverUnit, coverPages, 'cover-cost')] : []),
      bindingQuoteLine(binding, plan),
    ],
    perCopy: perCopyView(binding, plan, (printCost + coverCost + bindingCost) / copies, copies),
    orderDiscounts: firstOrder.lines,
    firstOrderHint: firstOrder.hint,
    total,
    optionRows: [
      { label: '규격 · 잉크', value: `${options.size} · 안료 잉크 · ${colorLabel}` },
      { label: '색상 메뉴', value: mixed ? `혼합 (${countLine})` : colorLabel },
      { label: '인쇄', value: `${SIDES_LABEL[options.sides]} · ${countLine} × ${copies}부` },
      { label: '용지', value: `본문 ${bodyPaperText(options.paper)}` },
      ...(hasCover ? [{ label: '표지', value: `${coverText(options.cover, coverPaper, coverSides)} · 별도 파일 ${coverPages}쪽` }] : []),
      { label: '제본', value: bindingLine },
      ...(volumeEnds ? [{ label: '나눌 곳', value: volumeRangesText(book, volumeEnds) }] : []),
      { label: '출고', value: `${speed.emoji} ${speed.short} · 마감 ${formatDateLabel(isoDate(due))}` },
    ],
    extras: mixed ? [{ label: '혼합 자동 판별', value: INK_MIXED_NOTICE }] : [],
    shipping: parcelShippingView(fees, parcel),
    pickupOptions: ORDER_PICKUP_METHODS,
    lead: {
      headline: `${speed.emoji} ${speed.short}`,
      body: `출고 마감 ${formatDateLabel(isoDate(due))} · 영업일 1~2일 내 출고를 목표로 합니다.`,
    },
    hasColor: options.color !== 'mono' || options.cover === 'color',
    fileHint: `파일을 올리면 페이지 수가 자동으로 채워져요. 지금은 ${counts.total}쪽 기준입니다.`,
    notesPlaceholder: '예: 사진이 많아 컬러로 뽑아 주세요 / 표는 흑백으로 해도 됩니다',
    emailHint: '접수·출고 안내를 메일로도 보내 드립니다. 비워 두시면 주문 이력·연락처로 안내합니다.',
    steps: ['결제 완료 → 사장님 주문 목록에 표시', '결제 확인 후 안료 잉크로 출력', '출고(택배 접수 또는 방문 수령 준비) → 송장·수령 안내'],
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

export { BINDING_OPTIONS };
