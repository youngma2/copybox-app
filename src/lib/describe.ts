import { cardPrintOption, cardSheetLabel, cardSizeOption } from '../config/business-card';
import { BINDING_OPTIONS, COLOR_LABEL, COVER_COLOR_LABEL, LEGACY_BINDING_OPTIONS, SIDES_LABEL, bindingPlan, sheetsPerCopy } from '../config/pricing';
import type { Order } from './storage/types';
import { POST_PARCEL_TIERS, GS_HALF_TIERS, estimateParcel, parcelFee } from '../config/delivery';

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
> &
  Partial<Pick<Order, 'coverColor' | 'coverPages'>>;

/** "컬러 표지 2쪽" — 표지 없으면 빈 배열 */
function coverPart(order: OrderOptionFields): string[] {
  if (!order.coverColor || order.coverColor === 'none') return [];
  return [`${COVER_COLOR_LABEL[order.coverColor]} ${order.coverPages ?? 1}쪽`];
}

export function bindingLabel(id: OrderOptionFields['binding']): string {
  return [...BINDING_OPTIONS, ...LEGACY_BINDING_OPTIONS].find((option) => option.id === id)?.label ?? '제본 없음';
}

/** 제본 이름 + 분권이면 권수 — "크리스탈링" / "와이어링 2권 분권" */
function bindingPart(order: OrderOptionFields): string {
  const label = bindingLabel(order.binding);
  if (order.binding === 'none') return label;
  const plan = bindingPlan(order.binding, sheetsPerCopy(order.pages, order.coverPages ?? 0, order.sides));
  return plan.volumes > 1 ? `${label} ${plan.volumes}권 분권` : label;
}

/** "A4 흑백 · 단면 · 3페이지 × 1부 · 크리스탈링" / "잉크 방식 A4 컬러 단면 · …" / "명함 …" */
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
      ...coverPart(order),
      ...(order.binding === 'none' ? [] : [bindingPart(order)]),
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
    ...coverPart(order),
    bindingPart(order),
  ].join(' · ');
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

const kgText = (grams: number) => (grams < 1000 ? `${grams}g` : `${(Math.round(grams / 100) / 10).toLocaleString('ko-KR')}kg`);

/**
 * 관리 화면용 택배 어림 — "어림 1.2kg · 우체국 ~3kg 구간 4,000원" / "상자 2개 · 상자당 약 7.1kg · 우체국 ~10kg 구간 6,000원 × 2"
 * 부치실 때 실제 무게와 맞춰 보는 용도입니다. 방문 수령·명함은 null.
 */
export function orderParcelText(
  order: Pick<Order, 'product' | 'pickup' | 'pages' | 'sides' | 'copies' | 'binding'> & Partial<Pick<Order, 'coverPages'>>,
): string | null {
  if (order.product === 'card' || order.pickup === 'store') return null;
  const sheets = sheetsPerCopy(order.pages, order.coverPages ?? 0, order.sides);
  const volumes = order.binding === 'none' ? 0 : bindingPlan(order.binding, sheets).volumes;
  const parcel = estimateParcel(sheets, order.copies, volumes);
  const method = order.pickup === 'gs_half' ? 'gs_half' : 'delivery';
  const tiers = method === 'gs_half' ? GS_HALF_TIERS : POST_PARCEL_TIERS;
  const tier = tiers.find((item) => parcel.perBoxGrams <= item.maxGrams) ?? tiers[tiers.length - 1];
  const fee = parcelFee(method, parcel);
  const size = parcel.boxes > 1 ? `상자 ${parcel.boxes}개 · 상자당 약 ${kgText(parcel.perBoxGrams)}` : `어림 ${kgText(parcel.grams)}`;
  const tierText = `${method === 'gs_half' ? '반값택배' : '우체국'} ~${kgText(tier.maxGrams)} 구간 ${tier.fee.toLocaleString('ko-KR')}원${
    parcel.boxes > 1 ? ` × ${parcel.boxes}` : ''
  }`;
  return fee === null ? `${size} · 반값택배 불가(우체국으로)` : `${size} · ${tierText}`;
}
