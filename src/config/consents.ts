/**
 * 주문서 동의 문구 — 실제로 하는 일과 개인정보 처리방침(components/PrivacyPolicy.tsx)·약관(config/terms.ts)에 맞춥니다.
 * 고른 상품에 해당하는 말만 보이게 하고, 어떤 동의도 미리 체크하지 않습니다.
 * 근거: 개인정보 보호법 제15조 제2항(항목·목적·기간·거부할 권리), 전자상거래법 제17조 제2항 제6호(주문 제작 환불 제한)
 */
import type { ProductKind } from './pricing';
import { needsProof, proofProductName } from './goods';
import { INFO_DROP_LABEL, INFO_KEEP_LABEL, INFO_KEEP_YEARS, INFO_NOTICE_DAYS, LAW_KEEP_TEXT } from './retention';

export interface Consent {
  required: boolean;
  title: string;
  /** 항목 · 목적 · 기간처럼 나눠 보여 줄 줄. strong 은 굵게 (보관 기간) */
  rows: { label: string; text: string; strong?: boolean }[];
  /** 마지막 한두 줄 — 동의하지 않으면 어떻게 되는지 */
  note: string;
}

export function privacyConsent(product: ProductKind, delivery: boolean): Consent {
  const card = needsProof(product);
  return {
    required: true,
    title: '개인정보 수집·이용에 동의합니다',
    rows: [
      {
        label: '항목',
        text: `이름, 연락처, ${delivery ? '받으실 곳, ' : ''}이메일, 요청 사항, 올리신 파일${card ? `, ${proofProductName(product)}에 넣을 글자와 로고` : ', 완성 사진'}`,
      },
      {
        label: '목적',
        text: `주문 확인, ${card ? '시안 만들기, ' : ''}제작, ${delivery ? '배송, ' : ''}${card ? '시안 안내' : '완성 안내'}, 주문·문의 답글 메일, 주문 이력 보기`,
      },
      { label: '기간', text: `${INFO_DROP_LABEL} 지움. ${LAW_KEEP_TEXT}`, strong: true },
    ],
    note: '동의하지 않으실 수 있지만, 그러면 주문을 받을 수 없어요. 주민번호와 카드번호는 받지 않아요.',
  };
}

export function refundConsent(product: ProductKind): Consent {
  const card = needsProof(product);
  return {
    required: true,
    title: '주문 제작 상품의 취소·환불 제한에 동의합니다',
    rows: [
      {
        label: '제한',
        text: `주문 제작 상품이라 ${card ? '시안을 확정하고 ' : ''}매장에서 주문을 접수해 제작을 시작한 뒤에는 단순 변심으로 취소·환불할 수 없습니다.`,
        strong: true,
      },
      { label: '접수 전', text: `${card ? '시안을 확정하셨어도 ' : ''}접수하기 전에는 내 주문에서 바로 취소하고 전액 환불받으실 수 있어요.` },
      { label: '접수 뒤', text: '취소를 요청하실 수 있지만 받아들여지지 않을 수 있어요.' },
      { label: '불량', text: '카피박스 잘못이면 다시 만들어 드리거나 전액 환불해 드려요(받은 날부터 3개월, 안 날부터 30일 안).' },
      { label: '부탁', text: '받으시면 14일 안에 확인하고, 불량이나 누락이 있으면 알려 주세요. 빨리 알려 주실수록 빨리 고쳐 드려요.' },
      { label: '파일 오류', text: '손님 파일에 있던 오타나 오류로 다시 만들 때는 비용을 따로 안내해 드려요.' },
    ],
    note: '동의하지 않으시면 주문 제작을 시작할 수 없어요.',
  };
}

export const INFO_CONSENT: Consent = {
  required: false,
  title: `다음 주문을 위해 내 정보를 ${INFO_KEEP_YEARS}년 동안 보관합니다`,
  rows: [
    { label: '항목', text: '이름, 연락처, 이메일, 주소, 주문 내역' },
    { label: '목적', text: '지난 주문 보기, 다시 주문하기' },
    { label: '기간', text: `${INFO_KEEP_LABEL}. 다시 주문하시면 그날부터 다시 ${INFO_KEEP_YEARS}년`, strong: true },
  ],
  note: `지우기 ${INFO_NOTICE_DAYS}일 전에 메일로 알려 드려요. [내 주문 이력]에서 언제든 바로 지울 수 있어요. 동의하지 않으셔도 주문할 수 있고, ${INFO_DROP_LABEL} 지워요.`,
};

/** 파일은 주인을 알 수 있을 때만 보관합니다 — 위 정보 보관에 동의해야 고를 수 있습니다 (DB schema_batch25.sql·33 과 같은 규칙) */
export function fileConsent(product: ProductKind): Consent {
  const what = needsProof(product) ? '이번 주문 파일, 확정한 시안과 그 시안으로 만든 인쇄 파일' : '이번 주문 파일';
  return {
    required: false,
    title: '다시 주문할 때 쓰도록 파일도 함께 보관합니다',
    rows: [
      { label: '항목', text: what },
      { label: '목적', text: '같은 작업을 다시 주문할 때만' },
      { label: '기간', text: `${INFO_KEEP_LABEL}. 위 정보와 함께 지우고, 탈퇴하시면 바로 지움`, strong: true },
    ],
    note: `모든 파일을 보관하지는 못할 수 있어요. 언제든 요청하시면 바로 지워요. 동의하지 않으셔도 주문할 수 있고, 파일은 ${INFO_DROP_LABEL} 지워요.`,
  };
}
