import { formatDateTime, todayCode } from './format';
import type { PaymentMethod } from '../config/status';

export { pickupText } from '../config/delivery';
export type { PickupMethod } from '../config/delivery';

export interface OrderFormValues {
  name: string;
  phone: string;
  /** 주문 접수·시안·문의 답글을 받을 이메일 */
  email: string;
  address: string;
  notes: string;
  agree: boolean;
  /** (명함만, 선택) 파일·시안 보관 동의 */
  retainConsent: boolean;
  /** (선택) 이름·연락처·주소·주문 내역 보관 동의 */
  infoConsent: boolean;
  paymentMethod: PaymentMethod;
  /** [필수] 주문 제작 취소·환불 제한 동의 (미리 체크 금지) */
  refundAgree: boolean;
}

/** 접수번호 — CB-YYMMDD-XXXXXX */
export function createOrderNumber(date: Date = new Date()): string {
  const random = Math.floor(Math.random() * 900000) + 100000;
  return `CB-${todayCode(date)}-${random}`;
}

/** 손님이 적은 주문번호를 접수번호 모양으로 — 'cb 261225 123456', '261225123456' 도 받습니다. */
export function orderNumberInput(raw: string): string {
  const digits = raw.replace(/[^0-9]/g, '');
  return digits.length === 12 ? `CB-${digits.slice(0, 6)}-${digits.slice(6)}` : raw.trim().toUpperCase();
}

export function formatPhone(raw: string): string {
  const digits = raw.replace(/[^0-9]/g, '').slice(0, 11);
  if (digits.startsWith('02')) {
    if (digits.length <= 2) return digits;
    if (digits.length <= 5) return `${digits.slice(0, 2)}-${digits.slice(2)}`;
    if (digits.length <= 9) return `${digits.slice(0, 2)}-${digits.slice(2, 5)}-${digits.slice(5)}`;
    return `${digits.slice(0, 2)}-${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  if (digits.length <= 3) return digits;
  if (digits.length <= 7) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
  if (digits.length === 10) return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`;
}

export function phoneDigits(raw: string): string {
  return raw.replace(/[^0-9]/g, '');
}

export function isValidPhone(raw: string): boolean {
  // 휴대폰은 10~11자리, 지역번호 전화는 9~11자리
  return /^0(1\d{8,9}|[2-9]\d{7,9})$/.test(phoneDigits(raw));
}

export function isValidEmail(raw: string): boolean {
  return /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(raw.trim());
}

/** [답변 대기] — 확인하지 않은 손님 글 뒤에 사장님 답글이 없는지 (DB copybox_needs_reply 와 같은 기준) */
export function needsReply(messages: { author: string; createdAt: string; checkedAt: string | null }[]): boolean {
  return messages.some(
    (question) =>
      question.author === 'customer' &&
      !question.checkedAt &&
      !messages.some((answer) => answer.author === 'admin' && answer.createdAt >= question.createdAt),
  );
}

export function formatOrderDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return formatDateTime(date);
}

/** 매출에 넣는 금액 — 취소된 주문은 이력에는 남기고 금액은 0원으로 셉니다. */
export function revenueOf(order: { status: string; totalPrice: number }): number {
  return order.status === 'canceled' ? 0 : order.totalPrice;
}

/** 한 달 주문이 이 건수를 넘으면 사장님께 알림 — 파일 Worker(worker/src/index.ts)와 같은 값 */
export const MONTHLY_ORDER_ALERT = 30;

const seoulMonth = (date: Date) => date.toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' }).slice(0, 7);

/** 이번 달(한국 시간) 주문 건수 — 취소 제외 */
export function monthOrderCount(orders: { status: string; createdAt: string }[], now = new Date()): number {
  const month = seoulMonth(now);
  return orders.filter((order) => order.status !== 'canceled' && seoulMonth(new Date(order.createdAt)) === month).length;
}
