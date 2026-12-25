import type { CardProofLog, Order, OrderFile } from './storage/types';

/** 사진으로 그릴 수 있는 완성 파일. 보관 기간이 끝나 지운 파일은 이름만 남고 저장 위치가 비어 있습니다 */
export const isDrawable = (file: OrderFile) => file.storagePath !== null && file.role === 'body' && /\.(pdf|png|jpe?g)$/i.test(file.fileName);

/** 매장 PC가 보낸 그림(AI·정보만 바꾼 명함), 디자인, 그릴 파일이 있는지. 앞면에 로고가 있으면 로고 파일도 남아 있어야 합니다 */
export function hasCardPicture(order: Order): boolean {
  if (order.cardPicture) return true;
  if (order.cardInfo?.fileUse !== 'print') return false;
  const design = order.cardInfo?.design;
  if (!design) return order.files.some(isDrawable);
  const usesLogo = design.front?.items.some((item) => item.kind === 'logo');
  return !usesLogo || order.files.some((file) => file.role === 'logo' && file.storagePath !== null);
}

/**
 * 후기를 남기면 사진 명함을 주는 주문인지 (12-25 영민님: 배송 완료 뒤 후기를 쓴 손님에게).
 * 별점과 상관없이 주고, 받은 후기에는 그 사실을 표시합니다. 운영에서는 DB(39차)가 같은 조건으로 정합니다.
 * 매장 PC가 보낸 그림은 확정한 모습 그대로입니다. 우리가 그리는 명함은 확정한 모습과 디자인이 같아야 해서 수정 요청이 있던 주문은 뺍니다.
 */
export function photoCardOffered(order: Order, logs: CardProofLog[]): boolean {
  if (order.product !== 'card' || order.status === 'canceled' || order.paymentStatus !== 'confirmed' || order.proofStatus !== 'confirmed') return false;
  if (!order.cardPicture && logs.some((log) => log.orderId === order.id && log.kind === 'revision')) return false;
  return hasCardPicture(order);
}
