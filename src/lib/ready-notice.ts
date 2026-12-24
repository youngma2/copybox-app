/** [찾으러 오세요 알리기] 문구 — 사장님이 문자 앱이나 복사로 직접 보냅니다(자동 발송 없음). */
import { STORE } from '../config/store';
import { proofCheckLink } from './card-proof';
import type { Order } from './storage/types';

/** place = 캐비닛 위치·비밀번호처럼 이 손님에게만 알릴 내용. 주문에 저장하지 않습니다. */
export function readyNoticeText(order: Pick<Order, 'orderNumber' | 'pickup' | 'pickupPhotos'>, name: string, place: string): string {
  const store = order.pickup === 'store';
  return [
    `[카피박스] ${name}님, 주문하신 인쇄물(${order.orderNumber})이 ${store ? '다 됐어요. 아무 때나 매장 앞 캐비닛에서 찾아가세요.' : '다 돼서 보내 드려요.'}`,
    ...(store ? [`주소: ${STORE.address}`] : []),
    ...(place.trim() ? [place.trim()] : []),
    `${order.pickupPhotos.length > 0 ? '완성 사진과 ' : ''}주문 확인: ${proofCheckLink(order.orderNumber)}`,
    '받으신 뒤 이 화면에서 [받았어요]를 눌러 주세요.',
  ].join('\n');
}

/** 휴대폰 문자 앱을 받는 사람과 문구를 채워 엽니다. */
export function smsLink(phone: string, text: string): string {
  return `sms:${phone.replace(/\D/g, '')}?body=${encodeURIComponent(text)}`;
}
