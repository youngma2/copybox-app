/**
 * 여유 제작 특가 — 상품 설명·탭 문구 (이 메뉴만의 것)
 */

import type { ProductMeta } from '../types';
import type { HeroContent } from '../shared/HeroLayout';

export const ECO_META: ProductMeta = {
  id: 'eco',
  route: '#/eco',
  navLabel: '여유 제작 특가',
  navShort: '여유특가',
  ticker: '🌿 여유 제작 특가 · A4 흑백 인쇄비 10% 할인 · 영업일 4일 이내 출고',
};

export const ECO_HERO: HeroContent = {
  eyebrow: '여유 제작 특가 · 인쇄비 10% 할인',
  titleLines: [{ text: '급하지 않으시다면,' }, { lead: '인쇄비 ', highlight: '10%', tail: ' 할인해 드립니다.' }],
  description:
    '주문을 모아 여유 있게 작업하는 대신 A4 흑백 인쇄비를 10% 깎아 드리는 상품입니다. 영업일 4일 이내 출고(택배 접수 완료 · 방문 수령 준비 완료 기준)이고, 작업 일정이 여유로우면 더 빨리 나갈 수 있습니다.',
  chips: ['A4 흑백 인쇄비 10% 할인', '영업일 4일 이내 출고', '제본비·택배비는 그대로', '일정 여유 시 조기 출고'],
  steps: [
    {
      no: '01',
      title: '파일 올리기',
      body: 'PDF를 올리면 페이지 수를 자동으로 세어 할인 금액까지 바로 계산됩니다.',
    },
    {
      no: '02',
      title: '옵션 고르기',
      body: '단면/양면 · 제본 3종 · 부수를 고르면 인쇄비 10%가 빠진 금액이 나옵니다.',
    },
    {
      no: '03',
      title: '여유 있게 수령',
      body: '영업일 4일 이내 출고 · 매장 방문 또는 택배로 받으세요. 일정이 여유로우면 조기 출고됩니다.',
    },
  ],
  priceTags: [
    { label: 'A4 흑백 · 단면', value: '45원', note: '페이지당 · 10% 할인 후' },
    { label: 'A4 흑백 · 양면', value: '36원', note: '페이지당 · 10% 할인 후' },
    { label: '출고', value: '4일 이내', note: '영업일 기준' },
  ],
  accent: 'sun',
};

export const ECO_QUOTE_INTRO =
  '파일을 올리고 옵션만 고르면 인쇄비 10% 할인이 적용된 금액이 바로 나옵니다. 여유 제작 특가는 A4 흑백 인쇄비에만 적용돼요.';

export const ECO_NAME = '여유 제작 특가 · A4 흑백';
export const ECO_ORDER_TITLE = '여유 제작 특가 주문 접수';
