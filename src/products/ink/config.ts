/**
 * 잉크 방식 — 상품 설명·탭 문구 (이 메뉴만의 것)
 */

import type { ProductMeta } from '../types';
import type { HeroContent } from '../shared/HeroLayout';

export const INK_META: ProductMeta = {
  id: 'ink',
  route: '#/ink',
  navLabel: '잉크 방식',
  navShort: '잉크 방식',
  ticker: '잉크 방식 · 안료 잉크 컬러/흑백/혼합 · 컬러 단면 100원 · 흑백 양면 35원 · 제본 크리스탈링·와이어링',
};

export const INK_HERO: HeroContent = {
  eyebrow: '잉크 방식 · 안료(피그먼트) 잉크 · 컬러 / 흑백 / 혼합',
  titleLines: [{ lead: '컬러도 ', highlight: '선명하게', tail: ',' }, { text: '물에 번지지 않는 안료 잉크.' }],
  description:
    '안료(피그먼트) 잉크로 컬러와 흑백을 모두 뽑는 A4 출력 상품입니다. 컬러·흑백·혼합 세 가지 메뉴 중에서 고르고, 혼합은 PDF의 페이지별 색을 자동으로 판별해 컬러 쪽수와 흑백 쪽수를 나눠 계산합니다. 제본(크리스탈링·와이어링)도 함께 고를 수 있습니다.',
  chips: ['컬러 · 흑백 · 혼합', '혼합 페이지 자동 판별', '안료 잉크 · 번짐 적음', '제본 크리스탈링·와이어링'],
  steps: [
    {
      no: '01',
      title: '파일 올리기',
      body: 'PDF를 올리면 페이지 수를 자동으로 세고, 혼합은 페이지별 색까지 판별합니다.',
    },
    {
      no: '02',
      title: '색상·제본 고르기',
      body: '컬러/흑백/혼합과 단면/양면, 부수, 제본(크리스탈링·와이어링)을 고르면 금액이 바로 나옵니다.',
    },
    {
      no: '03',
      title: '접수하고 수령',
      body: '혼합은 판별된 쪽수 기준 인쇄·정산에 동의해야 접수됩니다. 영업일 1~2일 내 출고합니다.',
    },
  ],
  priceTags: [
    { label: '컬러 · 단면', value: '100원', note: '페이지당' },
    { label: '흑백 · 단면', value: '40원', note: '페이지당' },
    { label: '혼합', value: '자동', note: '쪽수별 합산' },
  ],
  accent: 'brand',
};

export const INK_QUOTE_INTRO =
  '안료 잉크로 컬러·흑백·혼합을 뽑는 A4 출력입니다. 색상과 제본을 고르면 금액이 바로 계산돼요.';

export const INK_NAME = '잉크 방식 · A4';
export const INK_ORDER_TITLE = '잉크 방식 주문 접수';
