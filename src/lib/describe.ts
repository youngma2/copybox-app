import { pageListText } from './page-list';
import { cardPrintOption, cardSheetLabel, cardSizeOption } from '../config/business-card';
import { GOODS_NAME, goodsSpecText, isGoods } from '../config/goods';
import { BINDING_OPTIONS, COLOR_LABEL, LEGACY_BINDING_OPTIONS, SIDES_LABEL, bindingPlan, sheetsPerCopy } from '../config/pricing';
import { coverText } from '../config/cover';
import { bodyPaperText } from '../config/paper';
import type { Order } from './storage/types';
import { POST_PARCEL_TIERS, GS_HALF_TIERS, isGsFarOrder, parcelFee } from '../config/delivery';
import { orderBook, orderParcelEstimate } from './parcel-accuracy';
import { volumeRangesText } from './volumes';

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
  Partial<Pick<Order, 'goods' | 'bodyPaper' | 'coverColor' | 'coverPaper' | 'coverSides' | 'coverPages' | 'singleVolume' | 'volumeEnds' | 'colorPageList' | 'grayPageList'>>;

/** "미색 80g/㎡" — 용지를 고르기 전의 옛 주문은 빈 배열 */
function paperPart(order: OrderOptionFields): string[] {
  return order.bodyPaper ? [bodyPaperText(order.bodyPaper, order.product)] : [];
}

/** "컬러 표지 · 단면 · 아트지 200g/㎡ 2쪽" — 표지 없으면 빈 배열 */
function coverPart(order: OrderOptionFields): string[] {
  if (!order.coverColor || order.coverColor === 'none') return [];
  return [`${coverText(order.coverColor, order.coverPaper, order.coverSides)} ${order.coverPages ?? 1}쪽`];
}

export function bindingLabel(id: OrderOptionFields['binding']): string {
  return [...BINDING_OPTIONS, ...LEGACY_BINDING_OPTIONS].find((option) => option.id === id)?.label ?? '제본 없음';
}

/** 제본 이름 + 권수 — "크리스탈링" / "와이어링 2권 분권(1권 1~162쪽 / 2권 163~400쪽)" / "크리스탈링 한 권으로(손님 요청)" */
export function bindingPart(order: OrderOptionFields): string {
  const label = bindingLabel(order.binding);
  if (order.binding === 'none') return label;
  const book = orderBook(order);
  const plan = bindingPlan(order.binding, sheetsPerCopy(book), order.singleVolume);
  if (plan.singleVolume) return `${label} 한 권으로(손님 요청)`;
  return plan.volumes > 1 ? `${label} ${plan.volumes}권 분권${order.volumeEnds ? `(${volumeRangesText(book, order.volumeEnds)})` : ''}` : label;
}

/** "컬러 7쪽(3, 5, 8…) · 흑백 43쪽" — 쪽 번호를 모르는 주문은 쪽수만 */
export function mixedPagesText(order: OrderOptionFields, max = 6): string {
  const list = order.colorPageList?.length ? `(${pageListText(order.colorPageList, max)})` : '';
  return `컬러 ${order.colorPages ?? 0}쪽${list} · 흑백 ${order.monoPages ?? 0}쪽`;
}

/** "A4 흑백 · 단면 · 3페이지 × 1부 · 크리스탈링" / "안료 잉크 A4 컬러 단면 · …" / "명함 …" */
export function describeOrderOptions(order: OrderOptionFields): string {
  if (isGoods(order.product)) return order.goods ? goodsSpecText(order.goods) : GOODS_NAME[order.product];
  if (order.product === 'card') {
    return `명함 ${cardSheetLabel(order.cardPaper)} · ${cardPrintOption(order.cardPrint).label} · ${
      cardSizeOption(order.cardSize).short
    } · ${order.cardQty ?? 200}매`;
  }
  if (order.product === 'ink') {
    const mode =
      order.colorMode === 'mixed'
        ? `혼합(${mixedPagesText(order)})`
        : COLOR_LABEL[order.colorMode];
    return [
      `안료 잉크 A4 ${mode} ${SIDES_LABEL[order.sides]}`,
      `${order.pages}페이지 × ${order.copies}부`,
      ...paperPart(order),
      ...coverPart(order),
      ...(order.binding === 'none' ? [] : [bindingPart(order)]),
    ].join(' · ');
  }
  if (order.product === 'eco') {
    return [
      '알뜰 출고',
      `A4 흑백 ${SIDES_LABEL[order.sides]}`,
      `${order.pages}페이지 × ${order.copies}부`,
      bindingLabel(order.binding),
    ].join(' · ');
  }
  return [
    order.deliverySpeed === 'eco' ? 'A4 흑백 · 알뜰 출고' : 'A4 흑백',
    `${SIDES_LABEL[order.sides]}`,
    `${order.pages}페이지 × ${order.copies}부`,
    ...paperPart(order),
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
export { kgText };

/**
 * 관리 화면용 택배 어림 — "어림 1.2kg · 우체국 ~3kg 구간 4,000원" / "상자 2개 · 상자당 약 7.1kg · 우체국 ~10kg 구간 6,000원 × 2"
 * 부치실 때 실제 무게와 맞춰 보는 용도입니다. 방문 수령·명함은 null.
 */
export function orderParcelText(
  order: Pick<Order, 'product' | 'pickup' | 'pages' | 'sides' | 'copies' | 'binding'> & Partial<Pick<Order, 'coverPaper' | 'coverSides' | 'coverPages' | 'singleVolume' | 'shippingFee'>>,
): string | null {
  const parcel = orderParcelEstimate(order);
  if (!parcel) return null;
  const tiers = parcel.method === 'gs_half' ? GS_HALF_TIERS : POST_PARCEL_TIERS;
  const tier = tiers.find((item) => parcel.perBoxGrams <= item.maxGrams) ?? tiers[tiers.length - 1];
  const halfOk = parcel.method !== 'gs_half' || parcelFee('gs_half', parcel) !== null;
  const size = parcel.boxes > 1 ? `상자 ${parcel.boxes}개 · 상자당 약 ${kgText(parcel.perBoxGrams)}` : `어림 ${kgText(parcel.grams)}${parcel.envelope ? ' · 봉투' : ' · 상자'}`;
  const tierText = `${parcel.method === 'gs_half' ? '반값택배' : '우체국'} ~${kgText(tier.maxGrams)} 구간 ${(parcel.fee / parcel.boxes).toLocaleString('ko-KR')}원${isGsFarOrder(order) ? '(제주·섬)' : ''}${
    parcel.boxes > 1 ? ` × ${parcel.boxes}` : ''
  }`;
  return halfOk ? `${size} · ${tierText}` : `${size} · 반값택배 불가(우체국으로)`;
}
