/**
 * 명함 — 상품 설명·탭 문구 (이 메뉴만의 것)
 */

import type { ProductMeta } from '../types';
import type { HeroContent } from '../shared/HeroLayout';

export const CARD_META: ProductMeta = {
  id: 'card',
  route: '#/card',
  navLabel: '명함',
  navShort: '명함',
  ticker: '명함 200매 15,000원~ 오픈 특가 · 지류 5종 · 90×50 / 86×52 두 규격 · 시안 확정 후 영업일 2~3일 출고',
};

export const CARD_HERO: HeroContent = {
  eyebrow: '명함 · 90 × 50 / 86 × 52 mm',
  titleLines: [{ lead: '명함은 ', highlight: '문구만', tail: ' 주셔도,' }, { text: '시안부터 만들어 드립니다.' }],
  description:
    '디자인 파일이 없어도 괜찮습니다. 넣고 싶은 문구만 남겨 주시면 성원애드피아 대표 2규격(90×50 표준 · 86×52 카드형) 중에 시안을 잡아 드리고, 지류와 인쇄 면·도수, 수량을 고르는 즉시 금액이 계산됩니다. 시안을 확인해 확정해 주신 뒤에 인쇄를 시작합니다.',
  chips: [
    '200매 15,000원~ 오픈 특가',
    '규격 2종 · 90×50 / 86×52',
    '지류 5종 · 평량·질감 안내',
    '시안 확정 후 영업일 2~3일 출고',
  ],
  steps: [
    {
      no: '01',
      title: '문구·디자인 올리기',
      body: '디자인 파일이 있으면 올리고, 없으면 명함에 넣을 정보와 문구만 적어 주세요.',
    },
    {
      no: '02',
      title: '규격·지류·면도수 고르기',
      body: '90×50(표준) 또는 86×52(카드형), 지류 5종과 단면·양면, 흑백·컬러를 고르면 금액이 바로 나옵니다.',
    },
    {
      no: '03',
      title: '시안 확인 후 인쇄',
      body: '시안 확인 요청 → 고객 [시안 확정(OK)] 후 인쇄·재단합니다. 확정 후 영업일 2~3일 내 출고됩니다.',
    },
  ],
  priceTags: [
    { label: '스노우지 · 단면 컬러', value: '15,000원', note: '200매 기준' },
    { label: '스노우지 · 단면 흑백', value: '11,000원', note: '200매 기준' },
    { label: '출고', value: '2~3일', note: '시안 확정 후' },
  ],
  accent: 'sun',
};

export const CARD_QUOTE_INTRO =
  '규격과 지류, 인쇄 면·도수를 고르면 금액이 바로 계산됩니다. 디자인 파일이 없으면 문구만 적어 주세요. 시안 확인·확정 후 인쇄를 시작합니다.';

export const CARD_NAME = '명함';
export const CARD_ORDER_TITLE = '명함 주문 접수';
