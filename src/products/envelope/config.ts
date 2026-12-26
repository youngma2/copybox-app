/** 봉투 — 상품 설명·탭 문구 (이 메뉴만의 것) */
import { ENVELOPE_PRICE, ENVELOPE_SIZES, GOODS_LEAD, type EnvelopeSpec } from '../../config/goods';
import { won } from '../../lib/format';
import type { HeroContent } from '../shared/HeroLayout';
import type { OrderStep } from '../shared/OrderSteps';
import type { ProductMeta } from '../types';

export const ENVELOPE_META: ProductMeta = {
  id: 'envelope',
  route: '#/envelope',
  navLabel: '봉투',
  navShort: '봉투',
  ticker: `로고 넣은 봉투 500장 ${won(ENVELOPE_PRICE.small.white120.full[0])}부터 · 소봉투 · 중봉투 · 대봉투`,
};

export const DEFAULT_ENVELOPE: EnvelopeSpec = { type: 'envelope', size: 'small', paper: 'white120', ink: 'full', qty: 500 };

export const ENVELOPE_STEPS: OrderStep[] = [
  { short: '종류·수량', title: '봉투와 수량을 골라 주세요' },
  { short: '넣을 내용', title: '봉투에 넣을 내용을 적어 주세요' },
  { short: '디자인', title: '마음에 드는 디자인을 골라 주세요' },
  { short: '금액', title: '금액을 확인해 주세요' },
  { short: '주문', title: '주문 정보를 적어 주세요' },
];

export const ENVELOPE_HERO: HeroContent = {
  eyebrow: ENVELOPE_SIZES.map((size) => size.name).join(' · '),
  titleLines: [{ lead: '우리 회사 이름이 ', highlight: '들어간', tail: '' }, { text: '봉투를 만들어요.' }],
  description: '회사 이름과 주소를 적으면 디자인에 바로 들어가요. 로고도 넣을 수 있고, 만들어 둔 파일이 있으면 그대로 인쇄해요.',
  chips: ['500장부터', '종이 3가지', '한 색부터 컬러까지', `시안 확정 뒤 영업일 ${GOODS_LEAD.envelope.text} 출고`],
  steps: [
    { no: '01', title: '크기와 종이 고르기', body: '편지는 소봉투, A4 서류는 대봉투가 맞아요.' },
    { no: '02', title: '글자 적고 디자인 고르기', body: '적은 글자가 들어간 모습을 보면서 골라요.' },
    { no: '03', title: '시안 확인 후 인쇄', body: '시안을 확인하신 뒤에 인쇄를 시작해요.' },
  ],
  priceTags: ENVELOPE_SIZES.map((size) => ({ label: size.name, value: won(ENVELOPE_PRICE[size.id].white120.full[0]), note: '흰 봉투 500장' })),
  accent: 'sun',
};

export const ENVELOPE_INTRO = '크기와 종이, 수량을 고르면 금액이 바로 나와요. 시안을 확인하신 뒤에 인쇄해요.';
