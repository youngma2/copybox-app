import { GOODS_LEAD, goodsLeadLabel, goodsTextRows, isGoods, needsProof, proofProductName } from '../../config/goods';
import { pageListText } from '../../lib/page-list';
import { cardBackLabel } from '../../config/card-back';
import { vatSplitText, won } from '../../lib/format';
import { COLOR_LABEL, SIDES_LABEL } from '../../config/pricing';
import { coverText } from '../../config/cover';
import { cardFileUseLabel, CARD_PHOTO_BASE_LABEL, CARD_PROOF, CARD_PROOF_STATUS_LABEL, cardPrintOption, cardSheetLabel, cardSizeOption, type CardInfo } from '../../config/business-card';
import { pickupText, deliverySpeedOption } from '../../config/delivery';
import { ORDER_STATUS_LABEL, PAYMENT_METHOD_LABEL, PAYMENT_STATUS_LABEL } from '../../config/status';
import { STORE } from '../../config/store';
import { formatOrderDate, formatPhone } from '../../lib/order';
import { bodyPaperText } from '../../config/paper';
import { bindingPart, describeOrderOptions, mixedPagesText, formatDateLabel } from '../../lib/describe';
import { licenseText } from '../../config/license';
import { AI_CREDIT_NOTICE, AI_PROOF, AI_PROOF_MODE_LABEL, EXTRA_CONTACT_LABEL } from '../../config/ai-proof';
import type { Customer, Order, StoreMode } from '../../lib/storage/types';
import { canPay } from '../../lib/payment';
import { PAYMENT_WINDOW_NOTE } from '../../config/payment';
import { IconCheck, IconClock } from '../../components/Icons';

function hasCardInfo(info: CardInfo): boolean {
  return Boolean(
    info.license ||
      info.name ||
      info.title ||
      info.company ||
      info.englishName ||
      info.industry ||
      info.brandDescription ||
      info.mood ||
      info.phone ||
      info.email ||
      info.address,
  );
}

/** 접수증 — 저장된 주문(Order) 기록만 그립니다. */
export default function ReceiptView({
  record,
  customer,
  storeMode,
  onReset,
  onViewHistory,
  onPay,
  paying,
}: {
  record: Order;
  customer: Customer | null;
  storeMode: StoreMode;
  onReset: () => void;
  onViewHistory: () => void;
  onPay: (order: Order) => void;
  paying: boolean;
}) {
  const goods = isGoods(record.product) ? record.product : null;
  const isCard = needsProof(record.product);
  const goodsRows = goods && record.goodsText ? goodsTextRows(goods, record.goodsText) : [];
  const leadLabel = goods ? goodsLeadLabel(goods) : CARD_PROOF.leadLabel;
  const unpaid = canPay(record);
  const bindingText = bindingPart(record);
  const isInk = record.product === 'ink';
  const isEco = record.product === 'eco' || record.deliverySpeed === 'eco';
  const inkMixed = isInk && record.colorMode === 'mixed';
  const speed = deliverySpeedOption(record.deliverySpeed);
  const size = cardSizeOption(record.cardSize);
  const paperText = record.bodyPaper ? ` · ${bodyPaperText(record.bodyPaper, record.product)}` : '';
  const productLine = goods
    ? describeOrderOptions(record)
    : isCard
    ? `명함 ${cardSheetLabel(record.cardPaper)} · ${size.short} · ${cardPrintOption(record.cardPrint).label} · ${record.cardQty}매`
    : isInk
      ? `안료 잉크 A4 ${
          inkMixed
            ? `혼합 (${mixedPagesText(record)}${record.grayPageList ? `, 흑백으로 바꾼 쪽 ${pageListText(record.grayPageList)}` : ''})`
            : COLOR_LABEL[record.colorMode]
        } ${SIDES_LABEL[record.sides]} · ${record.pages}페이지 × ${record.copies}부${paperText} · ${bindingText}`
      : `${isEco ? '알뜰 출고 · ' : ''}A4 흑백 ${SIDES_LABEL[record.sides]} · ${record.pages}페이지 × ${record.copies}부${paperText} · ${bindingText}`;

  return (
    <div data-testid="receipt" className="mx-auto max-w-[560px] animate-pop">
      <div className="text-center">
        <span
          className={`mx-auto grid h-14 w-14 place-items-center rounded-full ${unpaid ? 'bg-amber-50 text-amber-700' : 'bg-mint/10 text-mint'}`}
        >
          {unpaid ? <IconClock className="h-7 w-7" /> : <IconCheck className="h-7 w-7" />}
        </span>
        <h2 data-testid="receipt-title" className="mt-4 text-[24px] font-extrabold tracking-tight text-ink-900 sm:text-[28px]">
          {unpaid ? '아직 결제가 남았어요' : '주문이 접수됐어요'}
        </h2>
        <p className="mt-2 text-[13px] leading-relaxed text-ink-600">
          {customer?.name ?? '고객'}님,{' '}
          {unpaid ? '주문 내용은 저장했어요. 결제를 마쳐야 작업을 시작합니다.' : '결제 확인 후 바로 작업을 시작합니다.'}
          <br />
          접수 내용은 <strong className="font-semibold text-ink-800">내 주문 이력</strong>에서 언제든 다시 볼 수 있습니다.
          <br />
          다른 휴대폰·PC에서는 아래 접수번호와 연락처로 조회하세요.
        </p>
      </div>

      {unpaid && (
        <button
          type="button"
          data-testid="receipt-pay"
          disabled={paying}
          onClick={() => onPay(record)}
          className="btn-primary mt-4 w-full !py-3"
        >
          {paying ? '결제창을 여는 중…' : `${won(record.totalPrice)} 결제하기`}
        </button>
      )}

      <div className="mt-6 overflow-hidden rounded-2xl border border-ink-100 bg-white shadow-card">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-dashed border-ink-200 bg-ink-50/60 px-5 py-4">
          <div className="min-w-0">
            <p className="text-[10px] font-bold tracking-[0.2em] text-ink-400">COPYBOX 접수증</p>
            <p data-testid="receipt-order-no" className="num mt-1 break-all text-[15px] font-extrabold text-ink-900">
              {record.orderNumber}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[10px] text-ink-400">접수 일시</p>
            <p className="num mt-0.5 text-[11px] font-semibold text-ink-800">{formatOrderDate(record.createdAt)}</p>
          </div>
        </div>

        <div className="px-5 py-4">
          <dl className="space-y-2.5 text-[12px]">
            <div className="flex justify-between gap-4">
              <dt className="shrink-0 text-ink-400">주문자</dt>
              <dd className="min-w-0 text-right font-semibold text-ink-900">
                {customer?.name ?? '-'} · <span className="num">{customer ? formatPhone(customer.phone) : '-'}</span>
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-ink-400">수령 방법</dt>
              <dd className="font-semibold text-ink-900">{pickupText(record)}</dd>
            </div>
            {record.pickup !== 'store' && record.address && (
              <div className="flex justify-between gap-4">
                <dt className="shrink-0 text-ink-400">{record.pickup === 'gs_half' ? '받을 GS25' : '배송지'}</dt>
                <dd className="min-w-0 break-words text-right font-medium text-ink-800">{record.address}</dd>
              </div>
            )}
            <div className="flex justify-between gap-4">
              <dt className="shrink-0 text-ink-400">파일</dt>
              <dd className="min-w-0 break-words text-right font-medium text-ink-800">
                {record.files.length > 0
                  ? record.files
                      .map((file) => `${file.fileName}${file.pageCount ? ` (${file.pageCount}페이지)` : ''}`)
                      .join(', ')
                  : isCard
                    ? `${proofProductName(record.product)} · 문구 접수`
                    : '미첨부'}
              </dd>
            </div>
            {record.cardText && (
              <div className="flex justify-between gap-4">
                <dt className="shrink-0 text-ink-400">명함 문구</dt>
                <dd className="min-w-0 whitespace-pre-line break-words text-right font-medium text-ink-800">
                  {record.cardText}
                </dd>
              </div>
            )}
            {isCard && (
              <>
                <div className="flex justify-between gap-4">
                  <dt className="text-ink-400">시안 상태</dt>
                  <dd data-testid="receipt-proof-status" className="font-semibold text-amber-700">
                    {CARD_PROOF_STATUS_LABEL[record.proofStatus]}
                  </dd>
                </div>
                {goodsRows.map((row) => (
                  <div key={row.label} className="flex justify-between gap-4">
                    <dt className="shrink-0 text-ink-400">{row.label}</dt>
                    <dd className="min-w-0 whitespace-pre-line break-words text-right font-medium text-ink-800">{row.value}</dd>
                  </div>
                ))}
                {record.cardInfo && hasCardInfo(record.cardInfo) && (
                  <div className="flex justify-between gap-4">
                    <dt className="shrink-0 text-ink-400">명함 정보</dt>
                    <dd className="min-w-0 whitespace-pre-line break-words text-right font-medium text-ink-800">
                      {[
                        [record.cardInfo.name, record.cardInfo.title, record.cardInfo.company].filter(Boolean).join(' · '),
                        record.cardInfo.industry ? `업종 ${record.cardInfo.industry}` : '',
                        record.cardInfo.brandDescription ? `브랜드 설명 ${record.cardInfo.brandDescription}` : '',
                        record.cardInfo.englishName ? `영문명 ${record.cardInfo.englishName}` : '',
                        record.cardInfo.mood ? `원하는 분위기 ${record.cardInfo.mood}` : '',
                        record.cardInfo.phone,
                        ...(record.cardInfo.extraContacts ?? []).map((row) => `${EXTRA_CONTACT_LABEL[row.kind]} ${row.value}`),
                        record.cardInfo.email,
                        record.cardInfo.address,
                        licenseText(record.cardInfo.license),
                        record.cardInfo.proofSource === 'ai' && !record.cardInfo.fileUse
                          ? `시안 방식 ${AI_PROOF_MODE_LABEL[record.cardInfo.aiMode ?? 'auto']} (주문당 ${AI_PROOF.credits}회)`
                          : '',
                        record.cardInfo.backDesign ? `추천 뒷면 ${cardBackLabel(record.cardInfo.backDesign)}` : '',
                        record.cardInfo.manualRequest ? `직접 요청 ${record.cardInfo.manualRequest}` : '',
                        record.cardInfo.fileUse ? `명함 파일 ${cardFileUseLabel(record.cardInfo)}` : '',
                        record.cardInfo.photoBase ? `명함 사진 바탕 ${CARD_PHOTO_BASE_LABEL[record.cardInfo.photoBase]}` : '',
                      ]
                        .filter(Boolean)
                        .join('\n')}
                    </dd>
                  </div>
                )}
              </>
            )}
            <div className="flex justify-between gap-4">
              <dt className="text-ink-400">주문 상태</dt>
              <dd className="font-semibold text-brand-700">{ORDER_STATUS_LABEL[record.status]}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-ink-400">결제 상태</dt>
              <dd className="font-semibold text-amber-700">
                {PAYMENT_STATUS_LABEL[record.paymentStatus]} · {PAYMENT_METHOD_LABEL[record.paymentMethod]}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="shrink-0 text-ink-400">출고 예정</dt>
              <dd className="min-w-0 break-words text-right font-semibold text-mint">
                {isCard
                  ? record.proofStatus === 'confirmed'
                    ? `시안 확정 완료 · ${formatDateLabel(record.dueShipDate)}까지`
                    : leadLabel
                  : `${speed.emoji} ${speed.short} · ${formatDateLabel(record.dueShipDate)}까지`}
              </dd>
            </div>
            {record.customerRequest && (
              <div className="flex justify-between gap-4">
                <dt className="shrink-0 text-ink-400">요청 사항</dt>
                <dd className="min-w-0 break-words text-right font-medium text-ink-800">{record.customerRequest}</dd>
              </div>
            )}
          </dl>

          <div className="mt-4 rounded-xl bg-ink-50/80 px-4 py-3.5">
            <p className="break-words text-[11px] font-bold text-ink-600">{productLine}</p>
            <div className="mt-2 space-y-1.5 text-[11px] text-ink-600">
              <div className="flex justify-between gap-3">
                <span>
                  {isCard
                    ? `${proofProductName(record.product)} 인쇄`
                    : isInk
                      ? inkMixed
                        ? '인쇄비 (컬러·흑백 쪽수별 합산)'
                        : `인쇄비 (${won(record.pageUnitPrice)}/페이지)`
                      : `인쇄비 (${won(record.pageUnitPrice)}/페이지)`}
                </span>
                <span className="num font-semibold text-ink-800">{won(record.printCost)}</span>
              </div>
              {record.coverCost > 0 && (
                <div className="flex justify-between gap-3">
                  <span>
                    {coverText(record.coverColor, record.coverPaper, record.coverSides)} {record.coverPages}쪽 × {record.copies}부
                  </span>
                  <span className="num font-semibold text-ink-800">{won(record.coverCost)}</span>
                </div>
              )}
              {!isCard && record.bindingUnitPrice > 0 && (
                <div className="flex justify-between gap-3">
                  <span>
                    {bindingText} 제본 {won(record.bindingUnitPrice)} × {record.copies}부
                  </span>
                  <span className="num font-semibold text-ink-800">{won(record.bindingUnitPrice * record.copies)}</span>
                </div>
              )}
              {record.discount > 0 && (
                <div className="flex justify-between gap-3 text-mint">
                  <span>{record.firstOrderDiscount ? '첫 주문 할인' : '🌿 알뜰 출고 (출력·제본 10%, 배송비 제외)'}</span>
                  <span className="num font-semibold">-{won(record.discount)}</span>
                </div>
              )}
              {(record.pickup !== 'store' || record.packagingFee > 0) && (
                <div className="flex justify-between gap-3">
                  <span>
                    {isCard
                      ? '배송비 (택배 배송)'
                      : record.pickup !== 'store'
                        ? `택배비 (${record.pickup === 'gs_half' ? 'GS25 반값택배' : '우체국'}) + 포장비 ${won(record.packagingFee)}`
                        : '포장비 (방문 수령)'}
                  </span>
                  <span className="num font-semibold text-ink-800">
                    {won(record.shippingFee + record.packagingFee)}
                  </span>
                </div>
              )}
            </div>
            <div className="mt-2.5 flex items-end justify-between border-t border-dashed border-ink-200 pt-2.5">
              <span className="text-[11px] font-semibold text-ink-600">총 결제 금액</span>
              <span data-testid="receipt-total" className="num text-xl font-extrabold text-ink-900">
                {won(record.totalPrice)}
              </span>
            </div>
            <p data-testid="receipt-vat" className="num mt-1 text-right text-[11px] text-ink-600">
              {vatSplitText(record.totalPrice)}
            </p>
          </div>

          <p className="mt-4 break-words rounded-lg bg-amber-50 px-3 py-2.5 text-[11px] leading-relaxed text-amber-800">
            {storeMode === 'demo' ? (
              <>
                <strong className="font-bold">시험 운영 중</strong> — 이 주문은 이 브라우저에만 저장됐고 카피박스로 전송되지
                않았습니다. {PAYMENT_WINDOW_NOTE}
              </>
            ) : (
              <>주문이 저장됐습니다. 결제가 확인되면 인쇄를 시작합니다.</>
            )}
            <br />
            <span className="num">고객 ID: {record.customerId}</span>
          </p>
        </div>
      </div>

      {isCard && (
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-[11px] leading-relaxed text-amber-900">
          <p className="font-bold">{proofProductName(record.product)}{goods ? '는' : '은'} 시안 확인 후 인쇄합니다</p>
          <p className="mt-1">
            {goods ? (record.goodsText?.make === 'file' ? '올려 주신 파일로 만든 시안을' : '고르신 디자인으로 만든 시안을') : record.cardInfo?.design ? '꾸며 주신 명함으로 만든 시안을' : record.cardInfo?.fileUse === 'print' ? '올려 주신 파일로 만든 시안을' : 'AI가 만든 시안을'} 보내 드리면 <strong className="font-semibold">내 주문 이력</strong>에서 고르고{' '}
            <strong className="font-semibold">[시안 확정(OK)]</strong>를 눌러 주세요. 확정 후 인쇄가 시작되어 영업일 {goods ? GOODS_LEAD[goods].text : '2~3일'} 내 출고됩니다.
          </p>
          <p className="mt-1 font-semibold">{record.cardInfo?.proofSource === 'ai' ? `※ ${AI_CREDIT_NOTICE}` : CARD_PROOF.revisionNotice}</p>
          <p className="mt-1">{CARD_PROOF.confirmWarning}</p>
        </div>
      )}

      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <button type="button" onClick={onViewHistory} data-testid="receipt-history-link" className="btn-ghost flex-1">
          내 주문 이력 보기
        </button>
        <button type="button" onClick={onReset} data-testid="reset-quote" className="btn-ghost flex-1">
          새 견적 내기
        </button>
      </div>
      <p className="mt-3 text-center text-[11px] text-ink-400">
        문의: [문의 게시판] · 메일 {STORE.email}
      </p>
    </div>
  );
}
