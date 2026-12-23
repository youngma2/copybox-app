import { useState } from 'react';
import { won } from '../../lib/format';
import { AI_CREDIT_NOTICE, AI_PROOF } from '../../config/ai-proof';
import {
  CARD_MAX_UNITS,
  CARD_NOTICE,
  CARD_PAPER_OPTIONS,
  CARD_PRINT_OPTIONS,
  CARD_PROOF,
  CARD_SHEETS_PER_UNIT,
  CARD_SIZE_OPTIONS,
  cardPaperPhotoUrl,
  cardPrintOption,
  cardSizeOption,
  cardUnitPrice,
  type CardPrintMode,
} from '../../config/business-card';
import { CARD_SHIPPING_FEE, CARD_SHIPPING_NOTE, SHIPPING_EXTRA_NOTE } from '../../config/delivery';

/** 명함 지류 샘플 사진 슬롯 */
function PaperThumb({ photo }: { photo: string | null }) {
  return (
    <span className="grid h-14 w-20 shrink-0 place-items-center overflow-hidden rounded-lg border border-ink-100 bg-ink-50/70 text-[8px] font-semibold leading-tight text-ink-400">
      {photo ? (
        <img src={photo} alt="지류 샘플" className="h-full w-full object-cover" />
      ) : (
        <span className="px-1 text-center">
          샘플 사진
          <br />
          준비 중
        </span>
      )}
    </span>
  );
}

function CardGuide() {
  const rows = [
    { label: '재단 규격', value: '90 × 50mm (표준)', note: '작업 92 × 52mm · CMYK' },
    { label: '재단 규격', value: '86 × 52mm (카드형)', note: '작업 88 × 54mm · CMYK' },
    { label: '수량', value: `${CARD_SHEETS_PER_UNIT}매 단위`, note: `최대 ${CARD_MAX_UNITS}묶음 (${CARD_MAX_UNITS * CARD_SHEETS_PER_UNIT}매)` },
    { label: '파일', value: 'PDF · AI · JPG · PNG', note: '300dpi 이상 권장' },
    { label: '출고', value: CARD_PROOF.leadLabel, note: '시안 확인 필수' },
  ];
  return (
    <div className="card min-w-0 p-4 sm:p-5" data-testid="card-guide">
      <h3 className="text-[14px] font-bold text-ink-900">명함 제작 안내</h3>
      <p className="mt-1 text-[11px] text-ink-400">주문 전에 이것만 확인해 주세요</p>
      <ul className="mt-3 divide-y divide-ink-100">
        {rows.map((row, index) => (
          <li key={`${row.label}-${index}`} className="flex items-start justify-between gap-3 py-2">
            <span className="min-w-0 text-[12px] font-semibold text-ink-600">{row.label}</span>
            <span className="min-w-0 text-right">
              <span className="block break-words text-[12px] font-bold text-ink-900">{row.value}</span>
              <span className="block text-[10px] text-ink-400">{row.note}</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-2.5 rounded-lg bg-ink-50 px-3 py-2.5 text-[10px] leading-relaxed text-ink-600">
        대표 규격 2종만 운영합니다. 규격에 따른 추가 금액은 없습니다(임시 단가).
      </p>
    </div>
  );
}

function CardProofCard() {
  return (
    <div className="card min-w-0 border-amber-200 bg-amber-50/50 p-4 sm:p-5" data-testid="card-proof-price-table">
      <h3 className="text-[14px] font-bold text-ink-900">명함 시안 확인 · 출고</h3>
      <ul className="mt-3 space-y-2 text-[11px] leading-relaxed text-ink-700">
        <li className="flex gap-1.5">
          <span aria-hidden="true">①</span>
          <span>접수 후 AI가 시안을 만들고, 매장에서 확인한 뒤 <strong className="font-semibold">시안 확인 요청</strong>을 보냅니다.</span>
        </li>
        <li className="flex gap-1.5">
          <span aria-hidden="true">②</span>
          <span>
            고객이 <strong className="font-semibold">[시안 확정(OK)]</strong>를 눌러야 인쇄·재단이 시작됩니다.
          </span>
        </li>
        <li className="flex gap-1.5">
          <span aria-hidden="true">③</span>
          <span>
            확정 후 <strong className="font-semibold">영업일 2~3일</strong> 내 출고 (배송 도착일이 아닙니다).
          </span>
        </li>
      </ul>
      <p className="mt-2.5 rounded-lg bg-white px-3 py-2 text-[10px] font-semibold leading-relaxed text-amber-800">
        ※ {AI_CREDIT_NOTICE}
      </p>
      <p className="mt-1.5 text-[10px] leading-relaxed text-ink-500">{CARD_PROOF.confirmWarning}</p>
    </div>
  );
}

/** 명함 단가표 — 규격 2종 + 지류 × 면·도수 판매가 */
export default function CardPriceSection() {
  const [printMode, setPrintMode] = useState<CardPrintMode>('single4');
  return (
    <section id="price" className="container-page py-14 sm:py-20">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-bold tracking-[0.18em] text-brand-600">PRICE</p>
          <h2 className="mt-2 text-[26px] font-extrabold tracking-tight text-ink-900 sm:text-[32px]">명함 단가표</h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-600">
            명함은 {CARD_SHEETS_PER_UNIT}매 단위로 계산합니다. 규격·지류·면·도수에 따라 판매가가 달라집니다.
          </p>
        </div>
        <span className="rounded-full border border-ink-200 bg-white px-3 py-1 text-[11px] font-semibold text-ink-400">
          부가세 포함
        </span>
      </div>

      <div className="mt-6 grid gap-2 sm:grid-cols-2">
        {CARD_SIZE_OPTIONS.map((option) => (
          <div key={option.id} className="card min-w-0 p-4" data-testid={`card-size-guide-${option.id}`}>
            <div className="flex items-center justify-between gap-2">
              <p className="text-[13px] font-bold text-ink-900">{option.short}</p>
              <span className="rounded-full bg-sun/70 px-2 py-0.5 text-[10px] font-bold text-ink-900">{option.caption}</span>
            </div>
            <p className="mt-1 break-words text-[10px] leading-relaxed text-ink-500">{option.note}</p>
            <p className="mt-1 text-[10px] text-ink-400">{option.best}</p>
          </div>
        ))}
      </div>

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
        <div className="card overflow-hidden" data-testid="card-paper-price-list">
          <div className="border-b border-ink-100 px-4 py-3.5 sm:px-5">
            <p className="text-[13px] font-bold text-ink-900">지류별 단가 (200매 기준)</p>
            <p className="mt-0.5 text-[11px] text-ink-400">평량(g/㎡)과 질감은 제지사 표기를 그대로 적었습니다</p>
          </div>

          <div className="border-b border-ink-100 px-4 py-3 sm:px-5">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="면·도수별 단가 보기">
              {CARD_PRINT_OPTIONS.map((option) => {
                const selected = option.id === printMode;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={selected}
                    data-testid={`price-print-${option.id}`}
                    onClick={() => setPrintMode(option.id)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
                      selected ? 'border-brand-600 bg-brand-600 text-white' : 'border-ink-200 bg-white text-ink-600 hover:bg-ink-50'
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 text-[10px] text-ink-400">{cardPrintOption(printMode).note}</p>
          </div>

          <ul className="divide-y divide-ink-100 px-4 sm:px-5">
            {CARD_PAPER_OPTIONS.map((option) => (
              <li key={option.id} className="flex items-start gap-3 py-3" data-testid={`price-card-${option.id}`}>
                <PaperThumb photo={cardPaperPhotoUrl(option)} />
                <span className="min-w-0 flex-1">
                  <span className="block break-words text-[13px] font-bold text-ink-800">{option.name}</span>
                  <span className="block break-words text-[10px] leading-relaxed text-ink-400">
                    {option.gsm}g/㎡ · {option.texture}
                  </span>
                  <span className="mt-0.5 block text-[10px] text-ink-500">{option.best}</span>
                </span>
                <span className="num shrink-0 text-[15px] font-extrabold text-ink-900">
                  {won(cardUnitPrice(option.id, printMode))}
                  <span className="block text-right text-[9px] font-semibold text-ink-400">/200매</span>
                </span>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-ink-100 bg-white px-4 py-3 text-[11px] text-ink-400 sm:px-5">
            <span>· 90×50mm (표준)</span>
            <span>· 86×52mm (카드형)</span>
            <span>· 재단 오차 ±0.5mm</span>
            <span>· CMYK</span>
          </div>
        </div>

        <div className="space-y-4">
          <CardGuide />
          <CardProofCard />
        </div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="card min-w-0 p-4 sm:p-5" data-testid="shipping-table">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[14px] font-bold text-ink-900">배송비</h3>
            <span className="rounded-full bg-ink-50 px-2 py-0.5 text-[10px] font-bold text-ink-500">택배 배송</span>
          </div>
          <ul className="mt-3 space-y-2 text-[12px]">
            <li className="flex items-center justify-between gap-2">
              <span className="min-w-0 text-ink-600">
                배송비
                <span className="block text-[10px] text-ink-400">택배 배송 · 포장재비 없음 · 방문 수령 없음</span>
              </span>
              <span className="num shrink-0 font-semibold text-ink-900">{won(CARD_SHIPPING_FEE)}</span>
            </li>
            <li className="flex items-center justify-between gap-2 border-t border-dashed border-ink-200 pt-2">
              <span className="font-bold text-ink-800">합계</span>
              <span data-testid="shipping-total" className="num text-[15px] font-extrabold text-ink-900">
                {won(CARD_SHIPPING_FEE)}
              </span>
            </li>
          </ul>
          <p className="mt-2.5 break-words text-[10px] leading-relaxed text-ink-400">{SHIPPING_EXTRA_NOTE} 퀵은 착불입니다.</p>
          <p className="mt-1 break-words text-[10px] leading-relaxed text-ink-400">{CARD_SHIPPING_NOTE}</p>
        </div>

        <div className="card min-w-0 p-4 max-lg:hidden sm:p-5">
          <h3 className="text-[14px] font-bold text-ink-900">명함 단가 안내</h3>
          <p className="mt-1 text-[11px] leading-relaxed text-ink-500">{CARD_NOTICE}</p>
          <ul className="mt-3 space-y-1.5 text-[11px] leading-relaxed text-ink-600">
            <li>· 규격은 90×50mm(표준) · 86×52mm(카드형) 두 가지만 운영합니다.</li>
            <li>· 규격에 따른 추가 금액은 없습니다(임시 단가).</li>
            <li>· 시안은 주문 하나에 총 {AI_PROOF.credits}번까지 받을 수 있습니다.</li>
            <li>· 시안 확정 후 재단 여유 사방 {cardSizeOption('standard').bleedMm}mm를 더한 작업 파일로 인쇄합니다.</li>
          </ul>
        </div>
      </div>
    </section>
  );
}
