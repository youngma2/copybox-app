/**
 * 주문 상태 5단계 · 입금 상태 설정 (설정·규칙층)
 *
 * 주문 상태: 접수됨 → 인쇄중 → 완료 → 출고 → 배송 완료
 * 입금 상태: 미결제(초안) → 입금 대기 → 입금 확인 완료
 */

export type OrderStatus = 'received' | 'printing' | 'done' | 'shipped' | 'delivered' | 'canceled';

export const ORDER_STATUS_FLOW: OrderStatus[] = ['received', 'printing', 'done', 'shipped', 'delivered'];

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  received: '접수됨',
  printing: '인쇄중',
  done: '완료',
  shipped: '출고',
  delivered: '배송 완료',
  canceled: '취소',
};

/** 뱃지 색상 (Tailwind 클래스) */
export const ORDER_STATUS_TONE: Record<OrderStatus, string> = {
  received: 'bg-brand-50 text-brand-700 border-brand-200',
  printing: 'bg-amber-50 text-amber-700 border-amber-200',
  done: 'bg-sky-50 text-sky-700 border-sky-200',
  shipped: 'bg-violet-50 text-violet-700 border-violet-200',
  delivered: 'bg-mint/10 text-mint border-mint/30',
  canceled: 'bg-ink-50 text-ink-400 border-ink-200',
};

export type PaymentStatus = 'unpaid' | 'awaiting_deposit' | 'confirmed';

export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  unpaid: '미결제',
  awaiting_deposit: '결제 확인 대기',
  confirmed: '결제 완료',
};

export const PAYMENT_STATUS_TONE: Record<PaymentStatus, string> = {
  unpaid: 'bg-ink-50 text-ink-500 border-ink-200',
  awaiting_deposit: 'bg-amber-50 text-amber-700 border-amber-200',
  confirmed: 'bg-mint/10 text-mint border-mint/30',
};

/**
 * 결제 수단 (2026-12-20 영민님 결정): 온라인은 카드 + 간편결제만 받습니다(토스페이먼츠).
 * 계좌이체·무통장입금·카카오페이 송금 링크는 받지 않습니다.
 * 'bank_transfer'·'kakaopay' 는 예전(시안) 주문 기록을 읽을 때만 씁니다 — 새 주문에선 고를 수 없음.
 */
export type PaymentMethod = 'card' | 'easy_pay' | 'bank_transfer' | 'kakaopay';

/** 주문서에서 고를 수 있는 결제 수단 */
export const PAYMENT_METHODS: PaymentMethod[] = ['card', 'easy_pay'];

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  card: '신용·체크카드',
  easy_pay: '간편결제 (카카오페이·네이버페이·토스페이)',
  bank_transfer: '계좌이체 (예전 주문)',
  kakaopay: '카카오페이 송금 (예전 주문)',
};

export function asPaymentMethod(value: string | null | undefined): PaymentMethod {
  return value === 'easy_pay' || value === 'bank_transfer' || value === 'kakaopay' ? value : 'card';
}

/** 결제 단계 안내 */
export const PAYMENT_NOTICE =
  '카드와 간편결제(카카오페이·네이버페이·토스페이)로 받습니다. 계좌이체·무통장입금은 받지 않아요. 사업자·기관의 세금계산서·계좌이체 주문은 카카오톡이나 메일로 문의해 주세요.';

/** 미성년자 결제 고지 (2026-12-20 영민님 확정) */
export const MINOR_PAYMENT_NOTICE =
  '만 14세 미만은 보호자(법정대리인) 명의로 주문·결제해 주세요. 미성년자(만 19세 미만)가 법정대리인 동의 없이 주문·결제한 경우 본인 또는 법정대리인이 계약을 취소할 수 있습니다.';

/** 주문 제작 환불 제한 동의 (전자상거래법 제17조 제2항 제6호) — 미리 체크하지 않습니다. */
export const REFUND_CONSENT_LABEL =
  '주문하신 인쇄물은 고객님 파일·시안에 따라 하나씩 제작합니다. 시안 확정(명함) 또는 인쇄 시작 뒤에는 단순 변심에 의한 취소·환불이 제한되는 것에 동의합니다.';

export const REFUND_CONSENT_DETAIL = [
  '시안 확정·인쇄 시작 전에는 전액 취소·환불됩니다.',
  '불량·오타·누락 등 카피박스 잘못은 같은 사양으로 무상 재제작하거나 전액 환불합니다(수령일부터 3개월, 안 날부터 30일 이내).',
  '고객님 원본 파일의 오타·오류로 다시 출력하는 비용은 따로 안내합니다.',
];

export function asOrderStatus(value: string | null | undefined): OrderStatus {
  return value === 'printing' ||
    value === 'done' ||
    value === 'shipped' ||
    value === 'delivered' ||
    value === 'canceled'
    ? value
    : 'received';
}

export function asPaymentStatus(value: string | null | undefined): PaymentStatus {
  return value === 'unpaid' || value === 'confirmed' ? value : 'awaiting_deposit';
}
