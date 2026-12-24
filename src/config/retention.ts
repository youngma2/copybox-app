/**
 * 주문 정보 보관 동의 (영민님 2026-12-24)
 *
 * 재주문용으로 보관한 파일·시안도 같은 날 함께 지웁니다.
 * 실제로 지우는 것은 DB copybox_purge_due_personal_info() (schema_batch33.sql) 이고 Worker 가 매일 새벽에 부릅니다.
 * 기간을 바꾸면 두 곳과 주문서 동의(config/consents.ts)와 개인정보 처리방침(components/PrivacyPolicy.tsx)을 함께 고칩니다.
 * 근거: 개인정보 보호법 제15조·제21조, 전자상거래법 제6조와 시행령 제6조
 */
export const INFO_KEEP_YEARS = 3;
export const INFO_KEEP_LABEL = `마지막 주문일부터 ${INFO_KEEP_YEARS}년`;
/** 동의하지 않은 주문의 정보·파일·완성 사진. 불량을 알릴 수 있는 3개월보다 길게 둡니다 (12-25 영민님) */
export const INFO_DROP_MONTHS = 4;
export const INFO_DROP_LABEL = `출고·배송 완료 ${INFO_DROP_MONTHS}개월 뒤`;

/** 법으로 남기는 거래 기록 — 이름·연락처·주소는 지울 때 trade_records 로 옮겨 따로 둡니다 */
export const LAW_KEEP_TEXT = '거래 기록(이름·연락처·주소, 주문번호·상품·금액·날짜)은 전자상거래법에 따라 다른 정보와 나눠 5년 보관';

/** 지우기 며칠 전에 알리는지 — DB copybox_info_notices_due() (schema_batch33.sql) 와 같은 값 */
export const INFO_NOTICE_DAYS = 30;

/** 보관에 동의한 주문이 있으면 지워지는 날 (마지막 주문일 + 3년). DB 규칙과 같습니다. */
export function infoKeepUntil(orders: { createdAt: string; infoRetentionConsent: boolean }[]): Date | null {
  if (!orders.some((order) => order.infoRetentionConsent)) return null;
  const until = new Date(Math.max(...orders.map((order) => new Date(order.createdAt).getTime())));
  until.setFullYear(until.getFullYear() + INFO_KEEP_YEARS);
  return until;
}
