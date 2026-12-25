/**
 * 명함 자동 견적 계산기 (이 메뉴 전용)
 *
 * 판매가 = 용지 기준가(단면 4도) + 인쇄 면 차액 (200매 1묶음)
 * 인쇄 = 단면 컬러 / 양면 컬러 두 가지만
 * 규격 = 90×50mm(표준) / 86×52mm(카드형) — 규격에 따른 추가 금액 없음
 * 배송 = 택배 배송 3,000원 (포장재비 없음 · 방문 수령 없음)
 * 출고 = 시안 확정 후 영업일 2~3일 (알뜰 출고 할인 없음)
 */

import { won, isoDate } from '../../lib/format';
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
  cardFileUseLabel,
  CARD_PHOTO_BASE_LABEL,
  type CardInfo,
  type CardFileUse,
  type CardPaper,
  type CardPrintMode,
  type CardSize,
} from '../../config/business-card';
import { CARD_FAR_NOTE, CARD_SHIPPING_FEE, cardDueShipDate, shippingFeesFor } from '../../config/delivery';
import { makeQuote, type Quote } from '../../lib/quote';
import { AI_PROOF, AI_PROOF_MODE_LABEL, EXTRA_CONTACT_LABEL, cleanExtraContacts } from '../../config/ai-proof';
import { cardBackLabel } from '../../config/card-back';
import { licenseText, type CardLicense } from '../../config/license';
import type { CardDesign } from '../../lib/card-design';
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
  /** '영문명 입력' 체크 — 켜면 영문명·영문 직함을 함께 받습니다. */
  english: boolean;
}

export const DEFAULT_CARD_OPTIONS: CardOptions = {
  paper: 'snow250',
  size: 'standard',
  print: 'single4',
  units: 1,
  text: '',
  info: EMPTY_CARD_INFO,
  english: false,
};

export interface CardQuote {
  record: Quote;
  view: QuoteView;
}

/**
 * 화면에서 고른 방식에 필요한 값만 남깁니다 — 방식을 바꿔도 적어 둔 글자는 화면에 그대로 두고, 주문에는 쓰는 것만 보냅니다.
 * fileUse: 완성된 파일을 올렸을 때만 / hasPhoto: 지금 쓰는 명함 사진을 올렸을 때만
 * license: 등록번호가 필요한 업종일 때만
 * design: 편집 화면에서 직접 꾸밀 때 (아직 안 꾸몄으면 null, 다른 방식이면 undefined)
 */
export function cardOrderOptions(options: CardOptions, fileUse: CardFileUse | null, hasPhoto: boolean, design?: CardDesign | null, license?: CardLicense): CardOptions {
  if (design !== undefined) {
    const { name, title, company, englishName, phone, email, address, extraContacts } = options.info;
    const kept: CardInfo = { ...EMPTY_CARD_INFO, name, title, company, englishName, phone, email, address, extraContacts, license };
    return { ...options, text: '', info: { ...kept, industry: design?.made === 'template' ? options.info.industry : '', proofSource: 'designer', fileUse: 'print', design: design ?? undefined } };
  }
  const info: CardInfo = { ...options.info, license, make: undefined, fileUse: fileUse ?? undefined, photoBase: hasPhoto ? options.info.photoBase ?? 'unknown' : undefined };
  if (fileUse === 'print') {
    return { ...options, text: '', english: false, info: { ...EMPTY_CARD_INFO, proofSource: 'designer', fileUse, license } };
  }
  if (fileUse === 'edit') return { ...options, info: { ...info, industry: '', brandDescription: '', mood: '', manualRequest: undefined } };
  return { ...options, info };
}

function cardInfoLine(info: CardInfo, english: boolean): string {
  const head = [info.name, info.title, info.company].filter(Boolean).join(' · ');
  const englishLine = english && info.englishName.trim() ? `영문 ${info.englishName.trim()}` : '';
  const extra = (info.extraContacts ?? []).map((row) => `${EXTRA_CONTACT_LABEL[row.kind]} ${row.value}`);
  const tail = [info.phone, ...extra, info.email, info.address, licenseText(info.license)].filter(Boolean).join(' · ');
  return [head, englishLine, tail].filter(Boolean).join(' · ');
}

export function calculateCardQuote(options: CardOptions, now: Date = new Date()): CardQuote {
  const units = cardUnits(options.units);
  const unitPrice = cardUnitPrice(options.paper, options.print);
  const printCost = unitPrice * units;
  const qty = units * CARD_SHEETS_PER_UNIT;
  const fees = shippingFeesFor('card', 'delivery');
  const due = cardDueShipDate(now, CARD_PROOF.leadBusinessDays);
  const total = printCost + fees.total;
  const baseInfo: CardInfo = options.english ? options.info : { ...options.info, englishName: '' };
  // 시안 방식 — 글로 적은 요청은 그 방법을 골랐을 때만 보냅니다.
  const proofSource = AI_PROOF.enabled ? baseInfo.proofSource ?? AI_PROOF.defaultSource : 'designer';
  const aiMode = baseInfo.aiMode ?? 'auto';
  const info: CardInfo = {
    ...baseInfo,
    proofSource,
    aiMode: proofSource === 'ai' ? aiMode : undefined,
    manualRequest: proofSource === 'ai' && aiMode === 'manual' ? baseInfo.manualRequest?.trim() || undefined : undefined,
    extraContacts: cleanExtraContacts(baseInfo.extraContacts),
    backDesign: proofSource === 'ai' && options.print === 'double4' ? baseInfo.backDesign : undefined,
  };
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
    cardInfo: info,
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
    pickup: 'delivery',
    pickupPackaging: 'none',
    deliverySpeed: 'normal',
    total,
    sheetsPerCopy: CARD_SHEETS_PER_UNIT,
    dueDate: isoDate(due),
    leadLabel: CARD_PROOF.leadLabel,
  });

  const infoLine = cardInfoLine(info, options.english);
  const mood = options.info.mood.trim();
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
      { label: '용지 · 규격', value: `${paperName} · ${size.short}` },
      { label: '인쇄 면', value: printLabel },
      { label: '수량 · 단가', value: `${qty}매 · ${won(unitPrice)}/200매` },
      { label: '출고', value: CARD_PROOF.leadLabel },
    ],
    extras: [
      ...(options.text.trim() ? [{ label: '명함 문구', value: options.text.trim() }] : []),
      ...(infoLine ? [{ label: '명함 정보', value: infoLine }] : []),
      ...(options.english && info.englishName.trim() ? [{ label: '영문명', value: info.englishName.trim() }] : []),
      ...(options.info.industry.trim() ? [{ label: '업종', value: options.info.industry.trim() }] : []),
      ...(options.info.brandDescription.trim()
        ? [{ label: '회사/브랜드 설명', value: options.info.brandDescription.trim() }]
        : []),
      ...(mood ? [{ label: '원하는 명함 분위기', value: mood }] : []),
      {
        label: '시안 방식',
        value:
          info.fileUse
            ? cardFileUseLabel(info) ?? ''
            : info.proofSource === 'ai'
            ? `${AI_PROOF_MODE_LABEL[info.aiMode ?? 'auto']} (주문당 시안 ${AI_PROOF.credits}회)`
            : '매장 등록 시안 (수정 2회)',
      },
      ...(info.backDesign ? [{ label: '뒷면', value: `추천 뒷면 · ${cardBackLabel(info.backDesign)}` }] : []),
      ...(info.manualRequest ? [{ label: '시안 요청', value: info.manualRequest }] : []),
      ...(info.photoBase ? [{ label: '명함 사진 바탕', value: CARD_PHOTO_BASE_LABEL[info.photoBase] }] : []),
    ],
    shipping: {
      deliveryLabel: '배송비 (택배 배송)',
      deliveryFee: fees.shippingFee,
      packagingLabel: '포장재비',
      packagingFee: fees.packagingFee,
      total: fees.total,
      chip: `택배 배송비 ${won(CARD_SHIPPING_FEE)}`,
      deliveryNote: `명함은 택배 배송이라 배송비 3,000원만 받습니다 (포장재비 없음) · 퀵은 착불. ${CARD_FAR_NOTE}`,
      summaryNote: `명함은 포장재비 없이 배송비만 받습니다 · 퀵은 착불. ${CARD_FAR_NOTE}`,
      storeNote: '명함은 택배 배송만 가능합니다 (방문 수령 없음)',
    },
    pickupOptions: ['delivery'],
    lead: {
      headline: `${CARD_PROOF.leadShort} · 시안 확인 필수`,
      body: `시안 확인 요청 → 시안 확정(OK) 후 인쇄·재단을 시작합니다.${proofSource === 'ai' ? ` (시안 총 ${AI_PROOF.credits}번)` : ''}`,
    },
    // 시안을 만드는 주문은 로고 칸에서 색 차이를 이미 알려 줍니다.
    hasColor: info.fileUse !== undefined,
    fileHint: info.design ? `${cardFileUseLabel(info)}으로 인쇄해요. ${qty}매 기준입니다.` : `명함은 문구만 적으면 AI가 시안을 만들어요. 지금은 ${qty}매 기준입니다.`,
    notesPlaceholder: '예: 로고는 왼쪽 위에 작게 넣어 주세요 / 뒷면은 비워 주세요',
    emailHint: '주문 접수·시안 확인·문의 답글을 이 메일로 알려 드립니다.',
    steps: [
      '결제 완료 → 사장님 주문 목록에 표시',
      proofSource === 'ai' ? `시안 확인 요청 → 마음에 드는 시안 고르기 (총 ${AI_PROOF.credits}번까지 받기)` : info.design ? '만든 그대로인지 시안 확인하기' : '올린 파일로 만든 시안 확인하기',
      '[시안 확정(OK)] → 인쇄·재단 → 영업일 2~3일 내 출고',
    ],
    mobileBarTitle: `총 예상 금액 · 명함 ${qty}매`,
  };

  return { record, view };
}

export { CARD_MIN_UNITS, CARD_MAX_UNITS };
