import { cardPrintOption, cardSheetLabel, cardSizeOption } from '../config/business-card';
import { DELIVERY_SPEED_OPTIONS } from '../config/delivery';
import { BINDING_OPTIONS, COLOR_LABEL, SIDES_LABEL } from '../config/pricing';
import type { Order } from './storage';

type OrderOptionFields = Pick<
  Order,
  | 'product'
  | 'deliverySpeed'
  | 'colorPages'
  | 'monoPages'
  | 'paperSize'
  | 'colorMode'
  | 'sides'
  | 'pages'
  | 'copies'
  | 'binding'
  | 'cardPaper'
  | 'cardPrint'
  | 'cardSize'
  | 'cardQty'
>;

export function bindingLabel(id: OrderOptionFields['binding']): string {
  return BINDING_OPTIONS.find((option) => option.id === id)?.label ?? '제본 없음';
}

/** "A4 흑백 · 단면 · 3페이지 × 1부 · 스프링" / "잉크 방식 A4 컬러 단면 · …" / "명함 …" */
export function describeOrderOptions(order: OrderOptionFields): string {
  if (order.product === 'card') {
    return `명함 ${cardSheetLabel(order.cardPaper)} · ${cardPrintOption(order.cardPrint).label} · ${
      cardSizeOption(order.cardSize).short
    } · ${order.cardQty ?? 200}매`;
  }
  if (order.product === 'ink') {
    const mode =
      order.colorMode === 'mixed'
        ? `혼합(컬러 ${order.colorPages ?? 0}쪽 · 흑백 ${order.monoPages ?? 0}쪽)`
        : COLOR_LABEL[order.colorMode];
    return [
      `잉크 방식 A4 ${mode} ${SIDES_LABEL[order.sides]}`,
      `${order.pages}페이지 × ${order.copies}부`,
      ...(order.binding === 'none' ? [] : [bindingLabel(order.binding)]),
    ].join(' · ');
  }
  if (order.product === 'eco') {
    return [
      '여유 제작 특가',
      `A4 흑백 ${SIDES_LABEL[order.sides]}`,
      `${order.pages}페이지 × ${order.copies}부`,
      bindingLabel(order.binding),
    ].join(' · ');
  }
  return [
    order.deliverySpeed === 'eco' ? 'A4 흑백 · 여유 제작 특가' : 'A4 흑백',
    `${SIDES_LABEL[order.sides]}`,
    `${order.pages}페이지 × ${order.copies}부`,
    bindingLabel(order.binding),
  ].join(' · ');
}

/** "🌿 여유 제작 특가" | "" */
export function deliverySpeedBadge(order: Pick<Order, 'deliverySpeed'>): string {
  if (order.deliverySpeed !== 'eco') return '';
  const option = DELIVERY_SPEED_OPTIONS.find((row) => row.id === 'eco');
  return option ? `${option.emoji} 여유특가` : '여유특가';
}

export function deliverySpeedLabel(order: Pick<Order, 'deliverySpeed'>): string {
  const option = DELIVERY_SPEED_OPTIONS.find((row) => row.id === order.deliverySpeed);
  return option ? `${option.emoji} ${option.label}` : '🚀 일반 출고';
}

/** "2026-12-03" → "2026년 12월 3일 (목)" */
export function formatDateLabel(iso: string | null): string {
  if (!iso) return '-';
  const date = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('ko-KR', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'short',
  }).format(date);
}
