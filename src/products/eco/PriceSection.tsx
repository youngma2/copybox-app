import { won } from '../../lib/format';
import { A4_MONO_PRICE, BINDING_NOTE, BINDING_OPTIONS } from '../../config/pricing';
import {
  ECO_DEFINITION,
  ECO_DISCOUNT_RATE,
  PACKAGING_FEE,
  PICKUP_PACKAGING_FEE,
  SHIPPING_DETAIL,
  SHIPPING_EXTRA_NOTE,
  SHIPPING_NOTE,
  SHIPPING_TOTAL,
} from '../../config/delivery';
import { ECO_UNIT_PRICE } from './quote';

const ECO_POINTS = [
  {
    title: '인쇄비 10% 할인',
    body: '주문을 모아 작업하는 대신 A4 흑백 인쇄비를 10% 깎아 드립니다. 제본비·택배비는 그대로예요.',
  },
  {
    title: '영업일 4일 이내 출고',
    body: '배송 도착일이 아닌 출고(택배 접수 완료 · 방문 수령 준비 완료) 기준입니다.',
  },
  {
    title: '일정 여유 시 조기 출고',
    body: '작업 일정이 여유로우면 4일을 기다리지 않고 더 빨리 준비해 드릴 수 있습니다.',
  },
];

/** 여유 제작 특가 안내·단가표 — 이 화면 전용 */
export default function EcoPriceSection() {
  return (
    <section id="price" className="container-page py-14 sm:py-20">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-bold tracking-[0.18em] text-mint">ECO PRICE</p>
          <h2 className="mt-2 text-[26px] font-extrabold tracking-tight text-ink-900 sm:text-[32px]">여유 제작 특가 단가</h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-600">
            A4 흑백 인쇄비에서 {ECO_DISCOUNT_RATE * 100}%를 할인한 단가입니다. 1페이지(1면) 기준이에요.
          </p>
        </div>
        <span className="rounded-full border border-mint/40 bg-mint/10 px-3 py-1 text-[11px] font-bold text-mint">
          인쇄비 {ECO_DISCOUNT_RATE * 100}% 할인
        </span>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        {ECO_POINTS.map((point) => (
          <div key={point.title} className="card min-w-0 p-4">
            <p className="text-[13px] font-extrabold text-ink-900">🌿 {point.title}</p>
            <p className="mt-1 break-words text-[11px] leading-relaxed text-ink-600">{point.body}</p>
          </div>
        ))}
      </div>

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <div className="card overflow-hidden" data-testid="eco-price-table">
          <div className="border-b border-ink-100 px-4 py-3.5 sm:px-5">
            <p className="text-[13px] font-bold text-ink-900">A4 흑백 여유특가 단가</p>
            <p className="mt-0.5 text-[11px] text-ink-400">정상 단가 → 할인 단가 · 1페이지 = 1면</p>
          </div>

          <div className="grid grid-cols-2 gap-2 p-4 sm:gap-3 sm:p-5">
            <div className="rounded-xl border border-mint/40 bg-mint/5 p-3 sm:p-4">
              <p className="text-[11px] font-semibold text-mint">A4 흑백 · 단면</p>
              <p
                data-testid="eco-price-mono-single"
                className="num mt-1 text-[24px] font-extrabold leading-tight text-ink-900 sm:text-[28px]"
              >
                {won(ECO_UNIT_PRICE.single)}
              </p>
              <p className="mt-0.5 text-[10px] text-ink-500">
                정상 {won(A4_MONO_PRICE.single)} → {won(ECO_UNIT_PRICE.single)} (페이지당)
              </p>
            </div>
            <div className="rounded-xl border border-mint/40 bg-mint/5 p-3 sm:p-4">
              <p className="text-[11px] font-semibold text-mint">A4 흑백 · 양면</p>
              <p
                data-testid="eco-price-mono-double"
                className="num mt-1 text-[24px] font-extrabold leading-tight text-ink-900 sm:text-[28px]"
              >
                {won(ECO_UNIT_PRICE.double)}
              </p>
              <p className="mt-0.5 text-[10px] text-ink-500">
                정상 {won(A4_MONO_PRICE.double)} → {won(ECO_UNIT_PRICE.double)} (페이지당)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-ink-100 bg-white px-4 py-3 text-[11px] text-ink-400 sm:px-5">
            <span>· A4 흑백 전용</span>
            <span>· 할인은 인쇄비에만</span>
            <span>· 제본비·택배비 그대로</span>
            <span>· 영업일 4일 이내 출고</span>
          </div>
        </div>

        <div className="card p-4 sm:p-6">
          <h3 className="text-[15px] font-bold tracking-tight text-ink-900">제본 (할인 없음)</h3>
          <p className="mt-1 text-[11px] text-ink-400">부수 1부 기준 추가 금액</p>
          <ul className="mt-3 divide-y divide-ink-100">
            {BINDING_OPTIONS.map((option) => (
              <li key={option.id} className="flex items-center justify-between gap-3 py-2.5">
                <span className="min-w-0">
                  <span className="block text-[13px] font-semibold text-ink-800">{option.label}</span>
                  <span className="block text-[10px] text-ink-400">{option.note}</span>
                </span>
                <span className="num shrink-0 text-[13px] font-bold text-ink-900">
                  {option.price === 0 ? '0원' : `${won(option.price)}~`}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 rounded-lg bg-ink-50 px-3 py-2.5 text-[10px] leading-relaxed text-ink-600">{BINDING_NOTE}</p>
        </div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="card min-w-0 p-4 sm:p-5" data-testid="eco-shipping-table">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[14px] font-bold text-ink-900">택배비 · 포장비</h3>
            <span className="rounded-full bg-ink-50 px-2 py-0.5 text-[10px] font-bold text-ink-500">방문 수령 배송비 0원</span>
          </div>
          <ul className="mt-3 space-y-2 text-[12px]">
            {SHIPPING_DETAIL.map((row) => (
              <li key={row.label} className="flex items-center justify-between gap-2">
                <span className="min-w-0 text-ink-600">
                  {row.label}
                  <span className="block text-[10px] text-ink-400">{row.note}</span>
                </span>
                <span className="num shrink-0 font-semibold text-ink-900">{won(row.value)}</span>
              </li>
            ))}
            <li className="flex items-center justify-between gap-2 border-t border-dashed border-ink-200 pt-2">
              <span className="font-bold text-ink-800">합계</span>
              <span data-testid="eco-shipping-total" className="num text-[15px] font-extrabold text-ink-900">
                {won(SHIPPING_TOTAL)}
              </span>
            </li>
          </ul>
          <p className="mt-2.5 break-words text-[10px] leading-relaxed text-ink-400">{SHIPPING_EXTRA_NOTE} 퀵은 착불입니다.</p>
          <p className="mt-1 break-words text-[10px] leading-relaxed text-ink-400">{SHIPPING_NOTE}</p>
        </div>

        <div className="card min-w-0 border-mint/30 bg-mint/5 p-4 sm:p-5" data-testid="eco-guide">
          <h3 className="text-[14px] font-bold text-mint">정확히 이렇게 적용됩니다</h3>
          <ul className="mt-3 space-y-1.5 text-[11px] leading-relaxed text-ink-700">
            <li>· {ECO_DEFINITION}</li>
            <li>· 할인은 인쇄비에서만 적용되고, 제본비·택배비는 그대로입니다.</li>
            <li>· 방문 수령은 배송비 0원이고, 박스를 고르면 포장재비 {won(PICKUP_PACKAGING_FEE)}이 더해집니다.</li>
            <li>· 택배는 기본 택배비 {won(4000)} + 포장재비 {won(PACKAGING_FEE)} = {won(SHIPPING_TOTAL)}입니다.</li>
          </ul>
        </div>
      </div>
    </section>
  );
}
