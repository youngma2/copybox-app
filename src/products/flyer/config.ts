/** 전단지 — 상품 설명·탭 문구 (이 메뉴만의 것) */
import { FLYER_PAPERS, FLYER_PRICE, GOODS_LEAD, type FlyerSpec } from '../../config/goods';
import { won } from '../../lib/format';
import type { HeroContent } from '../shared/HeroLayout';
import type { OrderStep } from '../shared/OrderSteps';
import type { ProductMeta } from '../types';

export const FLYER_META: ProductMeta = {
  id: 'flyer',
  route: '#/flyer',
  navLabel: '전단지',
  navShort: '전단지',
  ticker: `A5 전단지 4,000장 ${won(FLYER_PRICE.art90.single[0])}부터 · A5 · A4 · 한 면/양면 컬러`,
};

export const DEFAULT_FLYER: FlyerSpec = { type: 'flyer', size: 'a5', paper: 'art90', sides: 'single', qty: 4000, reportAck: false };

export const FLYER_STEPS: OrderStep[] = [
  { short: '크기·수량', title: '전단지 크기와 수량을 골라 주세요' },
  { short: '넣을 내용', title: '전단지에 넣을 내용을 적어 주세요' },
  { short: '디자인', title: '마음에 드는 디자인을 골라 주세요' },
  { short: '금액', title: '금액을 확인해 주세요' },
  { short: '주문', title: '주문 정보를 적어 주세요' },
];

export const FLYER_HERO: HeroContent = {
  eyebrow: 'A5 · A4 전단지',
  titleLines: [{ lead: '가게 소식을 ', highlight: '한 장에', tail: '' }, { text: '담아 알려요.' }],
  description: '큰 제목과 알릴 내용을 적으면 디자인에 바로 들어가요. 사진도 넣을 수 있고, 만들어 둔 파일이 있으면 그대로 인쇄해요.',
  chips: ['A5 4,000장 · A4 2,000장부터', '종이 3가지', '한 면 · 양면 컬러', `시안 확정 뒤 영업일 ${GOODS_LEAD.flyer.text} 출고`],
  steps: [
    { no: '01', title: '크기와 종이 고르기', body: '나눠 주는 전단지는 A5가 많이 쓰여요.' },
    { no: '02', title: '글자 적고 디자인 고르기', body: '적은 글자가 들어간 모습을 보면서 골라요.' },
    { no: '03', title: '시안 확인 후 인쇄', body: '시안을 확인하신 뒤에 인쇄를 시작해요.' },
  ],
  priceTags: FLYER_PAPERS.map((paper) => ({ label: paper.stock, value: won(FLYER_PRICE[paper.id].single[0]), note: 'A5 4,000장 한 면' })),
  accent: 'sun',
};

export const FLYER_INTRO = '크기와 종이, 수량을 고르면 금액이 바로 나와요. 시안을 확인하신 뒤에 인쇄해요.';
