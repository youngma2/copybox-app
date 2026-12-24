/**
 * 안료 잉크 — 상품 설명·탭 문구 (이 메뉴만의 것)
 */

import type { ProductMeta } from '../types';
import type { HeroContent } from '../shared/HeroLayout';

export const INK_META: ProductMeta = {
  id: 'ink',
  route: '#/ink',
  navLabel: '안료 잉크',
  navShort: '안료 잉크',
  navSub: '컬러 출력',
  ticker: '안료 잉크 컬러 출력 · 단면 100원 · 양면 90원 · 제본 크리스탈링·와이어링',
};

export const INK_HERO: HeroContent = {
  eyebrow: 'A4 컬러 출력',
  titleLines: [{ lead: '컬러도 ', highlight: '선명하게', tail: ',' }, { text: '물에 잘 번지지 않는 안료 잉크.' }],
  description:
    'A4 문서를 컬러로 출력해요. 흑백 쪽이 섞인 PDF는 [혼합]을 고르시면 흑백 쪽은 흑백 값으로 계산하고, 제본도 함께 해 드려요.',
  chips: ['컬러 · 혼합', '섞인 쪽은 자동으로 계산', '일반 A4 용지', '제본 크리스탈링·와이어링'],
  steps: [
    {
      no: '01',
      title: '파일 올리기',
      body: 'PDF를 올리면 쪽수를 자동으로 세고, [혼합]은 컬러 쪽과 흑백 쪽도 나눠 세요.',
    },
    {
      no: '02',
      title: '색상·제본 고르기',
      body: '컬러/혼합과 단면/양면, 부수, 제본(크리스탈링·와이어링)을 골라 주세요.',
    },
    {
      no: '03',
      title: '접수하고 수령',
      body: '연락처와 받을 방법만 남기면 끝나요. 영업일 1~2일 안에 출고해요.',
    },
  ],
  priceTags: [
    { label: '컬러 · 단면', value: '100원', note: '페이지당' },
    { label: '컬러 · 양면', value: '90원', note: '페이지당' },
    { label: '섞인 흑백 쪽', value: '40원', note: '단면, 페이지당' },
  ],
  accent: 'brand',
};

export const INK_QUOTE_INTRO = '컬러 문서와 흑백이 섞인 문서를 A4로 출력해요.';

export const INK_NAME = '안료 잉크 · A4';
export const INK_ORDER_TITLE = '안료 잉크 주문 접수';
