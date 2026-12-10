/**
 * 결제(입금) 안내 설정 — 초기 오픈은 계좌이체(무통장입금) + 카카오페이 송금 (수수료 0원)
 *
 * ⚠ 출시 전 사장님께 받을 값: 은행·계좌번호·예금주, 카카오페이 송금 링크.
 *   비어 있으면 결제 화면에 '(시안)' 견본이 보이고, 채우면 실제 값과 [계좌 복사]·[카카오페이로 송금] 버튼이 나옵니다.
 * 입금 확인은 사장님이 관리자 화면에서 [입금 확인 완료]를 눌러야 되고, 그 전에는 인쇄를 시작하지 않습니다.
 * 카드·간편결제는 PG(토스페이먼츠 등) 심사 후 따로 연결합니다.
 */

export const BANK_ACCOUNT = {
  /** (받을 값) 예: '농협' */
  bank: '',
  /** (받을 값) 예: '000-0000-0000-00' */
  number: '',
  /** (받을 값) 예금주 */
  holder: '',
};

/** (받을 값) 카카오페이 송금 링크 (카카오페이 앱 > 송금 > 송금코드/링크 만들기, https://qr.kakaopay.com/… 형태) */
export const KAKAOPAY_LINK = '';

export const BANK_READY = Boolean(BANK_ACCOUNT.bank && BANK_ACCOUNT.number && BANK_ACCOUNT.holder);
export const KAKAOPAY_READY = /^https:\/\//.test(KAKAOPAY_LINK);

export function bankLine(): string {
  return BANK_READY
    ? `${BANK_ACCOUNT.bank} ${BANK_ACCOUNT.number} · 예금주 ${BANK_ACCOUNT.holder}`
    : '농협 000-0000-0000-00 · 예금주 카피박스 (시안)';
}
