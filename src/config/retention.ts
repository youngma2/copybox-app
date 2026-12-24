/**
 * 주문 정보 보관 동의 (영민님 2026-12-24)
 *
 * 재주문용으로 [보관]한 파일·시안도 같은 날 함께 지웁니다.
 * 실제로 지우는 것은 DB copybox_purge_due_personal_info() (schema_batch25.sql) 이고 Worker 가 매일 새벽에 부릅니다.
 * 기간을 바꾸면 두 곳과 주문서 동의(config/consents.ts)와 개인정보 처리방침(components/PrivacyPolicy.tsx)을 함께 고칩니다.
 * 근거: 개인정보 보호법 제15조·제21조, 전자상거래법 제6조와 시행령 제6조
 */
export const INFO_KEEP_LABEL = '마지막 주문일부터 1년';
export const INFO_DROP_LABEL = '출고·배송 완료 14일 뒤';

/** 지우기 며칠 전에 알리는지 — DB copybox_info_notices_due() (schema_batch22.sql) 와 같은 값 */
export const INFO_NOTICE_DAYS = 30;

/** 보관에 동의한 주문이 있으면 지워지는 날 (마지막 주문일 + 1년). DB 규칙과 같습니다. */
export function infoKeepUntil(orders: { createdAt: string; infoRetentionConsent: boolean }[]): Date | null {
  if (!orders.some((order) => order.infoRetentionConsent)) return null;
  const until = new Date(Math.max(...orders.map((order) => new Date(order.createdAt).getTime())));
  until.setFullYear(until.getFullYear() + 1);
  return until;
}
