import { won } from '../../lib/format';
import PaperCoverPrices from '../shared/PaperCoverPrices';
import ShippingTable from '../shared/ShippingTable';
import { A4_MONO_PRICE, BINDING_BOOK_MAX, BINDING_NOTE, BINDING_OPTIONS, a4MonoUnitPrice, bindingPlan, bindingTierText } from '../../config/pricing';

/** 분권 예 — 양면 600쪽 */
const SPLIT_EXAMPLE = bindingPlan('coil', 300);

/** A4 흑백 출력 단가표 + 제본 + 택배비 — A4 화면 전용 (흑백 단가만) */
export default function PrintPriceSection() {
  return (
    <section id="price" className="container-page py-14 sm:py-20">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-bold tracking-[0.18em] text-brand-600">PRICE</p>
          <h2 className="mt-2 text-[26px] font-extrabold tracking-tight text-ink-900 sm:text-[32px]">A4 인쇄 단가표</h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-600">
            A4 한 가지 규격 · 1페이지(1면) 기준 단가입니다. A4 출력은 흑백 전용이며 <strong className="font-semibold text-ink-800">고품질 레이저 방식</strong>으로 인쇄합니다.
          </p>
        </div>
        <span className="rounded-full border border-ink-200 bg-white px-3 py-1 text-[11px] font-semibold text-ink-400">
          부가세 포함
        </span>
      </div>

      <div className="mt-6 grid items-start gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <div className="card overflow-hidden">
          <div className="border-b border-ink-100 px-4 py-3.5 sm:px-5">
            <p className="text-[13px] font-bold text-ink-900">A4 흑백 인쇄 단가</p>
            <p className="mt-0.5 text-[11px] text-ink-400">1페이지 = 1면 · 백색 80g/㎡ 기준</p>
          </div>

          <div className="grid grid-cols-2 gap-2 p-4 sm:gap-3 sm:p-5">
            <div className="rounded-xl border border-brand-200 bg-brand-50/70 p-3 sm:p-4">
              <p className="text-[11px] font-semibold text-brand-700">A4 흑백 · 단면</p>
              <p
                data-testid="price-mono-single"
                className="num mt-1 text-[24px] font-extrabold leading-tight text-ink-900 sm:text-[28px]"
              >
                {won(A4_MONO_PRICE.single)}
              </p>
              <p className="mt-0.5 text-[10px] text-brand-600">페이지당 · 기본</p>
            </div>
            <div className="rounded-xl border border-brand-200 bg-brand-50/70 p-3 sm:p-4">
              <p className="text-[11px] font-semibold text-brand-700">A4 흑백 · 양면</p>
              <p
                data-testid="price-mono-double"
                className="num mt-1 text-[24px] font-extrabold leading-tight text-ink-900 sm:text-[28px]"
              >
                {won(A4_MONO_PRICE.double)}
              </p>
              <p className="mt-0.5 text-[10px] text-brand-600">페이지당</p>
            </div>
          </div>

          <PaperCoverPrices
            rows={[{ label: '본문 미색 80g/㎡', single: a4MonoUnitPrice('single', 'ivory80'), double: a4MonoUnitPrice('double', 'ivory80') }]}
            product="print"
          />

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-ink-100 bg-white px-4 py-3 text-[11px] text-ink-400 sm:px-5">
            <span>· A4 한 가지 규격만 운영</span>
            <span>· 흑백 전용</span>
            <span>· 고품질 레이저 방식</span>
            <span>· 1페이지 = 1면</span>
            <span>· 최소 결제 금액 없음</span>
          </div>
        </div>

        <div className="card p-4 sm:p-6">
          <h3 className="text-[15px] font-bold tracking-tight text-ink-900">제본</h3>
          <p className="mt-1 text-[11px] text-ink-400">1권 기준 · PP 커버 앞뒤 포함</p>
          <ul className="mt-3 divide-y divide-ink-100">
            {BINDING_OPTIONS.map((option) => (
              <li key={option.id} className="flex items-center justify-between gap-3 py-2.5">
                <span className="min-w-0">
                  <span className="block text-[13px] font-semibold text-ink-800">{option.label}</span>
                  <span className="block text-[10px] text-ink-400">
                    {option.tiers.length > 0 ? bindingTierText(option) : option.note}
                  </span>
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
        <ShippingTable />

        <div className="card min-w-0 border-brand-200 bg-brand-50/40 p-4 sm:p-5" data-testid="binding-split-table">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[14px] font-bold text-brand-700">두꺼운 책은 나눠서 제본</h3>
            <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-brand-700">분권</span>
          </div>
          <ul className="mt-3 space-y-2 text-[12px] text-ink-600">
            <li>· 한 권은 {BINDING_BOOK_MAX}장까지예요 (양면은 2쪽 = 1장). 더 두꺼우면 무거워서 넘기기 힘들어요.</li>
            <li>· 넘으면 권마다 장수가 비슷하게 나눠 만들어요.</li>
            <li>· 제본비와 PP 커버는 권마다 받습니다.</li>
            <li>
              · 원하시면 [한 권으로 만들기]를 고를 수 있어요 ({BINDING_OPTIONS.filter((option) => option.ringMax > 0).map((option) => `${option.label} ${option.ringMax}장까지`).join(' · ')}).
            </li>
          </ul>
          <p className="mt-2.5 break-words text-[10px] leading-relaxed text-ink-500">
            예: 양면 600쪽(300장)을 크리스탈링으로 묶으면 {SPLIT_EXAMPLE.sheetsPerVolume}장씩 {SPLIT_EXAMPLE.volumes}권 → {won(SPLIT_EXAMPLE.pricePerVolume)} × {SPLIT_EXAMPLE.volumes}권 = {won(SPLIT_EXAMPLE.unitPrice)}
          </p>
        </div>
      </div>

      <div className="mt-5 grid gap-2 rounded-2xl border border-dashed border-ink-200 bg-white/60 p-4 text-[11px] leading-relaxed text-ink-600 sm:grid-cols-2 sm:p-5">
        <p>
          <strong className="font-semibold text-ink-800">견적서·접수증·단가표가 같은 단가를 씁니다.</strong> A4 흑백 단면{' '}
          {won(A4_MONO_PRICE.single)} · 양면 {won(A4_MONO_PRICE.double)}으로 계산됩니다. 인쇄는 고품질 레이저 방식입니다.
        </p>
        <p>
          <strong className="font-semibold text-ink-800">알뜰 출고</strong>는 영업일 4일 이내에 출고하는 대신 출력·제본비를 10% 깎아 드려요.
          택배비와 포장비는 할인되지 않아요. 일반 출고는 영업일 1~2일입니다.
        </p>
      </div>
    </section>
  );
}
