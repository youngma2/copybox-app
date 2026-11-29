/**
 * 무한잉크 출력 — 상품 설명·탭 문구 (이 메뉴만의 것)
 */

import type { ProductMeta } from '../types';
import type { HeroContent } from '../shared/HeroLayout';

export const INK_META: ProductMeta = {
  id: 'ink',
  route: '#/ink',
  navLabel: '무한잉크 출력',
  navShort: '무한잉크',
  ticker: '무한잉크 출력 · 안료 잉크 컬러/흑백 · 컬러 단면 100원 · 영업일 1~2일 출고',
};

export const INK_HERO: HeroContent = {
  eyebrow: '무한잉크 출력 · 안료(피그먼트) 잉크',
  titleLines: [{ lead: '컬러도 ', highlight: '선명하게', tail: ',' }, { text: '물에 번지지 않는 안료 잉크.' }],
  description:
    '안료(피그먼트) 잉크로 컬러와 흑백을 모두 뽑는 A4 출력 상품입니다. 색소가 종이 표면에 앉아 물·형광펜에 번지지 않고, 사진·도표가 섞인 문서도 색이 맑게 올라옵니다. 페이지 수를 넣으면 바로 금액이 계산됩니다.',
  chips: ['컬러 · 흑백 모두', '안료 잉크 · 번짐 적음', '내수성 · 보존성', '컬러 단면 100원'],
  steps: [
    {
      no: '01',
      title: '파일 올리기',
      body: 'PDF·이미지 파일을 올리면 페이지 수를 자동으로 세어 드립니다.',
    },
    {
      no: '02',
      title: '컬러 · 흑백 고르기',
      body: '컬러/흑백과 단면/양면, 페이지 수·부수를 고르면 금액이 바로 나옵니다.',
    },
    {
      no: '03',
      title: '접수하고 수령',
      body: '연락처만 남기면 접수 끝. 영업일 1~2일 내 출고합니다.',
    },
  ],
  priceTags: [
    { label: '컬러 · 단면', value: '100원', note: '페이지당' },
    { label: '컬러 · 양면', value: '90원', note: '페이지당' },
    { label: '흑백 · 단면', value: '40원', note: '페이지당' },
  ],
  accent: 'brand',
};

export const INK_QUOTE_INTRO =
  '안료 잉크로 컬러·흑백을 뽑는 A4 출력입니다. 페이지 수와 옵션을 고르면 금액이 바로 계산돼요.';

export const INK_NAME = '무한잉크 출력 · A4';
export const INK_ORDER_TITLE = '무한잉크 출력 주문 접수';
