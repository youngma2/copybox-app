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
  ticker: '명함 200매 15,000원~ 오픈 특가 · 지류 5종 · 단면/양면 컬러 · 택배 배송 3,000원',
};

export const CARD_HERO: HeroContent = {
  eyebrow: '명함 · 90 × 50 / 86 × 52 mm',
  titleLines: [{ lead: '명함은 ', highlight: '문구만', tail: ' 적으면,' }, { text: 'AI가 시안을 만들어요.' }],
  description:
    '디자인 파일이 없어도 괜찮습니다. 넣고 싶은 문구와 업종·브랜드 설명, 원하는 분위기만 남겨 주시면 전문 인쇄소에서 쓰는 대표 2규격(90×50 표준 · 86×52 카드형)에 맞춰 AI가 시안을 여러 장 만듭니다. 배경·색·글자 자리를 직접 정해서 적으셔도 됩니다. 영문명이 필요하면 ‘영문명 입력’을 체크해 함께 적어 주세요. 지류와 단면·양면 컬러, 수량을 고르는 즉시 금액이 계산됩니다. 시안을 확인해 확정해 주신 뒤에 인쇄를 시작합니다.',
  chips: [
    '200매 15,000원~ 오픈 특가',
    '규격 2종 · 90×50 / 86×52',
    '단면 컬러 / 양면 컬러',
    '시안 확정 후 영업일 2~3일 출고',
  ],
  steps: [
    {
      no: '01',
      title: '문구·정보 남기기',
      body: '디자인 파일이 있으면 올리고, 없으면 업종·브랜드 설명·원하는 분위기와 문구를 적어 주세요.',
    },
    {
      no: '02',
      title: '규격·지류·면도수 고르기',
      body: '90×50(표준) 또는 86×52(카드형), 지류 5종과 단면 컬러·양면 컬러를 고르면 금액이 바로 나옵니다.',
    },
    {
      no: '03',
      title: '시안 확인 후 인쇄',
      body: '시안 확인 요청 → 고객 [시안 확정(OK)] 후 인쇄·재단합니다. 확정 후 영업일 2~3일 내 출고됩니다.',
    },
  ],
  priceTags: [
    { label: '스노우지 · 단면 컬러', value: '15,000원', note: '200매 기준' },
    { label: '스노우지 · 양면 컬러', value: '21,000원', note: '200매 기준' },
    { label: '출고', value: '2~3일', note: '시안 확정 후' },
  ],
  accent: 'sun',
};

export const CARD_QUOTE_INTRO =
  '규격과 지류, 단면·양면 컬러를 고르면 금액이 바로 계산됩니다. 디자인 파일이 없으면 문구만 적어 주세요. 시안 확인·확정 후 인쇄를 시작합니다.';

export const CARD_NAME = '명함';
export const CARD_ORDER_TITLE = '명함 주문 접수';
