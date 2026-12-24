/**
 * 주문 정보 보관 동의 (영민님 2026-12-24)
 *
 * 실제로 지우는 것은 DB copybox_purge_due_personal_info() (schema_batch21.sql) 이고 Worker 가 매일 새벽에 부릅니다.
 * 기간을 바꾸면 두 곳과 개인정보 처리방침(components/PrivacyPolicy.tsx)을 함께 고칩니다.
 * 근거: 개인정보 보호법 제15조·제21조, 전자상거래법 제6조와 시행령 제6조
 */
export const INFO_KEEP_LABEL = '마지막 주문일부터 1년';
export const INFO_DROP_LABEL = '출고·배송 완료 14일 뒤';

/** 지우기 며칠 전에 알리는지 — DB copybox_info_notices_due() (schema_batch22.sql) 와 같은 값 */
export const INFO_NOTICE_DAYS = 30;

export const INFO_RETENTION_LABEL =
  '(선택) 다음에 편하게 주문할 수 있도록 이름·연락처·이메일·주소·주문 내역 보관에 동의합니다';

export const INFO_RETENTION_DETAIL = [
  `동의하면 ${INFO_KEEP_LABEL} 동안 보관하고 그 뒤 지웁니다. 지난 주문 보기와 다시 주문하기에만 씁니다.`,
  `동의하지 않아도 주문할 수 있고, ${INFO_DROP_LABEL} 지웁니다. 그 뒤에는 지난 주문을 다시 볼 수 없습니다.`,
  '주문번호·상품·금액·날짜는 법에 따라 이름·연락처·주소를 뺀 채 5년 보관합니다.',
  '1년이 되기 30일 전에 메일로 미리 알려 드립니다(이메일을 적으신 경우). 지워지는 날짜는 [내 주문 이력]에서도 볼 수 있습니다.',
  '동의한 뒤에도 [내 주문 이력]에서 언제든 바로 지울 수 있습니다.',
];

/** 보관에 동의한 주문이 있으면 지워지는 날 (마지막 주문일 + 1년). DB 규칙과 같습니다. */
export function infoKeepUntil(orders: { createdAt: string; infoRetentionConsent: boolean }[]): Date | null {
  if (!orders.some((order) => order.infoRetentionConsent)) return null;
  const until = new Date(Math.max(...orders.map((order) => new Date(order.createdAt).getTime())));
  until.setFullYear(until.getFullYear() + 1);
  return until;
}
