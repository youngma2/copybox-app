/**
 * 명함 시안 문구 만들기
 *
 * · [시안 제작 요청] — 고객이 남긴 정보·옵션·분위기를 한 장의 요청서로 묶어 복사합니다.
 *   (앱이 메시지를 대신 보내지 않고, 사장님이 복사해 3060에서 시안을 만들 때 붙여 넣습니다. 예전 방식 주문만)
 * · [고객 안내 문구] · [고객 메일 쓰기] — 사장님이 시안을 확인한 뒤 고객에게 보내는 안내입니다.
 *   메일은 `mailto:` 링크로 작성 창만 열고 절대 자동 발송하지 않습니다.
 */

import { flyerPaper, flyerSize, goodsLeadLabel, goodsNote, goodsSpecText, isGoods, proofProductName, type GoodsKind } from '../config/goods';
import { BUSINESS } from '../config/store';
import {
  CARD_PROOF,
  CARD_PROOF_STATUS_LABEL,
  cardPrintOption,
  cardSheetLabel,
  cardSizeOption,
  revisionCounterLabel,
  cardFileUseLabel,
} from '../config/business-card';
import { AI_CREDIT_NOTICE, PROOF_PRINT_SPEC } from '../config/ai-proof';
import { isAiOrder } from './ai-proof';
import type { CardProofLog } from './storage/types';
import type { Order, Customer } from './storage/types';
import { formatOrderDate } from './order';
import { formatDateLabel } from './describe';

type OrderLike = Order & { customer?: Customer | null };

/** 고객이 시안을 확인할 주소 — 그 주문만 열리는 링크(useOrderLink)를 받지 못했을 때 씁니다. 다른 기기에서는 연락처를 적어야 열립니다. */
export function proofCheckLink(orderNumber?: string): string {
  if (typeof window === 'undefined') return '';
  const base = `${window.location.origin}${window.location.pathname}#/history`;
  return orderNumber ? `${base}?order=${encodeURIComponent(orderNumber)}` : base;
}

/** 시안 버전 목록 (v1, v2 …) */
export function proofVersions(logs: CardProofLog[]): CardProofLog[] {
  return logs.filter((log) => log.kind === 'proof');
}

export function latestProof(logs: CardProofLog[]): CardProofLog | null {
  const proofs = proofVersions(logs);
  return proofs.length > 0 ? proofs[proofs.length - 1] : null;
}

export function revisionLogs(logs: CardProofLog[]): CardProofLog[] {
  return logs.filter((log) => log.kind === 'revision');
}

/** 시안 횟수 안내 — 새 주문은 총 3번, 예전 방식 주문은 수정 2회 */
function proofCountNotice(order: OrderLike): string {
  return isAiOrder(order) ? AI_CREDIT_NOTICE : CARD_PROOF.revisionNotice.replace('※ ', '');
}

/** 고른 옵션 줄 — 상품마다 */
function optionLines(order: OrderLike, joined: boolean): string[] {
  if (order.goods) return [`· 고른 것: ${goodsSpecText(order.goods)}`];
  return [
    ...(joined
      ? [`· 용지/인쇄 면: ${cardSheetLabel(order.cardPaper)} · ${cardPrintOption(order.cardPrint).label} · ${order.cardQty}매`]
      : [`· 용지: ${cardSheetLabel(order.cardPaper)} · ${order.cardQty}매`, `· 인쇄: ${cardPrintOption(order.cardPrint).label}`]),
    `· 규격: ${spaceSpec(order)}`,
  ];
}

function spaceSpec(order: OrderLike) {
  const size = cardSizeOption(order.cardSize);
  return `${size.workWidthMm}×${size.workHeightMm}mm 작업 / ${size.widthMm}×${size.heightMm}mm 재단 / CMYK`;
}

/** 복사·문자·카톡으로 보낼 시안 확인 안내 문구 (사장님 [확인] 후) */
export function buildCardProofGuideText(order: OrderLike, logs: CardProofLog[], link: string | null): string {
  const proof = latestProof(logs);
  const version = proof?.version ? `v${proof.version}` : 'v1';
  return [
    `[카피박스] ${proofProductName(order.product)} 시안 확인 요청 - ${order.orderNumber}`,
    '',
    `${order.customer?.name ?? '고객'}님, 요청하신 ${proofProductName(order.product)} 시안(${version})이 준비되었습니다.`,
    `▶ 확인 링크: ${link ?? proofCheckLink(order.orderNumber)}`,
    '',
    '· 위 링크를 누르면 로그인 없이 이 주문의 시안이 열립니다. 다른 분께 보내지 마세요.',
    `· ${proofCountNotice(order)}`,
    `· ${CARD_PROOF.confirmWarning}`,
    '',
    `· 주문번호: ${order.orderNumber}`,
    ...optionLines(order, true),
    '',
    '카피박스',
  ].join('\n');
}

/** [고객 메일 쓰기] — 메일 작성 창만 엽니다 (자동 발송 없음) */
export function buildCardProofMail(order: OrderLike, logs: CardProofLog[], link: string | null): { to: string; subject: string; body: string } {
  const proof = latestProof(logs);
  const version = proof?.version ? `v${proof.version}` : 'v1';
  const to = order.customer?.email ?? '';
  const subject = `[카피박스] ${proofProductName(order.product)} 시안 확인 요청 - ${order.orderNumber}`;
  const body = [
    `${order.customer?.name ?? '고객'}님, 안녕하세요. 카피박스입니다.`,
    '',
    `요청하신 ${proofProductName(order.product)} 시안(${version})이 준비되어 보내 드립니다.`,
    '',
    '▶ 주문번호: ' + order.orderNumber,
    '▶ 시안 버전: ' + version,
    '▶ 시안 확인 링크: ' + (link ?? proofCheckLink(order.orderNumber)),
    '',
    '링크를 열면 시안 미리보기와 [시안 확정(OK)] 버튼이 있습니다. 로그인 없이 열리니 다른 분께 보내지 마세요.',
    `· ${CARD_PROOF.confirmWarning}`,
    `· ${proofCountNotice(order)}`,
    '',
    ...optionLines(order, false),
    '',
    '감사합니다.',
    '',
    `${BUSINESS.brand} (운영: ${BUSINESS.company}) · 대표 ${BUSINESS.ceo} · 사업자등록번호 ${BUSINESS.bizNo}`,
    `${BUSINESS.address} · 전화 ${BUSINESS.phone} · 메일 ${BUSINESS.email}`,
  ].join('\n');
  return { to, subject, body };
}

/** mailto: 주소 — 본문이 길어도 잘리지 않게 인코딩합니다. */
export function mailtoHref(mail: { to: string; subject: string; body: string }): string {
  const params = new URLSearchParams({ subject: mail.subject, body: mail.body });
  return `mailto:${encodeURIComponent(mail.to)}?${params.toString().replace(/\+/g, '%20')}`;
}

/**
 * [시안 제작 요청] — 고객 입력 정보 + 선택 옵션 + 수정 요청 원문 + 인쇄 규격을
 * 한 장의 요청서로 묶어 복사합니다. 3060에서 시안을 만들 때 그대로 붙여 넣습니다.
 */
export function buildCardProofRequestSpec(order: OrderLike, logs: CardProofLog[]): string {
  if (isGoods(order.product)) return goodsRequestSpec(order, order.product, logs);
  const info = order.cardInfo;
  const revisions = revisionLogs(logs);
  const proofs = proofVersions(logs);
  const english = info?.englishName?.trim();
  const lines: string[] = [
    '[카피박스 · 명함 시안 요청서]',
    `주문번호: ${order.orderNumber}`,
    `접수일시: ${formatOrderDate(order.createdAt)}`,
    '',
    '[고객 정보]',
    `· 성함: ${info?.name || order.customer?.name || '-'}`,
    `· 직함: ${info?.title || '-'}`,
    `· 영문명: ${english || '없음'}`,
    `· 회사/상호: ${info?.company || '-'}`,
    `· 업종: ${info?.industry || '-'}`,
    `· 회사/브랜드 설명: ${info?.brandDescription || '-'}`,
    `· 원하는 명함 분위기: ${info?.mood || '-'}`,
    `· 연락처: ${info?.phone || order.customer?.phone || '-'}`,
    `· 이메일: ${info?.email || order.customer?.email || '-'}`,
    `· 주소: ${info?.address || order.address || '-'}`,
    '',
    ...(info?.fileUse ? [`· 명함 파일: ${cardFileUseLabel(info)}`, ''] : []),
    '[선택 옵션]',
    `· 용지: ${cardSheetLabel(order.cardPaper)}`,
    `· 인쇄: ${cardPrintOption(order.cardPrint).label}`,
    `· 수량: ${order.cardQty ?? 200}매 (200매 단위)`,
    '· 수령: 택배 배송 (배송비 3,000원)',
    '',
    '[인쇄 규격]',
    `· 작업 사이즈: ${cardSizeOption(order.cardSize).workWidthMm}×${cardSizeOption(order.cardSize).workHeightMm}mm`,
    `· 재단 사이즈: ${cardSizeOption(order.cardSize).widthMm}×${cardSizeOption(order.cardSize).heightMm}mm`,
    '· 색상 모드: CMYK',
    `· 재단 여유: 사방 ${cardSizeOption(order.cardSize).bleedMm}mm (배경은 작업 사이즈 끝까지, 글자·로고는 재단선 안쪽)`,
    `· 300dpi 이상 · 검정 글자 K100(먹 1도) · ICC Japan Color 2001 Coated · 총 잉크량 ${PROOF_PRINT_SPEC.maxInkPercent}% 이하 · 오버프린트 없음`,
    '· 확정 파일 2개: 시안용(글꼴 살아 있음, 다시 고칠 때) + 인쇄용(글자 전부 아웃라인, 파일 이름 _인쇄용)',
    '',
    '[명함 문구 · 요청]',
    order.cardText?.trim() || '-',
    order.customerRequest?.trim() ? `주문 메모: ${order.customerRequest.trim()}` : '',
    '',
    `[수정 요청 원문] (${revisionCounterLabel(order.proofRevisionCount)})`,
    ...(revisions.length
      ? revisions.map((log, index) => `${index + 1}차 (${formatOrderDate(log.createdAt)}): ${log.body ?? '-'}`)
      : ['- 없음']),
    '',
    '[시안 이력]',
    ...(proofs.length
      ? proofs.map(
          (log) => `· v${log.version ?? '?'} (${formatOrderDate(log.createdAt)}) ${log.proofFileName ?? ''}`.trim(),
        )
      : ['· 아직 시안 없음']),
    `· 시안 상태: ${CARD_PROOF_STATUS_LABEL[order.proofStatus]}`,
    order.proofConfirmedAt
      ? `· 시안 확정: ${formatOrderDate(order.proofConfirmedAt)} (v${order.proofConfirmedVersion ?? '-'})`
      : '· 시안 확정: 아직',
    '',
    '[요청]',
    '· 위 내용으로 명함 시안 1안(앞면·뒷면)을 만들어 주세요.',
    '· 미리보기 이미지(PNG)와 인쇄용 파일(PDF)을 함께 받을 수 있게 해 주세요.',
    `· [출고 기준] ${CARD_PROOF.leadLabel}`,
  ];
  return lines.filter((line) => line !== undefined).join('\n');
}

/** 봉투·전단지 시안 요청서 */
function goodsRequestSpec(order: OrderLike, kind: GoodsKind, logs: CardProofLog[]): string {
  const revisions = revisionLogs(logs);
  const { goods, goodsText } = order;
  return [
    `[카피박스 · ${proofProductName(kind)} 시안 요청서]`,
    `주문번호: ${order.orderNumber}`,
    `접수일시: ${formatOrderDate(order.createdAt)}`,
    '',
    '[고른 것]',
    `· ${goods ? goodsSpecText(goods) : '-'}`,
    '',
    '[넣을 내용]',
    ...goodsNote(kind, goodsText).map((line) => `· ${line}`),
    order.customerRequest?.trim() ? `주문 메모: ${order.customerRequest.trim()}` : '',
    '',
    '[인쇄 규격]',
    ...(goods?.type === 'flyer'
      ? [`· 작업 사이즈: ${flyerSize(goods.size).widthMm + flyerPaper(goods.paper).bleedMm * 2}×${flyerSize(goods.size).heightMm + flyerPaper(goods.paper).bleedMm * 2}mm`]
      : ['· 인쇄소 칼선에 맞춰 작업, 바깥면 한 면 인쇄']),
    '· CMYK · 300dpi 이상 · 총 잉크량 235% 이하 · 글자 전부 아웃라인',
    '',
    `[수정 요청 원문] (${revisionCounterLabel(order.proofRevisionCount)})`,
    ...(revisions.length ? revisions.map((log, index) => `${index + 1}차 (${formatOrderDate(log.createdAt)}): ${log.body ?? '-'}`) : ['- 없음']),
    '',
    `· [출고 기준] ${goodsLeadLabel(kind)}`,
  ].join('\n');
}

/** 화면 표시용: "v2 · 2026년 11월 28일 (금) 오후 3:10" */
export function proofVersionLabel(log: CardProofLog): string {
  const version = log.version ? `v${log.version}` : '시안';
  return `${formatDateLabel(log.createdAt)} ${new Date(log.createdAt).toLocaleTimeString('ko-KR', {
    hour: '2-digit',
    minute: '2-digit',
  })} · ${version}`;
}
