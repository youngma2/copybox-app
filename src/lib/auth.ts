export type LoginProvider = 'kakao' | 'naver' | 'google';

/** 손님 계정의 가입 경로 — 비회원 주문도 손님 레코드(provider='guest')로 남습니다. */
export type AccountProvider = LoginProvider | 'guest';

export const PROVIDER_LABEL: Record<AccountProvider, string> = {
  kakao: '카카오',
  naver: '네이버',
  google: '구글',
  guest: '비회원',
};

/** 화면에서 부르는 말 — 로그인 업체가 이름을 주지 않았으면 이름 대신 로그인한 곳으로 부릅니다. */
export function customerCalled(customer: { name: string; provider: AccountProvider }): string {
  return customer.name ? `${customer.name}님` : `${PROVIDER_LABEL[customer.provider]} 로그인 손님`;
}

/** 시안 예시 주문([예시 넣기])의 손님 */
export const DEMO_USER_NAME = '홍길동';
export const DEMO_USER_PHONE = '010-0000-0000';
