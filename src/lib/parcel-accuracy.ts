/**
 * 택배 예측 맞추기 (12-23 영민님: "무게·상자 예측 오류를 줄여 가는 게 핵심")
 *
 * 부칠 때 관리 화면에서 실제 무게·상자 수·낸 택배비를 적으면, 적을 때의 어림(estimateParcel)과 나란히 남깁니다.
 * 기록이 쌓이면 기준값(PARCEL_BASIS)을 얼마로 고치면 좋을지 '제안'만 합니다.
 * 기준값은 손님 요금이 바뀌는 일이라 자동으로 바꾸지 않고, 영민님 확인 뒤 PR로 바꿉니다.
 */
import { needsProof } from '../config/goods';
import { GS_HALF_TIERS, PARCEL_BASIS, POST_PARCEL_TIERS, estimateParcel, isGsFarOrder, parcelFee, type ParcelEstimate } from '../config/delivery';
import { artCoverSheets, bindingPlan, sheetsPerCopy, type Book } from '../config/pricing';
import type { Order, ParcelRecord } from './storage/types';

type ParcelOrder = Pick<Order, 'product' | 'pickup' | 'pages' | 'sides' | 'copies' | 'binding'> & Partial<Pick<Order, 'coverPaper' | 'coverSides' | 'coverPages' | 'singleVolume' | 'shippingFee'>>;

/** 장수·분권 계산에 쓰는 값 */
export function orderBook(order: Pick<Order, 'pages' | 'sides'> & Partial<Pick<Order, 'coverPaper' | 'coverSides' | 'coverPages'>>): Book {
  return {
    pages: order.pages,
    sides: order.sides,
    coverPages: order.coverPages ?? 0,
    // 표지 단면·양면을 고르기 전의 옛 주문은 본문과 같았습니다.
    coverSides: order.coverSides ?? order.sides,
    coverPaper: order.coverPaper ?? null,
  };
}

/** 택배로 보내는 A4·잉크 주문의 어림 (방문 수령·명함은 null) */
export function orderParcelEstimate(order: ParcelOrder): (ParcelEstimate & { fee: number; method: 'delivery' | 'gs_half' }) | null {
  if (needsProof(order.product) || order.pickup === 'store') return null;
  const book = orderBook(order);
  const sheets = sheetsPerCopy(book);
  const volumes = order.binding === 'none' ? 0 : bindingPlan(order.binding, sheets, order.singleVolume).volumes;
  const parcel = estimateParcel(sheets, order.copies, volumes, artCoverSheets(book));
  const method = order.pickup === 'gs_half' ? 'gs_half' : 'delivery';
  const fee = parcelFee(method, parcel, isGsFarOrder(order)) ?? (parcelFee('delivery', parcel) as number);
  return { ...parcel, fee, method };
}

/** 상자 1개 무게가 들어가는 구간 요금 */
export function tierFeeFor(method: 'delivery' | 'gs_half', perBoxGrams: number): number {
  const tiers = method === 'gs_half' ? GS_HALF_TIERS : POST_PARCEL_TIERS;
  return (tiers.find((tier) => perBoxGrams <= tier.maxGrams) ?? tiers[tiers.length - 1]).fee;
}

export interface ParcelRow {
  orderId: string;
  orderNumber: string;
  record: ParcelRecord;
  /** 실제 상자 1개 평균 무게 ÷ 어림 상자 1개 무게 */
  ratio: number;
  /** 실제 낸 택배비 − 받은(어림) 택배비 (양수 = 덜 받음) */
  feeGap: number;
  boxGap: number;
}

export interface ParcelAccuracy {
  rows: ParcelRow[];
  count: number;
  /** 실제 ÷ 어림 무게의 가운데 값 */
  medianRatio: number | null;
  /** 실제가 어림보다 무거웠던 건 중 큰 쪽(90%) */
  p90Ratio: number | null;
  underCharged: number;
  underChargedWon: number;
  overCharged: number;
  boxMore: number;
  boxLess: number;
  suggestions: string[];
}

/** 이 정도는 모여야 제안합니다 */
export const MIN_RECORDS_FOR_SUGGESTION = 5;

function quantile(sorted: number[], q: number): number {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function parcelAccuracy(orders: (Pick<Order, 'id' | 'orderNumber'> & { parcelRecord: ParcelRecord | null })[]): ParcelAccuracy {
  const rows: ParcelRow[] = orders
    .filter((order) => order.parcelRecord)
    .map((order) => {
      const record = order.parcelRecord as ParcelRecord;
      const actualPerBox = record.actualGrams / Math.max(1, record.actualBoxes);
      return {
        orderId: order.id,
        orderNumber: order.orderNumber,
        record,
        ratio: actualPerBox / Math.max(1, record.estimate.perBoxGrams),
        feeGap: record.actualFee - record.estimate.fee,
        boxGap: record.actualBoxes - record.estimate.boxes,
      };
    })
    .sort((a, b) => b.record.recordedAt.localeCompare(a.record.recordedAt));

  const ratios = rows.map((row) => row.ratio).sort((a, b) => a - b);
  const medianRatio = ratios.length ? quantile(ratios, 0.5) : null;
  const p90Ratio = ratios.length ? quantile(ratios, 0.9) : null;
  const under = rows.filter((row) => row.feeGap > 0);
  const result: ParcelAccuracy = {
    rows,
    count: rows.length,
    medianRatio,
    p90Ratio,
    underCharged: under.length,
    underChargedWon: under.reduce((sum, row) => sum + row.feeGap, 0),
    overCharged: rows.filter((row) => row.feeGap < 0).length,
    boxMore: rows.filter((row) => row.boxGap > 0).length,
    boxLess: rows.filter((row) => row.boxGap < 0).length,
    suggestions: [],
  };

  if (rows.length < MIN_RECORDS_FOR_SUGGESTION || p90Ratio === null || medianRatio === null) return result;

  const B = PARCEL_BASIS;
  // 무게: 열 건 중 아홉 건은 실제가 어림보다 가볍게 나오도록 여유(%)를 맞춥니다.
  const neededMargin = Math.ceil(p90Ratio * (100 + B.marginPercent) - 100);
  if (neededMargin > B.marginPercent) {
    result.suggestions.push(
      `무게 여유를 ${B.marginPercent}% → ${neededMargin}%로 올리기 (실제가 어림보다 무거운 주문이 많아요. 열 건 중 아홉 건이 어림 안에 들어오는 값)`,
    );
  } else if (p90Ratio < 0.9 && B.marginPercent > 0) {
    const lower = Math.max(0, neededMargin);
    result.suggestions.push(`무게 여유를 ${B.marginPercent}% → ${lower}%로 낮추기 (어림이 실제보다 꽤 무거워요)`);
  }
  // 상자: 실제로 상자가 더 필요했던 주문이 있으면 한 상자에 들어가는 양을 줄입니다.
  const boxRows = rows.filter((row) => row.boxGap > 0);
  if (boxRows.length > 0) {
    const factor = Math.min(...boxRows.map((row) => row.record.estimate.boxes / row.record.actualBoxes));
    const capacity = Math.floor((B.boxCapacitySheets * factor) / 100) * 100;
    result.suggestions.push(
      `한 상자에 들어가는 양을 A4 ${B.boxCapacitySheets.toLocaleString('ko-KR')}장 → ${capacity.toLocaleString('ko-KR')}장분으로 줄이기 (상자가 어림보다 더 든 주문 ${boxRows.length}건)`,
    );
  }
  if (result.suggestions.length === 0) {
    result.suggestions.push('지금 기준값이 잘 맞아요. 바꿀 것 없음');
  }
  return result;
}
