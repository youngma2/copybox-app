/**
 * "찾으러 오세요" 문자 (NHN Cloud) 설정 — 화면과 Worker(worker/src/sms.ts)가 같이 씁니다.
 *  - 보내는 번호는 매장 팩스 번호라 답장도 전화도 받지 못합니다(영민님 2026-12-25). 문자 끝에 꼭 알립니다.
 *  - 링크와 안내 문구가 들어가 단문(90바이트)을 늘 넘으므로 긴 문자(LMS)로만 보냅니다.
 *  - 켜는 곳은 Worker 의 READY_SMS 입니다. 열쇠는 Worker 비밀값에만 넣고 여기에는 적지 않습니다.
 */
export const SMS = {
  sender: '031-975-2782',
  title: '[카피박스] 완성 안내',
  /** 긴 문자 한 통에 들어가는 크기 */
  maxBytes: 2000,
  /** 요금 어림 — NHN Cloud 요금표가 바뀌면 고칩니다. */
  priceLabel: '한 통 약 30원(부가세 별도)',
  notice: '이 번호는 발신 전용이라 전화와 답장을 받을 수 없어요. 문의는 위 주문 화면에 남겨 주세요.',
} as const;

/** 문자 크기 — 통신사 기준(EUC-KR)으로 한글은 2바이트, 영문·숫자는 1바이트 */
export function smsBytes(text: string): number {
  return [...text].reduce((sum, char) => sum + (char.charCodeAt(0) < 0x80 ? 1 : 2), 0);
}

/** 보낼 수 없는 문구면 이유를, 괜찮으면 null 을 돌려줍니다. */
export function smsTextProblem(text: string): string | null {
  if (!text.trimEnd().endsWith(SMS.notice)) return '발신 전용 안내가 빠진 문구는 보낼 수 없어요.';
  if (/\p{Extended_Pictographic}/u.test(text)) return '그림 문자(이모지)는 문자에서 깨져요. 빼고 적어 주세요.';
  if (smsBytes(text) > SMS.maxBytes) return `문구가 너무 길어요. ${SMS.maxBytes.toLocaleString('ko-KR')}바이트까지 보낼 수 있어요.`;
  return null;
}
