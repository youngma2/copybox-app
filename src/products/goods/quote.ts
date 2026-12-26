/**
 * 봉투·전단지 자동 견적 — 금액은 config/goods.ts 의 표에서만 가져옵니다.
 * 배송 = 인쇄소에서 바로 보내는 택배 (방문 수령 없음, 포장비 없음)
 */
import { won, isoDate } from '../../lib/format';
import { CARD_FAR_NOTE, cardDueShipDate } from '../../config/delivery';
import {
  GOODS_LEAD,
  GOODS_NAME,
  envelopeInk,
  envelopePaper,
  envelopeSize,
  flyerPaper,
  flyerSize,
  goodsLeadLabel,
  goodsPrice,
  goodsSpecText,
  goodsTextRows,
  type GoodsSpec,
  type GoodsText,
} from '../../config/goods';
import { makeQuote, type Quote } from '../../lib/quote';
import type { QuoteView } from '../types';

export interface GoodsQuote {
  record: Quote;
  view: QuoteView;
}

const EMPTY = { industry: '', headline: '', body: '', company: '', phone: '', address: '', extra: '' };

/** 주문에 보낼 내용 — 완성된 파일로 만들 때는 적어 둔 글자를 보내지 않습니다 (전단지 업종만 남김) */
export function orderedText(text: GoodsText): GoodsText {
  if (text.make === 'file') return { ...text, ...EMPTY, industry: text.industry.trim() };
  return Object.fromEntries(Object.entries(text).map(([key, value]) => [key, value.trim()])) as unknown as GoodsText;
}

export function calculateGoodsQuote(spec: GoodsSpec, text: GoodsText, now: Date = new Date()): GoodsQuote {
  const kind = spec.type;
  const name = GOODS_NAME[kind];
  const found = goodsPrice(spec);
  if (!found) throw new Error('고른 종류와 수량을 다시 확인해 주세요.');
  const { price, fill, shipping } = found;
  const total = price + shipping;
  const lead = goodsLeadLabel(kind);
  const goodsText = orderedText(text);
  const qty = `${spec.qty.toLocaleString('ko-KR')}장`;
  const title = kind === 'envelope' ? envelopeSize(spec.size).name : `전단지 ${flyerSize(spec.size).name}`;

  const record = makeQuote({
    product: kind,
    color: 'color',
    sides: spec.type === 'flyer' ? spec.sides : 'single',
    goods: spec,
    goodsText,
    unitPrice: price,
    printCost: price,
    shippingFee: shipping,
    shippingCost: shipping,
    total,
    dueDate: isoDate(cardDueShipDate(now, GOODS_LEAD[kind].days)),
    leadLabel: lead,
  });

  const size = spec.type === 'envelope' ? envelopeSize(spec.size) : flyerSize(spec.size);
  const view: QuoteView = {
    product: kind,
    productName: name,
    orderTitle: `${name} 주문 접수`,
    lines: [
      { label: `${title} 인쇄`, detail: goodsSpecText(spec), amount: price - fill, testId: 'print-cost' },
      ...(fill ? [{ label: '바탕 색으로 채우기', detail: '수량과 상관없이 한 번', amount: fill, testId: 'fill-cost' }] : []),
    ],
    total,
    optionRows: [
      { label: '크기', value: `${size.name} ${size.widthMm}×${size.heightMm}mm` },
      { label: '종이', value: spec.type === 'envelope' ? envelopePaper(spec.paper).stock : flyerPaper(spec.paper).stock },
      spec.type === 'envelope'
        ? { label: '인쇄 색', value: envelopeInk(spec.ink).name }
        : { label: '인쇄 면', value: spec.sides === 'double' ? '양면' : '한 면' },
      { label: '수량', value: qty },
      { label: '출고', value: lead },
    ],
    extras: goodsTextRows(kind, goodsText),
    shipping: {
      deliveryLabel: '배송비 (택배)',
      deliveryFee: shipping,
      packagingLabel: '포장비',
      packagingFee: 0,
      total: shipping,
      chip: `택배 배송비 ${won(shipping)}`,
      deliveryNote: `포장비 없이 배송비 ${won(shipping)}만 받아요. ${CARD_FAR_NOTE}`,
      summaryNote: `포장비는 없어요. ${CARD_FAR_NOTE}`,
      storeNote: `${name}는 택배로만 보내 드려요.`,
    },
    pickupOptions: ['delivery'],
    lead: {
      headline: lead,
      body: '시안을 보내 드리면 확인하고 [시안 확정(OK)]을 눌러 주세요. 그 뒤에 인쇄를 시작해요.',
    },
    fileHint: text.make === 'file' ? '완성된 파일을 올려 주세요.' : '고르신 디자인으로 시안을 만들어 보내 드려요.',
    hasColor: true,
    sharedRun: true,
    notesPlaceholder: kind === 'envelope' ? '예: 로고를 조금 크게 넣어 주세요' : '예: 전화번호를 가장 크게 넣어 주세요',
    emailHint: '주문 접수·시안 확인·문의 답글을 이 메일로 알려 드립니다.',
    steps: ['결제가 끝나면 시안을 준비해요', '시안을 보고 고칠 곳을 알려 주세요 (2번까지)', `[시안 확정(OK)] 뒤 영업일 ${GOODS_LEAD[kind].text} 안에 출고해요`],
    mobileBarTitle: `${title} ${qty} · 배송비 포함`,
  };
  return { record, view };
}
