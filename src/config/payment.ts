/**
 * 토스페이먼츠 결제창 설정 (설정·규칙층)
 *
 * 카드번호는 토스 결제창에서만 입력합니다. 카드 입력칸을 직접 만들지 마세요.
 * 시크릿 키(test_sk_·live_sk_)는 이 파일이나 VITE_ 환경변수에 넣지 마세요. 공개 사이트에 그대로 노출됩니다.
 */

/** 토스 개발자 문서에 공개된 시험용 클라이언트 키 — 결제창은 뜨지만 돈은 나가지 않습니다. */
const DOCS_TEST_CLIENT_KEY = 'test_ck_D5GePWvyJnrK0W0k6q8gLzN97Eoq';

/** 가맹 계약 뒤에는 상점관리자의 클라이언트 키를 VITE_TOSS_CLIENT_KEY 로 넣습니다. */
export const TOSS_CLIENT_KEY: string = import.meta.env.VITE_TOSS_CLIENT_KEY || DOCS_TEST_CLIENT_KEY;

export const PAYMENT_TEST_MODE = TOSS_CLIENT_KEY.startsWith('test_');

export const PAYMENT_WINDOW_NOTE = PAYMENT_TEST_MODE
  ? '지금은 시험 결제 기간이라 결제창에서 끝까지 진행해도 돈이 나가지 않고, 실제 제작·발송도 하지 않습니다.'
  : '카드번호는 토스페이먼츠 결제창에서만 입력하며, 카피박스는 받거나 저장하지 않습니다.';
