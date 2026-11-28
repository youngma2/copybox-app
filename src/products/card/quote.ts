/**
 * 명함 자동 견적 계산기 (이 메뉴 전용)
 *
 * 판매가 = 지류 기준가(단면 4도) + 면·도수 차액 (200매 1묶음)
 * 규격 = 90×50mm(표준) / 86×52mm(카드형) — 규격에 따른 추가 금액 없음(임시 단가)
 * 배송 = 인쇄소 직배송 3,000원 (포장재비 없음) / 방문 수령 0원
 * 출고 = 시안 확정 후 영업일 2~3일 (여유특가 할인 없음)
 */

import { won } from '../../lib/format';
import {
  CARD_MAX_UNITS,
  CARD_MIN_UNITS,
  CARD_PROOF,
  CARD_SHEETS_PER_UNIT,
  EMPTY_CARD_INFO,
  cardPrintOption,
  cardSheetLabel,
  cardSizeOption,
  cardUnitPrice,
  cardUnits,
  type CardInfo,
  type CardPaper,
  type CardPrintMode,
  type CardSize,
} from '../../config/business-card';
import { CARD_SHIPPING_FEE, cardDueShipDate, shippingFeesFor, type PickupMethod } from '../../config/delivery';
import { makeQuote, type Quote } from '../../lib/quote';
import type { QuoteView } from '../types';
import { CARD_NAME, CARD_ORDER_TITLE } from './config';

/** 명함 화면에서 고르는 값 (A4 출력 옵션은 여기에 없습니다) */
export interface CardOptions {
  paper: CardPaper;
  size: CardSize;
  print: CardPrintMode;
  units: number;
  text: string;
  info: CardInfo;
  pickup: PickupMethod;
}

export const DEFAULT_CARD_OPTIONS: CardOptions = {
  paper: 'snow250',
  size: 'standard',
  print: 'single4',
  units: 1,
  text: '',
  info: EMPTY_CARD_INFO,
  pickup: 'store',
};

export interface CardQuote {
  record: Quote;
  view: QuoteView;
}

function isoDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function cardInfoLine(info: CardInfo): string {
  const head = [info.name, info.title, info.company].filter(Boolean).join(' · ');
  const tail = [info.phone, info.email, info.address].filter(Boolean).join(' · ');
  return [head, tail].filter(Boolean).join(' · ');
}

export function calculateCardQuote(options: CardOptions, now: Date = new Date()): CardQuote {
  const units = cardUnits(options.units);
  const unitPrice = cardUnitPrice(options.paper, options.print);
  const printCost = unitPrice * units;
  const qty = units * CARD_SHEETS_PER_UNIT;
  const fees = shippingFeesFor('card', options.pickup);
  const due = cardDueShipDate(now, CARD_PROOF.leadBusinessDays);
  const total = printCost + fees.total;
  const paperName = cardSheetLabel(options.paper);
  const printLabel = cardPrintOption(options.print).label;
  const size = cardSizeOption(options.size);

  const record = makeQuote({
    product: 'card',
    pages: CARD_SHEETS_PER_UNIT,
    copies: units,
    cardPaper: options.paper,
    cardPrint: options.print,
    cardSize: options.size,
    cardInfo: options.info,
    cardUnits: units,
    cardQty: qty,
    cardText: options.text,
    unitPrice,
    printCost,
    bindingCost: 0,
    discountRate: 0,
    discount: 0,
    shippingFee: fees.shippingFee,
    packagingFee: fees.packagingFee,
    shippingCost: fees.total,
    pickup: options.pickup,
    deliverySpeed: 'normal',
    total,
    sheetsPerCopy: CARD_SHEETS_PER_UNIT,
    dueDate: isoDate(due),
    leadLabel: CARD_PROOF.leadLabel,
  });

  const infoLine = cardInfoLine(options.info);
  const view: QuoteView = {
    product: 'card',
    productName: CARD_NAME,
    orderTitle: CARD_ORDER_TITLE,
    lines: [
      {
        label: '명함 인쇄',
        detail: `${paperName} · ${size.short} · ${printLabel} · ${won(unitPrice)}/200매 × ${units}묶음`,
        amount: printCost,
        testId: 'print-cost',
      },
    ],
    total,
    optionRows: [
      { label: '지류 · 규격', value: `${paperName} · ${size.short}` },
      { label: '인쇄 면 · 도수', value: printLabel },
      { label: '수량 · 단가', value: `${qty}매 · ${won(unitPrice)}/200매` },
      { label: '출고', value: CARD_PROOF.leadLabel },
    ],
    extras: [
      ...(options.text.trim() ? [{ label: '명함 문구', value: options.text.trim() }] : []),
      ...(infoLine ? [{ label: '명함 정보', value: infoLine }] : []),
    ],
    shipping: {
      deliveryLabel: '배송비 (인쇄소 직배송)',
      deliveryFee: fees.shippingFee,
      packagingLabel: '포장재비',
      packagingFee: fees.packagingFee,
      total: fees.total,
      chip: `배송비 ${won(CARD_SHIPPING_FEE)}`,
      deliveryNote: '명함은 인쇄소 직배송이라 배송비 3,000원만 받습니다 (포장재비 없음) · 제주·도서산간은 별도 · 퀵은 착불',
      summaryNote: '명함은 포장재비 없이 배송비만 받습니다 · 제주·도서산간은 별도 · 퀵은 착불',
      storeNote: '방문 수령은 배송비 0원 · 택배 선택 시 3,000원 추가',
    },
    lead: {
      headline: `${CARD_PROOF.leadShort} · 시안 확인 필수`,
      body: `시안 확인 요청 → 시안 확정(OK) 후 인쇄·재단을 시작합니다. (수정 최대 ${CARD_PROOF.maxRevisions}회)`,
    },
    fileHint: `명함은 문구만 남겨 주셔도 시안을 만들어 드려요. 지금은 ${qty}매 기준입니다.`,
    notesPlaceholder: '예: 문구는 위에 적었어요. 로고 파일이 있는데 카톡으로 보내도 될까요?',
    emailHint: '명함 시안 확인 요청을 메일로도 보내 드립니다. 비워 두시면 주문 이력·연락처로 안내합니다.',
    steps: [
      '결제 완료 → 사장님 주문 목록에 표시',
      '시안 확인 요청 → 미리보기 확인 (수정 최대 2회)',
      '[시안 확정(OK)] → 인쇄·재단 → 영업일 2~3일 내 출고',
    ],
    mobileBarTitle: `총 예상 금액 · 명함 ${qty}매`,
  };

  return { record, view };
}

/** 접수증·이력 한 줄 요약 */
export function summarizeCardQuote(record: Quote): string {
  return `명함 ${cardSheetLabel(record.cardPaper)} · ${cardPrintOption(record.cardPrint).label} · ${cardSizeOption(record.cardSize).short} · ${record.cardQty}매`;
}

export { CARD_MIN_UNITS, CARD_MAX_UNITS };
