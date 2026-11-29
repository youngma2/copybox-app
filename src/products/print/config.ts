/**
 * A4 흑백 출력 · 제본 — 상품 설명·탭 문구 (이 메뉴만의 것)
 */

import type { ProductMeta } from '../types';
import type { HeroContent } from '../shared/HeroLayout';

export const PRINT_META: ProductMeta = {
  id: 'print',
  route: '#/a4',
  navLabel: 'A4 흑백 출력',
  navShort: 'A4 흑백',
  ticker: 'A4 흑백 단면 50원 · 양면 40원 · 제본 3종 · 영업일 1~2일 출고',
};

export const PRINT_HERO: HeroContent = {
  eyebrow: 'A4 흑백 출력 · 제본',
  titleLines: [{ text: 'PDF만 올리면,' }, { lead: '견적은 ', highlight: '바로', tail: ' 나옵니다.' }],
  description:
    'A4 흑백 전용 출력입니다. 파일을 끌어다 놓으면 페이지 수를 자동으로 세고, 흑백 인쇄비와 제본비를 실시간으로 계산해 드립니다. 회원가입 없이 3초면 견적이 끝나요.',
  chips: ['A4 흑백 단면 50원', 'PDF 페이지 자동 인식', '제본 3종 · 스프링/와이어', '영업일 1~2일 출고'],
  steps: [
    {
      no: '01',
      title: '파일 올리기',
      body: 'PDF·HWP·DOCX·이미지를 끌어다 놓으면 페이지 수를 자동으로 세어요.',
    },
    {
      no: '02',
      title: '옵션 고르기',
      body: '단면/양면 · 제본 3종 · 부수를 고르면 금액이 바로 바뀝니다. 흑백 전용입니다.',
    },
    {
      no: '03',
      title: '접수하고 수령',
      body: '연락처만 남기면 접수 끝. 매장 방문 또는 택배로 받아요.',
    },
  ],
  priceTags: [
    { label: 'A4 흑백 · 단면', value: '50원', note: '페이지당' },
    { label: 'A4 흑백 · 양면', value: '40원', note: '페이지당' },
    { label: '스프링 · 와이어', value: '1,500원~', note: '1부 기준' },
  ],
  accent: 'brand',
};

/** 실시간 견적 영역 위 안내 */
export const PRINT_QUOTE_INTRO = '파일을 올리고 옵션만 고르면 금액이 바로 계산돼요. 로그인은 필요 없습니다.';

export const PRINT_NAME = 'A4 흑백 출력 · 제본';
export const PRINT_ORDER_TITLE = 'A4 흑백 출력·제본 주문 접수';
