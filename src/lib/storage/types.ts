/**
 * 저장소 공통 타입 — 화면은 이 타입과 CopyboxStore 창구만 알고,
 * 실제 저장 위치(localStorage 시안 / Supabase+R2)는 lib/storage/index.ts 가 고릅니다.
 */

import type { GoodsSpec, GoodsText } from '../../config/goods';
import type { BodyPaper } from '../../config/paper';
import type { AccountProvider } from '../auth';
import type { Quote } from '../quote';
import type { OrderStatus, PaymentMethod, PaymentStatus } from '../../config/status';
import type { DeliverySpeed, PickupMethod } from '../../config/delivery';
import type {
  CardInfo,
  CardPaper,
  CardPrintMode,
  CardProofStatus,
  CardSize,
} from '../../config/business-card';
import type { ProofProgress } from '../proof-progress';
import type { AiProofJobKind, AiProofJobStatus, AiProofMode } from '../../config/ai-proof';
import type { BindingId, ColorMode, CoverColor, CoverPaper, PaperSize, ProductKind, Sides } from '../../config/pricing';

export type { CardInfo, CardPaper, CardPrintMode, CardProofStatus, CardSize };

export type StoreMode = 'demo' | 'supabase';

export interface Customer {
  id: string;
  authUserId: string | null;
  name: string;
  phone: string;
  email: string | null;
  provider: AccountProvider;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

/**
 * body·cover = 인쇄할 파일 / logo·sample = AI 시안용 로고·기존 명함 사진
 * print·design = 확정 뒤 PC가 늘 함께 만드는 파일 2개(사장님만):
 *   print = 인쇄용(인쇄소 접수용, 글자 전부 아웃라인) · design = 시안용(글꼴 살아 있음, 다시 고칠 때)
 */
export type OrderFileRole = 'body' | 'cover' | 'logo' | 'sample' | 'back' | 'print' | 'design';

/** 보정한 로고에서 찾은 글줄. 자리와 크기는 그림에 대한 비율(0~1)이고 글씨가 칠해진 곳에 딱 맞습니다 */
export interface LogoTextLine {
  x: number;
  y: number;
  w: number;
  h: number;
  /** 글씨만 지운 그림에서 오려 넣을 자리 [x, y, w, h]. 없으면 앱이 글줄 둘레를 잡습니다 */
  area?: [number, number, number, number];
  /** #rrggbb */
  color: string;
  /** 읽은 글자. 못 읽었으면 빈 글자 */
  text: string;
  /** 키운 그림에서 글자가 잘 보임 */
  clear: boolean;
  /** 곧은 글이고 바탕을 깨끗하게 메울 수 있어 글꼴로 다시 넣을 수 있음 */
  canType: boolean;
}

/** 작은 로고 보정 부탁과 결과 */
export interface LogoEnhanceJob {
  id: string;
  /** off = 매장 PC가 꺼져 있거나 아직 연결 전 */
  status: 'waiting' | 'done' | 'failed' | 'off';
  /** 보정한 PNG 주소 */
  image?: string;
  /** 글씨만 지운 PNG 주소. image 와 크기가 같습니다 */
  clean?: string;
  lines?: LogoTextLine[];
  /** 데모의 견본 — AI가 보정한 것이 아님 */
  sample?: boolean;
}

/** 주문서에서 올린 파일 한 개 (저장소에 넘기는 정보) */
export interface OrderFileInput {
  name: string;
  size: number;
  pages: number | null;
  raw?: File | null;
  role: OrderFileRole;
}

export interface OrderFile {
  id: string;
  orderId: string;
  customerId: string;
  fileName: string;
  fileSize: number | null;
  pageCount: number | null;
  storagePath: string | null;
  /** 본문 파일(한 권으로 묶는 파일) / 표지 파일 */
  role: OrderFileRole;
  /** 한 권으로 묶는 순서 (본문 1, 2, 3… · 표지는 표지끼리 1, 2…) */
  sortOrder: number;
  /** 사장님 [보관] 체크 — 4개월 파기에서 제외, 마지막 주문 3년 뒤·탈퇴 때 지움 */
  retain: boolean;
  /** 원본이 3060·NAS에만 있음 — 열면 3060이 꺼내 올 때까지 조금 걸립니다 */
  inVault?: boolean;
  createdAt: string;
}

/** 방문 수령 보관 사진 (주문당 최대 2장) */
/** 부칠 때 적은 실제 택배 기록 + 그때의 어림 (택배 예측 맞추기) */
export interface ParcelRecord {
  actualBoxes: number;
  /** 실제 전체 무게 (g, 상자 모두 더한 것) */
  actualGrams: number;
  /** 실제 낸 택배비 (원) */
  actualFee: number;
  /** 적을 때의 어림 (그때 기준값으로 계산) */
  estimate: { boxes: number; perBoxGrams: number; grams: number; envelope: boolean; fee: number };
  recordedAt: string;
}

export interface ParcelRecordInput {
  actualBoxes: number;
  actualGrams: number;
  actualFee: number;
  estimate: ParcelRecord['estimate'];
}

/** [찾으러 오세요] 문자 기록 — 문구와 전화번호는 남기지 않습니다. */
export interface ReadySms {
  id: string;
  status: 'sending' | 'accepted' | 'delivered' | 'failed' | 'unknown';
  detail: string;
  createdAt: string;
}

export interface ReadySmsInput {
  requestId: string;
  /** 화면에 보인 받는 번호 — 저장된 번호와 다르면 보내지 않습니다. */
  phone: string;
  text: string;
  /** 이미 보낸 것을 알고 한 통 더 보냄 */
  again: boolean;
}

export interface PickupPhoto {
  id: string;
  orderId: string;
  customerId: string;
  /** 시안 모드에서는 브라우저에 저장한 data URL, 운영 모드에서는 R2 경로 */
  photoUrl: string;
  caption: string | null;
  createdAt: string;
}

/** 취소 이유 — change_mind 손님(접수 전) · requested 손님 요청을 받아 줌 · rejected 제작 거절 · fault 카피박스 잘못 */
export type CancelReason = 'change_mind' | 'requested' | 'rejected' | 'fault';

/** 취소한 뒤 환불 — done 환불함 · pending 처리 중 · none 결제 전이라 돌려줄 돈이 없음 */
export type CancelRefund = 'done' | 'pending' | 'none';

export interface Order {
  id: string;
  orderNumber: string;
  customerId: string;
  status: OrderStatus;
  product: ProductKind;
  paperSize: PaperSize;
  colorMode: ColorMode;
  sides: Sides;
  pages: number;
  /** 안료 잉크 혼합 주문의 컬러 쪽수 (1부 기준) */
  colorPages: number | null;
  /** 안료 잉크 혼합 주문의 흑백 쪽수 (1부 기준) */
  monoPages: number | null;
  /** 혼합 — 컬러로 뽑는 쪽 번호 (본문을 이어 붙인 순서, 1부터). 직접 적은 쪽수·예전 주문은 null */
  colorPageList: number[] | null;
  /** 혼합 — 색이 있지만 손님이 흑백으로 뽑기로 한 쪽 번호. 없으면 null */
  grayPageList: number[] | null;
  copies: number;
  binding: BindingId;
  cardPaper: CardPaper | null;
  cardPrint: CardPrintMode | null;
  /** 명함 재단 규격 — 90×50(표준) / 86×52(카드형) */
  cardSize: CardSize | null;
  cardQty: number | null;
  cardText: string | null;
  /** 명함에 넣는 고객 정보 (성함·직함·회사·연락처·이메일·주소) */
  cardInfo: CardInfo | null;
  /** 봉투·전단지에서 고른 것과 넣을 내용 — 다른 상품은 null */
  goods: GoodsSpec | null;
  goodsText: GoodsText | null;
  /** 시안 확인 상태 — 주문 상태(5단계)와 별도로 관리합니다. */
  proofStatus: CardProofStatus;
  /** 고객이 요청한 시안 수정 횟수 (0~2) */
  proofRevisionCount: number;
  /** 고객이 [시안 확정(OK)]를 누른 시각 */
  proofConfirmedAt: string | null;
  /** 고객이 확정한 시안 버전 (v1, v2 …) */
  proofConfirmedVersion: number | null;
  /** AI 시안 — 고객이 쓴 시안 횟수 (총 AI_PROOF.credits 회). 예전 방식 주문은 0 */
  aiCreditsUsed: number;
  /** 3060이 확정 파일(시안용·인쇄소 접수용 PDF)을 3060 안에 다 만든 시각 — 파일은 카피박스에 없음 */
  pcReadyAt?: string | null;
  /** 영민님이 3060에서 [접수함](인쇄소 접수)을 누른 시각 */
  pcReceivedAt?: string | null;
  /** 사장님이 [접수]를 누른 시각 — 이때부터 인쇄 파일이 나오고 손님이 바로 취소할 수 없습니다 */
  acceptedAt: string | null;
  cancelReason: CancelReason | null;
  /** 접수 뒤 손님이 보낸 취소 요청 (주문마다 한 번) */
  cancelRequestedAt: string | null;
  cancelRequest: string | null;
  cancelRefusedAt: string | null;
  cancelRefusal: string | null;
  pageUnitPrice: number;
  bindingUnitPrice: number;
  /** 한 권 최대를 넘지만 손님이 [한 권으로 만들기]를 고른 주문 */
  singleVolume: boolean;
  /** 여러 권으로 나눌 때 마지막 권을 뺀 권마다 끝쪽 — 한 권이면 null */
  volumeEnds: number[] | null;
  /** 본문 용지 — 명함과 용지를 고르기 전의 옛 주문은 null */
  bodyPaper: BodyPaper | null;
  /** 표지 따로 — none / color / mono */
  coverColor: CoverColor;
  /** 표지 용지 — 표지 없음과 표지 용지를 고르기 전의 옛 주문은 null */
  coverPaper: CoverPaper | null;
  /** 표지 단면·양면 — 표지 없음과 옛 주문은 null */
  coverSides: Sides | null;
  /** 표지 쪽수 (1부 기준) */
  coverPages: number;
  /** 표지 금액 합계 */
  coverCost: number;
  printCost: number;
  discount: number;
  /** 할인 금액이 첫 주문 할인인지 (아니면 알뜰 출고) */
  firstOrderDiscount: boolean;
  shippingFee: number;
  packagingFee: number;
  totalPrice: number;
  deliverySpeed: DeliverySpeed;
  dueShipDate: string;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  paymentConfirmedAt: string | null;
  customerRequest: string | null;
  pickup: PickupMethod;
  address: string | null;
  /** 출고·배송 완료 4개월 뒤 PDF 원본 파기 예정 시각 */
  pdfPurgeAt: string | null;
  /** 부칠 때 적은 실제 무게·상자·택배비 (없으면 null) */
  parcelRecord: ParcelRecord | null;
  /** 방문 수령: 손님이 건네받은 물건 사진을 보고 [받았어요]를 누른 시각 */
  pickupConfirmedAt: string | null;
  /** 완성 사진을 마지막으로 올린 시각 (사진이 파기돼도 남음) */
  pickupPhotoAt: string | null;
  /** 사장님이 [찾으러 오세요 알리기]를 마지막으로 누른 시각 */
  readyNoticeAt: string | null;
  /** (명함) 손님이 주문 때 고른 파일·시안 보관 동의 */
  fileRetentionConsent: boolean;
  /** 손님이 주문 때 고른 (선택) 주문 정보 보관 동의 */
  infoRetentionConsent: boolean;
  /** 명함 재주문 — 지난 확정 시안을 다시 쓰려는 원래 주문 id (같은 손님·보관된 시안만) */
  reorderOf: string | null;
  createdAt: string;
  updatedAt: string;
  files: OrderFile[];
  pickupPhotos: PickupPhoto[];
}

/** 비회원 조회로 연 주문 하나 — 올린 파일은 들어 있지 않습니다(주문한 브라우저에서만 받음). */
export interface GuestOrder {
  order: Order;
  logs: CardProofLog[];
}

export const LOOKUP_ERROR: Record<'mismatch' | 'locked' | 'link', string> = {
  mismatch: '주문번호와 연락처가 맞는 주문을 찾지 못했어요. 주문할 때 적은 것과 같은지 확인해 주세요.',
  locked: '여러 번 맞지 않아 잠시 잠갔어요. 15분 뒤에 다시 해 주세요.',
  link: '이 링크로는 주문을 열 수 없어요. 보관 기간이 끝났거나 주소가 잘렸을 수 있어요. 주문번호로 찾아 주세요.',
};

export interface OrderWithCustomer extends Order {
  customer: Customer | null;
  /** 아직 답하지 않은 손님 문의가 있는지 */
  needsReply: boolean;
}

/** 손님 ↔ 사장님 짧은 메시지 (주문별 보존) */
export interface OrderMessage {
  id: string;
  orderId: string;
  customerId: string;
  author: 'customer' | 'admin';
  body: string;
  createdAt: string;
  /** 손님 글: 사장님이 답글 없이 [확인함]을 누른 시각 */
  checkedAt: string | null;
}

/**
 * 명함 시안 타임라인 — 덮어쓰지 않고 쌓기만 합니다(append-only).
 *
 * kind
 *   note     : 주문 접수 시 고객이 남긴 주문 메모·명함 문구 (첫 기록)
 *   request  : 사장님이 시안 제작을 요청한 기록 (요청서 원문)
 *   proof    : 사장님이 받은 시안을 등록 (version = v1, v2, v3 …) — 고객에게는 아직 비공개
 *   approve  : 사장님이 시안을 확인하고 고객 시안 확인 링크를 열어 준 기록
 *   revision : 고객의 수정 요청 원문 (몇 번째 요청인지는 body와 version으로 남깁니다)
 *   confirm  : 고객이 [시안 확정(OK)]를 누른 시각과 확정한 시안 버전
 */
/** final = 3060이 확정을 끝내고 올린 확정 그림(진짜 정보 · 워터마크). 확정 PDF는 3060 안에만 있음 */
export type CardProofLogKind = 'note' | 'request' | 'proof' | 'approve' | 'revision' | 'confirm' | 'final' | 'repick';

export interface CardProofLog {
  id: string;
  orderId: string;
  customerId: string;
  kind: CardProofLogKind;
  /** 시안 버전 (proof = 올린 시안, confirm = 확정한 시안, revision = 요청 당시 시안) */
  version: number | null;
  /** 수정 요청 원문 · 주문 메모 */
  body: string | null;
  /** 시안 파일 — 시안 모드는 브라우저에 담는 data URL, 운영은 R2 경로 */
  proofUrl: string | null;
  proofFileName: string | null;
  /** image | pdf */
  proofFileType: string | null;
  /** 사장님 [보관] 체크 — 마지막 주문 3년 뒤·탈퇴 때 지움 */
  retain: boolean;
  /** AI 시안 — 같은 버전 안의 몇 번째 시안인지 (1~4). 예전 방식은 null */
  variant: number | null;
  /** 3060 시안 뒷면 그림 주소 (양면일 때). 운영은 R2 서명 주소(1시간) */
  backUrl?: string | null;
  /** 3060 시안 정보 — draft(묶음:시안)·layout·marks(가짜 글자 자리) 등 */
  meta?: Record<string, unknown> | null;
  actor: 'customer' | 'admin' | 'system';
  createdAt: string;
}

/** 매장 PC(로컬 AI)에 맡긴 작업 한 건 */
export interface AiProofJob {
  id: string;
  orderId: string;
  kind: AiProofJobKind;
  status: AiProofJobStatus;
  /** 시안 받은 방법 (인쇄 PDF 작업은 null) */
  mode: AiProofMode | null;
  /** 고객 시안 횟수에서 뺐는지 (고객이 받은 회차 = true, 사장님 [다시 만들기] = false) */
  charged: boolean;
  /** 다시 받기 요청 내용 · 사장님 메모 */
  note: string | null;
  /** 인쇄 PDF 작업 — 고객이 고른 시안 (버전·몇 번째) */
  chosenVersion: number | null;
  chosenVariant: number | null;
  attempts: number;
  error: string | null;
  claimedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
}

/** 매장 PC 연결 상태 */
export interface PcStatus {
  lastSeenAt: string | null;
  /** PC가 알려 준 이름·버전 (예: 작업홈 v0.16.33) */
  agent: string | null;
}

export interface CardProofLogInput {
  orderId: string;
  kind: CardProofLogKind;
  version?: number | null;
  body?: string | null;
  proofUrl?: string | null;
  proofFileName?: string | null;
  proofFileType?: string | null;
  variant?: number | null;
  meta?: Record<string, unknown> | null;
  actor: 'customer' | 'admin' | 'system';
}

/** 배송 완료 주문에만 남길 수 있는 리뷰 */
export interface Review {
  id: string;
  orderId: string;
  customerId: string;
  rating: number;
  body: string;
  photoUrl: string | null;
  /** 사진 명함을 받고 쓴 후기 — 공개 화면에 표시합니다 */
  photoCard: boolean;
  visible: boolean;
  adminReply: string | null;
  adminReplyAt: string | null;
  createdAt: string;
}

export interface StatusHistory {
  id: string;
  orderId: string;
  customerId: string;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  changedBy: string | null;
  note: string | null;
  createdAt: string;
}

export interface CreateOrderInput {
  customerId: string;
  quote: Quote;
  customerRequest: string;
  pickup: PickupMethod;
  address: string;
  /** 본문 파일(순서대로) + 표지 파일 — 이 순서대로 한 권으로 묶습니다. */
  files: OrderFileInput[];
  paymentMethod: PaymentMethod;
  /** 주문 제작 취소·환불 제한에 동의한 시각 (ISO) — 주문서 [필수] 체크 */
  refundConsentAt: string;
  /** 파일 저작권 확인에 체크한 시각 (ISO) — 파일이 있으면 [필수], 없으면 빈 값 */
  copyrightConfirmedAt?: string;
  /** (명함만) 파일·시안 보관 동의 — 재주문용, 정보 보관(infoRetentionConsent)에도 동의했을 때만 */
  fileRetentionConsent?: boolean;
  /** (선택) 이름·연락처·주소·주문 내역 보관 동의 */
  infoRetentionConsent?: boolean;
  /** 명함 재주문 — '지난번 확정 시안과 같게'를 고른 원래 주문 id */
  reorderOf?: string | null;
  /** 파일 업로드 진행률 (0~1) — 운영 모드에서 R2 로 올릴 때 */
  onUploadProgress?: (ratio: number) => void;
}

/** 주문은 저장됐지만 파일 업로드가 실패했을 때 함께 돌려주는 안내 */
export interface CreatedOrder extends Order {
  uploadWarning?: string;
}

/** DB 전체 백업 한 번의 기록 (매장 PC 백업 프로그램이 남김) */
export interface DbBackupRun {
  at: string;
  ok: boolean;
  kind: 'auto' | 'manual';
  sizeBytes: number | null;
  orderCount: number | null;
  detail: string | null;
}

export interface DbBackupStatus {
  /** 가장 최근 기록 (성공·실패) */
  last: DbBackupRun | null;
  /** 가장 최근 성공 */
  lastOk: DbBackupRun | null;
}

/** 주문 파일 보관(3060·NAS) 상태 */
export interface FileVaultStatus {
  /** 두 곳에 모두 있는 파일 수 */
  kept: number;
  lastAt: string | null;
  waiting: number;
  /** 아직 못 옮긴 파일 중 가장 오래된 것의 시각 */
  waitingSince: string | null;
  /** 보관 기간이 끝나 3060·NAS에서 지울 것 (파일, 주문, 안 고른 시안, 손님) */
  deleting: number;
  deletingSince: string | null;
  /** 옮기거나 꺼내다 실패한 파일 수 */
  failed: number;
}

/** 주문·결제 사본(Cloudflare) 상태 */
export interface OrderMirrorStatus {
  enabled: boolean;
  lastSavedAt: string | null;
  /** 아직 안 보낸 주문 중 가장 오래된 것의 시각. 밀린 것이 없으면 null */
  waitingSince: string | null;
}

export interface OrderMirrorGap {
  orderNumber: string;
  customerName: string;
  totalPrice: number | null;
  orderedAt: string;
  reason: 'missing' | 'older';
}

export interface OrderMirrorCheck {
  gaps: OrderMirrorGap[];
  /** 사본에서는 탈퇴했는데 DB에는 남아 있는 손님 수 */
  withdrawnCount: number;
}

export interface OrderMirrorRestore {
  restored: string[];
  failed: string[];
  remaining: number;
  withdrawnCount: number;
}

/** 사장님 백업용 파일 한 건 */
export interface BackupFile {
  id: string;
  orderNumber: string;
  customerName: string;
  fileName: string;
  fileSize: number | null;
  createdAt: string;
  /** 파기 예정 시각 (출고·배송 완료 +4개월) */
  purgeAt: string | null;
  /** 사장님이 [보관] 체크한 파일 — 파기하지 않음 */
  retain?: boolean;
  /** 내려받을 때 이름 — 주문번호_파일명 */
  downloadName: string;
  /** 1시간 동안 쓸 수 있는 내려받기 주소 */
  url: string;
}

/** 명함 시안 파일 업로드 (사장님) — 시안 모드는 data URL, 운영은 R2 경로 */
export interface CardProofUploadInput {
  fileName: string;
  fileType: 'image' | 'pdf';
  fileUrl: string;
}

export interface ReviewInput {
  orderId: string;
  customerId: string;
  rating: number;
  body: string;
  photoUrl: string | null;
}

/** 3060·NAS에 보관한 파일을 꺼내는 중 — 잠시 뒤 다시 부르면 주소가 나옵니다 */
export class FilePreparingError extends Error {
  constructor(readonly pcOnline: boolean) {
    super(
      pcOnline
        ? '보관해 둔 파일을 꺼내고 있어요. 1~2분 뒤에 다시 눌러 주세요.'
        : '지금은 보관함이 쉬는 시간이에요. 다시 열리면 파일을 준비해 둘게요. 나중에 다시 눌러 주세요.',
    );
    this.name = 'FilePreparingError';
  }
}

export class StoreError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StoreError';
  }
}

export interface CopyboxStore {
  mode: StoreMode;
  getSessionCustomer(): Promise<Customer | null>;
  ensureCustomer(input: {
    name: string;
    phone: string;
    provider: AccountProvider;
    /** 주문 접수·시안·문의 답글을 받을 이메일 */
    email?: string | null;
  }): Promise<Customer>;
  startSession(customerId: string): Promise<void>;
  /**
   * 시험용 간편 로그인. 업체에서 받은 정보가 없으므로 이름·연락처·이메일을 비워 돌려줍니다(가짜 값을 채우지 않음).
   * 진짜 로그인을 붙이면 업체가 준 값만 채운 손님을 돌려주면 되고, 주문서가 그 값을 그대로 채웁니다.
   */
  signInDemo(provider: 'kakao' | 'naver' | 'google'): Promise<Customer>;
  /** 간편 로그인한 손님이 주문서에 적은 이름·연락처·이메일을 그 계정에 저장 (다음 주문 때 채워짐) */
  saveLoginProfile(customer: Customer, info: { name: string; phone: string; email: string }): Promise<Customer>;
  signOut(): Promise<void>;
  /** 사장님 로그인 (운영 모드: 이메일·비밀번호 + staff_members 등록 확인). 시안 모드는 바로 통과합니다. */
  signInStaff(email: string, password: string): Promise<void>;
  /** 지금 기기의 로그인이 사장님 계정인지 (시안 모드는 항상 true) */
  isStaff(): Promise<boolean>;
  listOrdersByCustomer(customerId: string): Promise<Order[]>;
  /** 비회원 조회 — 주문번호 + 연락처가 모두 맞으면 그 주문 하나만 엽니다. 여러 번 틀리면 잠깁니다. */
  lookupOrder(input: { orderNumber: string; phone: string }): Promise<GuestOrder>;
  /** 메일·문자로 보낸 주문 링크(#/o?k=열쇠)로 열기 */
  openOrderLink(key: string): Promise<GuestOrder>;
  /** 열어 둔 주문을 다시 읽습니다. 하루가 지나 닫혔으면 null */
  getGuestOrder(orderId: string): Promise<GuestOrder | null>;
  /** [조회 닫기] — 이 브라우저에 열어 둔 주문을 모두 닫습니다. */
  closeGuestOrders(): Promise<void>;
  /** 주문번호를 그 메일로 다시 보내기 — 그 메일로 된 주문이 있는지는 알려 주지 않습니다. */
  requestOrderNumbers(email: string): Promise<void>;
  /** 사장님 — 로그인 없이 그 주문만 열리는 주소. 아는 사람은 누구나 열 수 있어 그 손님에게만 보냅니다. */
  getOrderLink(orderId: string): Promise<string>;
  /** 사장님 화면 — 결제 완료(입금 대기 포함)된 주문만. 미결제 초안은 제외됩니다. */
  listAllOrders(): Promise<OrderWithCustomer[]>;
  listCustomers(): Promise<Customer[]>;
  createOrder(input: CreateOrderInput): Promise<CreatedOrder>;
  /** 지금 이 손님에게 첫 주문 할인을 보여 줄지 (켜짐·남은 자리·본인 지난 주문). 연락처·배송지는 주문을 저장할 때 확인합니다. */
  isFirstOrderOpen(): Promise<boolean>;
  /** 손님 파일이 실제로 보관되는지 (운영 모드 + 파일 Worker 연결) */
  readonly filesEnabled: boolean;
  /** 파일 내려받기 주소 (본인 파일 또는 사장님). 보관하지 않는 모드면 null, 3060에서 꺼내는 중이면 FilePreparingError */
  getFileDownloadUrl(fileId: string): Promise<string | null>;
  /** 주문 파일 원본을 화면 안에서 읽습니다 (인쇄용 파일 만들기). 원본이 없으면 null.
   *  check 는 접수 전에 컬러 쪽만 세어 볼 때 — 내려받기로 이어지지 않습니다. */
  readOrderFile(file: OrderFile, check?: boolean): Promise<Uint8Array | null>;
  /** 사장님 — 파일 [보관](파기 예외) 켜기/끄기 */
  setFileRetain(fileId: string, retain: boolean): Promise<void>;
  /** 사장님 — 명함 시안 [보관] 켜기/끄기 */
  setProofRetain(logId: string, retain: boolean): Promise<void>;
  /** 사장님 백업 — 기간(접수일 기준) 안의 보관 파일 목록과 내려받기 주소 */
  listBackupFiles(range: { from?: string; to?: string }): Promise<BackupFile[]>;
  /** 사장님 — DB 자동 백업이 잘 되고 있는지. 시안 모드는 DB가 없어 null */
  getDbBackupStatus(): Promise<DbBackupStatus | null>;
  /** 사장님 — 주문 파일이 3060·NAS로 잘 옮겨지는지. 시안 모드이거나 파일 Worker가 없으면 null */
  getFileVaultStatus(): Promise<FileVaultStatus | null>;
  /** 사장님 — 주문 사본 상태. 시안 모드이거나 파일 Worker가 없으면 null */
  getOrderMirrorStatus(): Promise<OrderMirrorStatus | null>;
  /** 사장님 — 사본에는 있는데 DB에 없거나 옛 내용인 주문 */
  checkOrderMirror(): Promise<OrderMirrorCheck>;
  /** 사장님 — 빠진 주문을 사본에서 되살리기 */
  restoreOrderMirror(): Promise<OrderMirrorRestore>;
  updateOrderStatus(orderId: string, status: OrderStatus): Promise<void>;
  /** 주문 취소와 환불 — 손님은 접수 전만, 사장님은 이유를 골라 접수 뒤에도 */
  cancelOrder(orderId: string, reason: CancelReason): Promise<CancelRefund>;
  /** 손님 — 접수 뒤 [취소 요청] */
  requestCancel(orderId: string, body: string): Promise<void>;
  /** 사장님 — 취소 요청 거절 */
  refuseCancel(orderId: string, body: string): Promise<void>;
  confirmPayment(orderId: string): Promise<void>;
  addPickupPhoto(orderId: string, photoUrl: string, caption?: string): Promise<PickupPhoto[]>;
  /** [찾으러 오세요 알리기]를 누른 시각 남기기 (사장님만, 발송은 하지 않음) */
  markReadyNotice(orderId: string): Promise<void>;
  /** 사장님 — NHN Cloud 문자를 보낼 수 있는지 (열쇠가 없거나 꺼져 있으면 false → 문자 앱·복사로) */
  isReadySmsOn(): Promise<boolean>;
  /** 사장님 — [찾으러 오세요] 문자 한 통. 같은 requestId 로는 한 번만 나갑니다. */
  sendReadySms(orderId: string, input: ReadySmsInput): Promise<Pick<ReadySms, 'status' | 'detail'>>;
  /** 사장님 — 이 주문에 보낸 문자 기록 (최근 것부터) */
  listReadySms(orderId: string): Promise<ReadySms[]>;
  removePickupPhoto(orderId: string, photoId: string): Promise<PickupPhoto[]>;
  /** 사장님 — 부칠 때 실제 무게·상자 수·낸 택배비 적기 (다시 적으면 바꿈) */
  recordParcel(orderId: string, input: ParcelRecordInput): Promise<ParcelRecord>;
  /** 손님 — 방문 수령 물건 사진을 보고 [받았어요] (누른 시각을 돌려줌) */
  confirmPickup(orderId: string): Promise<string>;
  listMessages(orderId: string): Promise<OrderMessage[]>;
  /** 문의 게시판 — 그 손님의 모든 글. 손님을 정하지 않으면 전체(사장님 화면). 오래된 글부터. */
  listQuestions(customerId?: string): Promise<OrderMessage[]>;
  addMessage(input: { orderId: string; author: 'customer' | 'admin'; body: string }): Promise<OrderMessage>;
  /** 사장님 [확인함] — 답글이 필요 없는 문의를 until(화면에서 본 마지막 글 시각)까지 확인한 것으로 남깁니다. */
  checkQuestion(orderId: string, until: string): Promise<void>;
  listReviews(): Promise<Review[]>;
  listReviewsForCustomer(customerId: string): Promise<Review[]>;
  saveReview(input: ReviewInput): Promise<Review>;
  setReviewVisibility(reviewId: string, visible: boolean): Promise<void>;
  replyReview(reviewId: string, reply: string): Promise<void>;
  listStatusHistory(): Promise<StatusHistory[]>;
  /** 명함 시안 타임라인 — 주문·손님 기준으로 읽습니다. 조건이 없으면 전체(사장님 화면). */
  listCardProofLogs(filter?: { orderId?: string; customerId?: string }): Promise<CardProofLog[]>;
  /** 사장님이 받은 시안 파일을 등록합니다 — 새 버전(v1, v2 …)으로만 쌓이고 이전 시안은 그대로 남습니다.
   *  등록 직후에는 고객에게 공개되지 않고(사장님 확인 대기), [확인]을 눌러야 고객 링크가 열립니다. */
  uploadCardProof(orderId: string, input: CardProofUploadInput): Promise<CardProofLog>;
  /** 사장님이 시안 제작을 요청했음을 기록합니다 (요청서 원문 보관). */
  requestCardDesign(orderId: string, message: string): Promise<CardProofLog>;
  /** 사장님 [확인] — 시안을 확인했음을 기록하고 고객 시안 확인 링크를 활성화합니다. */
  approveCardProof(orderId: string): Promise<CardProofLog>;
  /** 고객 시안 수정 요청 — 최대 2회. 원문과 요청 시각을 그대로 보관합니다. */
  requestCardRevision(orderId: string, body: string): Promise<CardProofLog>;
  /** 고객 [시안 확정(OK)] — 확정 시각·확정 시안 버전을 남기고, 이때부터 인쇄를 시작할 수 있습니다.
   *  AI 시안은 고객이 고른 몇 번째 시안(variant)을 같이 넘기고, 확정되면 PC에 인쇄 PDF 작업이 쌓입니다. */
  confirmCardProof(orderId: string, variant?: number | null, version?: number | null): Promise<CardProofLog>;
  /** AI 시안 — 이 주문의 PC 작업 목록 (사장님) */
  listAiProofJobs(orderId: string): Promise<AiProofJob[]>;
  /** AI 시안 — 손님이 보는 마지막 시안 작업의 진행 상태. 작업이 없으면 null */
  getProofProgress(orderId: string): Promise<ProofProgress | null>;
  /** AI 시안 — 사장님 [다시 만들기 요청] (흐린 시안을 새로 받음, 고객 횟수 차감 없음) */
  requestAiProofRedo(orderId: string, note: string): Promise<AiProofJob>;
  /** AI 시안 — 고객 [시안 다시 받기] (직접/자동 골라 1회 차감, 총 AI_PROOF.credits 회) */
  requestAiProofRound(orderId: string, mode: AiProofMode, note: string): Promise<AiProofJob>;
  /** 작은 로고 보정 — 여백을 자른 PNG를 보냅니다 (주문 전에도 됨) */
  requestLogoEnhance(logo: Blob): Promise<LogoEnhanceJob>;
  getLogoEnhance(jobId: string): Promise<LogoEnhanceJob>;
  /** AI 시안 — 매장 PC 마지막 연결 시각 */
  getPcStatus(): Promise<PcStatus>;
  /** 고객 시안 알림 — 사장님 [고객에게 보내기] 뒤에만 (처음엔 메일 → 나중에 알림톡).
   *  보낼 수 없는 모드면 null (그때는 안내 문구 복사·메일 쓰기로 대신합니다). */
  notifyProofReady(orderId: string): Promise<{ channel: string } | null>;
  /** 데모 전용 — 가짜 PC가 대기 중인 작업을 처리합니다 (운영 모드에는 없음) */
  runDemoPc?(onlyJobId?: string): Promise<number>;
  /** 회원 탈퇴 — 이름·연락처·주소·파일 즉시 파기, 법으로 남기는 거래 기록만 따로 보관 */
  deleteMyData(customerId: string): Promise<void>;
  seedSampleData(): Promise<void>;
}

export const STORE_MODE_LABEL: Record<StoreMode, string> = {
  demo: '시험 운영 중 · 주문 내용은 이 브라우저에만 저장',
  supabase: '손님 정보는 본인만 볼 수 있게 보호',
};
