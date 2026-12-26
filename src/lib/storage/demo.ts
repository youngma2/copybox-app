/**
 * 시안(데모) 저장소 — 브라우저 localStorage
 *
 * 운영에서는 Supabase(lib/storage/supabase.ts) + Cloudflare R2 로 바뀌지만,
 * 화면은 CopyboxStore 창구만 쓰기 때문에 코드 수정 없이 전환됩니다.
 *
 * 저장 구조는 customer_id 중심입니다.
 *   customers 1 — N orders 1 — N (order_files · pickup_photos · order_messages)
 *   reviews 는 order_id + customer_id 에 함께 묶입니다.
 */

import { asGoodsSpec, asGoodsText, GOODS_LEAD, goodsNote, isGoods, needsProof } from '../../config/goods';
import { FIRST_ORDER, FIRST_ORDER_DEMO_ON, FIRST_ORDER_REJECTED, addressKey } from '../../config/first-order';
import { isoDate } from '../format';
import { DEMO_USER_NAME, DEMO_USER_PHONE, type AccountProvider } from '../auth';
import { createOrderNumber, needsReply, phoneDigits } from '../order';
import { cardDueShipDate, dueShipDate, pdfPurgeDate } from '../../config/delivery';
import { asPaymentMethod, type OrderStatus } from '../../config/status';
import {
  CARD_PROOF,
  EMPTY_CARD_INFO,
  isCardPaper,
  isCardPrintMode,
  isCardSize,
  type CardInfo,
  type CardPaper,
  type CardPrintMode,
  type CardProofStatus,
  cardFileUseLabel,
  CARD_PHOTO_BASE_LABEL,
} from '../../config/business-card';
import { BINDING_OPTIONS, isProductKind } from '../../config/pricing';
import { offersFileRetention } from '../../config/files';
import { asBodyPaper } from '../../config/paper';
import { asCoverPaper, asCoverSides } from '../../config/cover';
import { asVolumeEnds } from '../volumes';
import { PICKUP_PHOTO_MAX } from '../../config/store';
import { COPYRIGHT_ERROR } from '../../config/copyright';
import { CANCEL_REASON_LABEL, cancelBlock, cancelRequestState } from '../cancel';
import { reusableProof } from '../reorder';
import { orderLinkUrl } from '../order-link';
import { orderFilePrefix } from '../order-files';
import type { Quote } from '../quote';
import { DEFAULT_PRINT_OPTIONS, calculatePrintQuote } from '../../products/print/quote';
import { calculateCardQuote } from '../../products/card/quote';
import {
  AI_PROOF,
  cleanExtraContacts,
  AI_PROOF_MODE_LABEL,
  isAiProofMode,
  isOwnerOnlyFileRole,
  type AiProofMode,
} from '../../config/ai-proof';
import { cardBackLabel, isCardBack } from '../../config/card-back';
import { photoCardOffered } from '../photo-card-rule';
import { getDemoEnhance, requestDemoEnhance } from './demo-logo';
import { buildDemoPreviewSvg } from '../ai-proof';
import { demoProgress } from '../demo-progress';
import {
  LOOKUP_ERROR,
  StoreError,
  type AiProofJob,
  type PcStatus,
  type CardProofLog,
  type CardProofLogInput,
  type CardProofUploadInput,
  type CopyboxStore,
  type CreateOrderInput,
  type Customer,
  type GuestOrder,
  type Order,
  type OrderFile,
  type OrderFileInput,
  type OrderMessage,
  type PickupPhoto,
  type ReadySms,
  type Review,
  type ReviewInput,
  type StatusHistory,
} from './types';

/* ------------------------------------------------------------------ */
/* 공통 유틸                                                           */
/* ------------------------------------------------------------------ */

function uid(): string {
  const cryptoApi = typeof crypto !== 'undefined' ? crypto : undefined;
  if (cryptoApi?.randomUUID) return cryptoApi.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const random = (Math.random() * 16) | 0;
    const value = char === 'x' ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}

function nowIso(): string {
  return new Date().toISOString();
}

function normalizeName(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function sortByCreatedDesc<T extends { createdAt: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function daysAgo(days: number, hour = 11, minute = 20): Date {
  const date = new Date();
  date.setDate(date.getDate() - days);
  date.setHours(hour, minute, 0, 0);
  return date;
}

/** 시안 모드에서 쓰는 예시 시안 이미지 (실제 주문 시안이 아니라 화면 확인용 그림) */
function demoProofSvg(name: string, version: number): string {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='520' height='300' viewBox='0 0 520 300'><rect width='520' height='300' fill='#ffffff'/><rect x='0' y='0' width='520' height='300' fill='none' stroke='#d9dee8'/><text x='36' y='58' font-family='sans-serif' font-size='13' fill='#8a94a6'>COPYBOX 명함 시안 v${version} · 예시</text><text x='36' y='120' font-family='sans-serif' font-size='30' font-weight='700' fill='#111827'>${name}</text><text x='36' y='150' font-family='sans-serif' font-size='14' fill='#4b5563'>대표 · 카피박스</text><text x='36' y='200' font-family='sans-serif' font-size='13' fill='#374151'>010-0000-0000</text><text x='36' y='224' font-family='sans-serif' font-size='13' fill='#374151'>hong@example.com</text><text x='36' y='262' font-family='sans-serif' font-size='12' fill='#9ca3af'>작업 92×52mm · 재단 90×50mm · CMYK</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/* ------------------------------------------------------------------ */
/* 데모 DB                                                             */
/* ------------------------------------------------------------------ */

const DEMO_KEY = 'copybox.v3.db';

interface DemoDb {
  version: 5;
  customers: Customer[];
  orders: Order[];
  statusHistory: StatusHistory[];
  messages: OrderMessage[];
  reviews: Review[];
  /** 명함 시안 타임라인 — 덮어쓰지 않고 쌓기만 합니다. */
  cardProofLogs: CardProofLog[];
  /** AI 시안 — 매장 PC에 맡긴 작업 */
  aiJobs: AiProofJob[];
  pcStatus: PcStatus;
  sessionCustomerId: string | null;
}

/** 시안 모드 문자 기록 — 화면 확인용이라 새로고침하면 사라집니다. */
const demoSms = new Map<string, ReadySms[]>();

function emptyDb(): DemoDb {
  return {
    version: 5,
    customers: [],
    orders: [],
    statusHistory: [],
    messages: [],
    reviews: [],
    cardProofLogs: [],
    aiJobs: [],
    pcStatus: { lastSeenAt: null, agent: null },
    sessionCustomerId: null,
  };
}

let memoryDb: DemoDb | null = null;

/** v2/v3/v4 → v5 마이그레이션: 명함 용지·인쇄 면·시안 상태·잉크 혼합 쪽수 컬럼을 채웁니다. */
function migrateOrder(raw: Partial<Order> & Record<string, unknown>): Order {
  const createdAt = String(raw.createdAt ?? nowIso());
  const binding = (raw.binding as Order['binding']) ?? 'none';
  const bindingOption = BINDING_OPTIONS.find((option) => option.id === binding) ?? BINDING_OPTIONS[0];
  const printCost =
    typeof raw.printCost === 'number'
      ? raw.printCost
      : Number(raw.pageUnitPrice ?? 0) * Number(raw.pages ?? 1) * Number(raw.copies ?? 1);
  const bindingCost = bindingOption.price * Number(raw.copies ?? 1);
  const status = (raw.status as OrderStatus) ?? 'received';
  const shippedAt = ['shipped', 'delivered'].includes(status) ? new Date(createdAt) : null;
  const product = isProductKind(raw.product) ? raw.product : 'print';
  const paper = isCardPaper(raw.cardPaper) ? (raw.cardPaper as CardPaper) : null;
  const cardPrint = isCardPrintMode(raw.cardPrint) ? (raw.cardPrint as CardPrintMode) : null;
  const order: Order = {
    id: String(raw.id ?? uid()),
    orderNumber: String(raw.orderNumber ?? createOrderNumber()),
    customerId: String(raw.customerId ?? ''),
    status,
    product,
    paperSize: 'A4',
    colorMode: (raw.colorMode as Order['colorMode']) ?? 'mono',
    sides: (raw.sides as Order['sides']) ?? 'single',
    pages: Number(raw.pages ?? 1),
    colorPages: (raw.colorPages as number | null) ?? null,
    monoPages: (raw.monoPages as number | null) ?? null,
    colorPageList: (raw.colorPageList as number[] | null) ?? null,
    grayPageList: (raw.grayPageList as number[] | null) ?? null,
    copies: Number(raw.copies ?? 1),
    binding,
    cardPaper: product === 'card' ? paper ?? 'snow250' : paper,
    cardPrint: product === 'card' ? cardPrint ?? 'single4' : cardPrint,
    cardSize: product === 'card' ? (isCardSize(raw.cardSize) ? raw.cardSize : 'standard') : null,
    cardQty: (raw.cardQty as number | null) ?? null,
    cardText: (raw.cardText as string | null) ?? null,
    cardInfo: (raw.cardInfo as CardInfo | null) ?? null,
    goods: asGoodsSpec(raw.goods),
    goodsText: asGoodsText(product, raw.goodsText),
    // 예전에 인쇄가 진행된 명함 주문은 시안 확인 단계가 없었으므로 확정으로 둡니다.
    proofStatus:
      (raw.proofStatus as CardProofStatus) ??
      (needsProof(product)
        ? ['printing', 'done', 'shipped', 'delivered'].includes(status)
          ? 'confirmed'
          : 'not_requested'
        : 'confirmed'),
    proofRevisionCount: Number(raw.proofRevisionCount ?? 0),
    proofConfirmedAt: (raw.proofConfirmedAt as string | null) ?? null,
    proofConfirmedVersion: (raw.proofConfirmedVersion as number | null) ?? null,
    aiCreditsUsed: typeof raw.aiCreditsUsed === 'number' ? raw.aiCreditsUsed : 0,
    pcReadyAt: (raw.pcReadyAt as string | null) ?? null,
    pcReceivedAt: (raw.pcReceivedAt as string | null) ?? null,
    acceptedAt:
      (raw.acceptedAt as string | null) ??
      (['printing', 'done', 'shipped', 'delivered'].includes(status) ? String(raw.updatedAt ?? createdAt) : null),
    cancelReason: (raw.cancelReason as Order['cancelReason']) ?? null,
    cancelRequestedAt: (raw.cancelRequestedAt as string | null) ?? null,
    cancelRequest: (raw.cancelRequest as string | null) ?? null,
    cancelRefusedAt: (raw.cancelRefusedAt as string | null) ?? null,
    cancelRefusal: (raw.cancelRefusal as string | null) ?? null,
    pageUnitPrice: Number(raw.pageUnitPrice ?? 0),
    bindingUnitPrice: Number(raw.bindingUnitPrice ?? bindingOption.price),
    singleVolume: raw.singleVolume === true,
    volumeEnds: asVolumeEnds(raw.volumeEnds),
    coverPaper: asCoverPaper(raw.coverPaper),
    coverSides: asCoverSides(raw.coverSides),
    bodyPaper: asBodyPaper(raw.bodyPaper),
    coverColor: (raw.coverColor as Order['coverColor']) ?? 'none',
    coverPages: Number(raw.coverPages ?? 0),
    coverCost: Number(raw.coverCost ?? 0),
    printCost,
    discount: Number(raw.discount ?? 0),
    firstOrderDiscount: Boolean(raw.firstOrderDiscount),
    shippingFee: Number(raw.shippingFee ?? 0),
    packagingFee: Number(raw.packagingFee ?? 0),
    totalPrice: Number(raw.totalPrice ?? printCost + bindingCost),
    deliverySpeed: (raw.deliverySpeed as Order['deliverySpeed']) ?? 'normal',
    dueShipDate:
      (raw.dueShipDate as string) ?? isoDate(dueShipDate(createdAt, (raw.deliverySpeed as Order['deliverySpeed']) ?? 'normal')),
    paymentStatus: (raw.paymentStatus as Order['paymentStatus']) ?? 'confirmed',
    paymentMethod: asPaymentMethod(raw.paymentMethod as string | undefined),
    paymentConfirmedAt: (raw.paymentConfirmedAt as string | null) ?? createdAt,
    customerRequest: (raw.customerRequest as string | null) ?? null,
    pickup: (raw.pickup as Order['pickup']) ?? 'store',
    address: (raw.address as string | null) ?? null,
    pdfPurgeAt:
      (raw.pdfPurgeAt as string | null) ??
      (shippedAt ? pdfPurgeDate(shippedAt.toISOString())?.toISOString() ?? null : null),
    parcelRecord: (raw.parcelRecord as Order['parcelRecord']) ?? null,
    pickupConfirmedAt: (raw.pickupConfirmedAt as string | null) ?? null,
    pickupPhotoAt: (raw.pickupPhotoAt as string | null) ?? null,
    readyNoticeAt: (raw.readyNoticeAt as string | null) ?? null,
    createdAt,
    updatedAt: String(raw.updatedAt ?? createdAt),
    fileRetentionConsent: Boolean(raw.fileRetentionConsent),
    infoRetentionConsent: Boolean(raw.infoRetentionConsent),
    reorderOf: (raw.reorderOf as string | null) ?? null,
    files: Array.isArray(raw.files)
      ? (raw.files as OrderFile[]).map((file, index) => ({
          ...file,
          retain: Boolean(file.retain),
          role: file.role === 'cover' ? 'cover' : 'body',
          sortOrder: Number(file.sortOrder ?? index + 1),
        }))
      : [],
    pickupPhotos: Array.isArray(raw.pickupPhotos) ? (raw.pickupPhotos as PickupPhoto[]) : [],
  };
  return order;
}

function loadDb(): DemoDb {
  if (memoryDb) return memoryDb;
  try {
    const raw = localStorage.getItem(DEMO_KEY) ?? localStorage.getItem('copybox.v2.db');
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DemoDb> & {
        orders?: (Partial<Order> & Record<string, unknown>)[];
      };
      if (parsed && Array.isArray(parsed.customers) && Array.isArray(parsed.orders)) {
        memoryDb = {
          version: 5,
          customers: parsed.customers as Customer[],
          orders: parsed.orders.map(migrateOrder),
          statusHistory: Array.isArray(parsed.statusHistory) ? (parsed.statusHistory as StatusHistory[]) : [],
          messages: Array.isArray(parsed.messages) ? (parsed.messages as OrderMessage[]) : [],
          reviews: Array.isArray(parsed.reviews) ? (parsed.reviews as Review[]) : [],
          cardProofLogs: Array.isArray((parsed as Partial<DemoDb>).cardProofLogs)
            ? ((parsed as Partial<DemoDb>).cardProofLogs as CardProofLog[]).map((log) => ({
                ...log,
                retain: Boolean(log.retain),
                variant: log.variant ?? null,
              }))
            : [],
          aiJobs: Array.isArray((parsed as Partial<DemoDb>).aiJobs) ? ((parsed as Partial<DemoDb>).aiJobs as AiProofJob[]) : [],
          pcStatus: (parsed as Partial<DemoDb>).pcStatus ?? { lastSeenAt: null, agent: null },
          sessionCustomerId: parsed.sessionCustomerId ?? null,
        };
        return memoryDb;
      }
    }
  } catch {
    /* localStorage를 쓸 수 없으면 메모리 저장소로 동작 */
  }
  memoryDb = emptyDb();
  return memoryDb;
}

function saveDb(db: DemoDb): void {
  memoryDb = db;
  try {
    localStorage.setItem(DEMO_KEY, JSON.stringify(db));
  } catch {
    /* 저장 공간이 없거나 차단된 경우 메모리에만 유지 */
  }
}

function uniqueOrderNumber(db: DemoDb): string {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const candidate = createOrderNumber();
    if (!db.orders.some((order) => order.orderNumber === candidate)) return candidate;
  }
  return `CB-${Date.now().toString().slice(-8)}`;
}

function findCustomerInDb(db: DemoDb, input: { name: string; phone: string }): Customer | undefined {
  const phone = phoneDigits(input.phone);
  const name = normalizeName(input.name);
  return db.customers.find(
    (customer) => !customer.deletedAt && customer.phone === phone && normalizeName(customer.name) === name,
  );
}

function guestOrder(db: DemoDb, order: Order): GuestOrder {
  return clone({ order: { ...order, files: [] }, logs: db.cardProofLogs.filter((log) => log.orderId === order.id) });
}

/** 비회원 조회에서 틀린 시각 — 운영(schema_batch30.sql)과 같이 15분에 5번이면 잠급니다. 새로고침하면 풀립니다. */
let lookupFails: number[] = [];

/** 첫 주문 할인이 켜져 있고 자리가 남았는지 — DB copybox_first_order_left() 와 같은 규칙 */
function firstOrderLeft(db: DemoDb): boolean {
  const used = db.orders.filter((order) => order.firstOrderDiscount && order.status !== 'canceled').length;
  return FIRST_ORDER_DEMO_ON && used < FIRST_ORDER.maxFamilies;
}

/** 손님·연락처·집 배송지가 같은 지난 주문이 없어야 첫 주문 — DB copybox_check_first_order() 와 같은 규칙 */
function canUseFirstOrder(db: DemoDb, customer: Customer, input: CreateOrderInput): boolean {
  const address = input.quote.pickup === 'delivery' ? addressKey(input.address) : null;
  return (
    firstOrderLeft(db) &&
    !db.orders.some(
      (order) =>
        order.status !== 'canceled' &&
        (order.customerId === customer.id ||
          db.customers.find((row) => row.id === order.customerId)?.phone === customer.phone ||
          (address !== null && order.pickup === 'delivery' && addressKey(order.address) === address)),
    )
  );
}

/** 주문서 파일 목록 → 주문 파일 기록 (본문 1, 2, 3… · 표지 1, 2… 순서) */
/** 데모에는 파일 저장소가 없어, 새로 고치기 전까지만 올린 파일을 이 화면이 들고 있습니다. */
const rawFiles = new Map<string, File>();

function orderFileRecords(files: OrderFileInput[], customerId: string, createdAt: string): OrderFile[] {
  const counter: Record<string, number> = {};
  return files.map((file) => {
    counter[file.role] = (counter[file.role] ?? 0) + 1;
    const sortOrder = counter[file.role];
    const id = uid();
    if (file.raw) rawFiles.set(id, file.raw);
    return {
      id,
      orderId: '',
      customerId,
      fileName: file.name,
      fileSize: file.size,
      pageCount: file.pages,
      storagePath: `demo/${customerId}/${orderFilePrefix(file.role, sortOrder)}-${orderStorageName(file.name)}`,
      role: file.role,
      sortOrder,
      retain: false,
      createdAt,
    };
  });
}

function orderStorageName(name: string): string {
  const safe = name.replace(/[^\w.\-가-힣]/g, '_').slice(-80);
  return `${Date.now()}-${safe}`;
}

function buildOrder(
  db: DemoDb,
  customer: Customer,
  input: Omit<CreateOrderInput, 'customerId'>,
  createdAtIso: string,
): Order {
  const { quote } = input;
  const createdAt = createdAtIso;
  const order: Order = {
    id: uid(),
    orderNumber: uniqueOrderNumber(db),
    customerId: customer.id,
    status: 'received',
    product: quote.product,
    paperSize: quote.size,
    colorMode: quote.color,
    sides: quote.sides,
    pages: quote.pages,
    colorPages: quote.colorPages > 0 ? quote.colorPages : null,
    monoPages: quote.monoPages > 0 ? quote.monoPages : null,
    colorPageList: quote.colorPageList,
    grayPageList: quote.grayPageList,
    copies: quote.copies,
    binding: quote.binding.id,
    cardPaper: quote.product === 'card' ? quote.cardPaper : null,
    cardPrint: quote.product === 'card' ? quote.cardPrint : null,
    cardSize: quote.product === 'card' ? quote.cardSize : null,
    cardQty: quote.product === 'card' ? quote.cardQty : null,
    cardText: quote.product === 'card' ? quote.cardText.trim() || null : null,
    cardInfo: quote.product === 'card' ? normalizeCardInfo(quote.cardInfo) : null,
    goods: quote.goods,
    goodsText: quote.goodsText,
    proofStatus: needsProof(quote.product) ? 'not_requested' : 'confirmed',
    proofRevisionCount: 0,
    proofConfirmedAt: needsProof(quote.product) ? null : createdAt,
    proofConfirmedVersion: null,
    aiCreditsUsed: 0,
    pcReadyAt: null,
    acceptedAt: null,
    cancelReason: null,
    cancelRequestedAt: null,
    cancelRequest: null,
    cancelRefusedAt: null,
    cancelRefusal: null,
    pcReceivedAt: null,
    pageUnitPrice: quote.unitPrice,
    bindingUnitPrice: quote.bindingUnitPrice,
    singleVolume: quote.singleVolume,
    volumeEnds: quote.volumeEnds,
    coverPaper: quote.coverPaper,
    coverSides: quote.coverSides,
    bodyPaper: quote.bodyPaper,
    coverColor: quote.coverColor,
    coverPages: quote.coverPages,
    coverCost: quote.coverCost,
    printCost: quote.printCost,
    discount: quote.discount,
    firstOrderDiscount: quote.firstOrderDiscount,
    shippingFee: quote.shippingFee,
    packagingFee: quote.packagingFee,
    totalPrice: quote.total,
    deliverySpeed: quote.deliverySpeed,
    dueShipDate: isoDate(dueShipDate(createdAt, quote.deliverySpeed)),
    // 주문 행은 결제 완료 시점에만 만들어지므로 입금 대기 상태로 시작합니다.
    paymentStatus: 'awaiting_deposit',
    paymentMethod: input.paymentMethod,
    paymentConfirmedAt: null,
    customerRequest: input.customerRequest.trim() ? input.customerRequest.trim() : null,
    pickup: quote.pickup,
    address: quote.pickup !== 'store' ? input.address.trim() || null : null,
    pdfPurgeAt: null,
    parcelRecord: null,
    pickupConfirmedAt: null,
    pickupPhotoAt: null,
    readyNoticeAt: null,
    fileRetentionConsent: offersFileRetention(quote.product) && Boolean(input.infoRetentionConsent && input.fileRetentionConsent),
    infoRetentionConsent: Boolean(input.infoRetentionConsent),
    reorderOf: (() => {
      // DB 트리거와 같은 규칙 — 같은 손님의 명함 주문이고 보관된 시안이 있어야 연결합니다.
      const source = input.reorderOf ? db.orders.find((row) => row.id === input.reorderOf) : null;
      if (!source || quote.product !== 'card' || source.customerId !== customer.id) return null;
      return reusableProof(source, db.cardProofLogs) ? source.id : null;
    })(),
    createdAt,
    updatedAt: createdAt,
    files: orderFileRecords(input.files, customer.id, createdAt),
    pickupPhotos: [],
  };
  order.files = order.files.map((file) => ({ ...file, orderId: order.id, retain: order.fileRetentionConsent }));
  db.orders.unshift(order);
  db.statusHistory.unshift({
    id: uid(),
    orderId: order.id,
    customerId: customer.id,
    fromStatus: null,
    toStatus: 'received',
    changedBy: null,
    note: '결제 완료 · 주문',
    createdAt,
  });
  if (needsProof(quote.product)) {
    // ⑦ 주문 메모·명함 정보를 시안 타임라인의 첫 기록으로 남깁니다(덮어쓰지 않음).
    db.cardProofLogs.push({
      id: uid(),
      orderId: order.id,
      customerId: customer.id,
      kind: 'note',
      version: null,
      body: [
        quote.cardText.trim() ? `명함 문구: ${quote.cardText.trim()}` : null,
        ...goodsNote(quote.product, quote.goodsText),
        order.cardInfo ? `명함 정보: ${formatCardInfo(order.cardInfo)}` : null,
        order.customerRequest ? `주문 메모: ${order.customerRequest}` : null,
      ]
        .filter(Boolean)
        .join('\n'),
      proofUrl: null,
      proofFileName: null,
      proofFileType: null,
      retain: false,
      variant: null,
      actor: 'customer',
      createdAt,
    });
    // AI 시안 주문이면 매장 PC 작업(첫 시안 1회)을 쌓습니다.
    if (order.cardInfo?.proofSource === 'ai') {
      queueAiJob(db, order, {
        kind: 'make_previews',
        mode: order.cardInfo.aiMode ?? 'auto',
        charged: true,
        note: order.cardInfo.aiMode === 'manual' ? order.cardInfo.manualRequest ?? null : null,
      }, createdAt);
    }
  }
  return order;
}

/** 매장 PC 작업 하나를 쌓습니다 (운영 DB 함수 copybox_queue_ai_job 과 같은 규칙). */
function queueAiJob(
  db: DemoDb,
  order: Order,
  input: { kind: AiProofJob['kind']; mode: AiProofMode | null; charged: boolean; note: string | null; chosenVersion?: number | null; chosenVariant?: number | null },
  createdAt: string,
): AiProofJob {
  if (input.charged) {
    if (order.aiCreditsUsed >= AI_PROOF.credits) {
      throw new StoreError(`시안은 주문 하나에 ${AI_PROOF.credits}번까지 받을 수 있어요. 남은 횟수가 없어요.`);
    }
    order.aiCreditsUsed += 1;
  }
  // 같은 종류의 대기 작업은 새 작업으로 바꿉니다 (중복 생성 방지).
  for (const job of db.aiJobs) {
    if (job.orderId === order.id && job.kind === input.kind && job.status === 'queued') job.status = 'canceled';
  }
  const job: AiProofJob = {
    id: uid(),
    orderId: order.id,
    kind: input.kind,
    status: 'queued',
    mode: input.mode,
    charged: input.charged,
    note: input.note?.trim() || null,
    chosenVersion: input.chosenVersion ?? null,
    chosenVariant: input.chosenVariant ?? null,
    attempts: 0,
    error: null,
    claimedAt: null,
    finishedAt: null,
    createdAt,
  };
  db.aiJobs.push(job);
  return job;
}

function normalizeCardInfo(info: CardInfo | null | undefined): CardInfo | null {
  if (!info) return null;
  const trimmed: CardInfo = {
    name: info.name?.trim() ?? '',
    title: info.title?.trim() ?? '',
    company: info.company?.trim() ?? '',
    englishName: info.englishName?.trim() ?? '',
    industry: info.industry?.trim() ?? '',
    brandDescription: info.brandDescription?.trim() ?? '',
    mood: info.mood?.trim() ?? '',
    phone: info.phone?.trim() ?? '',
    email: info.email?.trim() ?? '',
    address: info.address?.trim() ?? '',
  };
  if (info.fileUse) trimmed.fileUse = info.fileUse;
  if (info.design) trimmed.design = info.design;
  if (info.photoBase) trimmed.photoBase = info.photoBase;
  if (!Object.values(trimmed).some(Boolean) && info.proofSource !== 'ai') return null;
  if (info.proofSource === 'ai') {
    trimmed.proofSource = 'ai';
    trimmed.aiMode = isAiProofMode(info.aiMode) ? info.aiMode : 'auto';
    if (trimmed.aiMode === 'manual' && info.manualRequest?.trim()) trimmed.manualRequest = info.manualRequest.trim().slice(0, 500);
  }
  if (isCardBack(info.backDesign)) trimmed.backDesign = info.backDesign;
  const extra = cleanExtraContacts(info.extraContacts);
  if (extra.length > 0) trimmed.extraContacts = extra;
  return trimmed;
}

/** "성함 홍길동 · 직함 대표 · 회사 카피박스 · 업종 인쇄 …" */
function formatCardInfo(info: CardInfo): string {
  return [
    info.name ? `성함 ${info.name}` : null,
    info.title ? `직함 ${info.title}` : null,
    info.company ? `회사 ${info.company}` : null,
    info.englishName ? `영문명 ${info.englishName}` : null,
    info.industry ? `업종 ${info.industry}` : null,
    info.brandDescription ? `브랜드 설명 ${info.brandDescription}` : null,
    info.mood ? `원하는 분위기 ${info.mood}` : null,
    info.phone ? `연락처 ${info.phone}` : null,
    info.email ? `이메일 ${info.email}` : null,
    info.address ? `주소 ${info.address}` : null,
    ...(info.extraContacts ?? []).map((row) => `${row.kind} ${row.value}`),
    info.proofSource === 'ai' && !info.fileUse ? `시안 방식 ${AI_PROOF_MODE_LABEL[info.aiMode ?? 'auto']}` : null,
    info.backDesign ? `추천 뒷면 ${cardBackLabel(info.backDesign)}` : null,
    info.manualRequest ? `직접 요청 ${info.manualRequest}` : null,
    info.fileUse ? `명함 파일 ${cardFileUseLabel(info)}` : null,
    info.photoBase ? `명함 사진 바탕 ${CARD_PHOTO_BASE_LABEL[info.photoBase]}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

function latestProofVersion(db: DemoDb, orderId: string): number {
  return db.cardProofLogs
    .filter((log) => log.orderId === orderId && log.kind === 'proof')
    .reduce((max, log) => Math.max(max, log.version ?? 0), 0);
}

function proofLog(db: DemoDb, orderId: string, input: CardProofLogInput, createdAt: string): CardProofLog {
  const order = db.orders.find((row) => row.id === orderId);
  if (!order) throw new StoreError('해당 주문을 찾을 수 없습니다.');
  const log: CardProofLog = {
    id: uid(),
    orderId,
    customerId: order.customerId,
    kind: input.kind,
    version: input.version ?? null,
    body: input.body ?? null,
    proofUrl: input.proofUrl ?? null,
    proofFileName: input.proofFileName ?? null,
    proofFileType: input.proofFileType ?? null,
    retain: false,
    variant: input.variant ?? null,
    meta: input.meta ?? null,
    actor: input.actor,
    createdAt,
  };
  db.cardProofLogs.push(log);
  return log;
}

/** 시안 확정 전에는 카드 주문을 접수 이후로 넘기지 않습니다. */
function assertCardProofConfirmed(order: Order, status: OrderStatus): void {
  if (!needsProof(order.product)) return;
  if (status === 'received' || status === 'canceled') return;
  if (order.proofStatus !== 'confirmed') {
    throw new StoreError('이 주문은 고객이 [시안 확정(OK)]를 누른 뒤에 인쇄를 시작할 수 있습니다.');
  }
}

function assertParcelInput(input: { actualBoxes: number; actualGrams: number; actualFee: number }): void {
  if (!Number.isInteger(input.actualBoxes) || input.actualBoxes < 1 || input.actualBoxes > 50) throw new StoreError('상자 수는 1~50개로 적어 주세요.');
  if (!Number.isInteger(input.actualGrams) || input.actualGrams < 1 || input.actualGrams > 1500000) throw new StoreError('무게를 g 단위로 바르게 적어 주세요.');
  if (!Number.isInteger(input.actualFee) || input.actualFee < 0 || input.actualFee > 1000000) throw new StoreError('낸 택배비를 원 단위로 바르게 적어 주세요.');
}

function updateDemoStatus(db: DemoDb, orderId: string, status: OrderStatus, note = '사장님 상태 변경'): void {
  const order = db.orders.find((row) => row.id === orderId);
  if (!order) throw new StoreError('해당 주문을 찾을 수 없습니다.');
  if (order.status === status) return;
  assertCardProofConfirmed(order, status);
  if (order.status === 'canceled') throw new StoreError('취소한 주문은 접수할 수 없어요.');
  if (order.acceptedAt && status === 'received') throw new StoreError('접수한 주문은 접수 전으로 되돌릴 수 없어요.');
  const createdAt = nowIso();
  const previous = order.status;
  if (!order.acceptedAt && status !== 'canceled') {
    order.acceptedAt = createdAt;
    // AI 시안 — 접수할 때 고른 시안으로 인쇄 PDF(CMYK)를 만들도록 매장 PC에 맡깁니다 (고객 횟수 차감 없음).
    const confirm = db.cardProofLogs.filter((log) => log.orderId === order.id && log.kind === 'confirm').pop();
    if (order.cardInfo?.proofSource === 'ai' && confirm) {
      queueAiJob(db, order, {
        kind: 'make_print_pdf',
        mode: null,
        charged: false,
        note: null,
        chosenVersion: confirm.version,
        chosenVariant: confirm.variant,
      }, createdAt);
    }
  }
  order.status = status;
  order.updatedAt = createdAt;
  if ((status === 'shipped' || status === 'delivered') && !order.pdfPurgeAt) {
    order.pdfPurgeAt = pdfPurgeDate(createdAt)?.toISOString() ?? null;
  }
  db.statusHistory.unshift({
    id: uid(),
    orderId: order.id,
    customerId: order.customerId,
    fromStatus: previous,
    toStatus: status,
    changedBy: null,
    note,
    createdAt,
  });
}


/* ------------------------------------------------------------------ */
/* 시안 예시 주문 — 데모 데이터용 입력을 상품별 계산기로 넘깁니다.      */
/* ------------------------------------------------------------------ */

interface SeedQuoteInput {
  product: 'print' | 'card';
  size: Order['paperSize'];
  color: Order['colorMode'];
  sides: Order['sides'];
  pages: number;
  copies: number;
  binding: Order['binding'];
  packaging: 'box' | 'none';
  cardPaper: CardPaper;
  cardPrint: CardPrintMode;
  cardUnits: number;
  cardInfo: CardInfo;
  cardText: string;
  pickup: Order['pickup'];
  deliverySpeed: Order['deliverySpeed'];
}

function seedQuote(input: SeedQuoteInput, at: Date): Quote {
  if (input.product === 'card') {
    return calculateCardQuote(
      {
        paper: input.cardPaper,
        size: 'standard',
        print: input.cardPrint,
        units: input.cardUnits,
        text: input.cardText,
        info: input.cardInfo,
        english: Boolean(input.cardInfo.englishName?.trim()),
      },
      at,
    ).record;
  }
  return calculatePrintQuote(
    {
      ...DEFAULT_PRINT_OPTIONS,
      size: input.size,
      sides: input.sides,
      pages: input.pages,
      copies: input.copies,
      binding: input.binding,
      pickup: input.pickup,
      packaging: input.packaging,
      speed: input.deliverySpeed,
      pagesManual: true,
    },
    at,
  ).record;
}

/* ------------------------------------------------------------------ */
/* 데모 저장소 구현                                                     */
/* ------------------------------------------------------------------ */

const demoStore: CopyboxStore = {
  mode: 'demo',

  async getSessionCustomer() {
    const db = loadDb();
    if (!db.sessionCustomerId) return null;
    const customer = db.customers.find((row) => row.id === db.sessionCustomerId && !row.deletedAt);
    return customer ? clone(customer) : null;
  },

  async startSession(customerId) {
    const db = loadDb();
    if (!db.customers.some((row) => row.id === customerId && !row.deletedAt)) {
      throw new StoreError('손님 정보를 찾을 수 없습니다.');
    }
    db.sessionCustomerId = customerId;
    saveDb(db);
  },

  async ensureCustomer({ name, phone, provider, email }) {
    const db = loadDb();
    const existing = findCustomerInDb(db, { name, phone });
    if (existing) {
      let touched = false;
      if (provider !== 'guest' && existing.provider !== provider) {
        existing.provider = provider;
        touched = true;
      }
      const trimmedEmail = email?.trim() ?? '';
      if (trimmedEmail && existing.email !== trimmedEmail) {
        existing.email = trimmedEmail;
        touched = true;
      }
      if (touched) {
        existing.updatedAt = nowIso();
        saveDb(db);
      }
      return clone(existing);
    }
    const createdAt = nowIso();
    const customer: Customer = {
      id: uid(),
      authUserId: null,
      name: normalizeName(name),
      phone: phoneDigits(phone),
      email: email?.trim() || null,
      provider,
      createdAt,
      updatedAt: createdAt,
      deletedAt: null,
    };
    db.customers.unshift(customer);
    saveDb(db);
    return clone(customer);
  },

  async signInDemo(provider) {
    const db = loadDb();
    const accountId = `demo-${provider}`;
    let customer = db.customers.find((row) => !row.deletedAt && row.authUserId === accountId);
    if (!customer) {
      const createdAt = nowIso();
      customer = {
        id: uid(),
        authUserId: accountId,
        name: '',
        phone: '',
        email: null,
        provider,
        createdAt,
        updatedAt: createdAt,
        deletedAt: null,
      };
      db.customers.unshift(customer);
    }
    db.sessionCustomerId = customer.id;
    saveDb(db);
    return clone(customer);
  },

  async saveLoginProfile(customer, info) {
    const db = loadDb();
    const row = db.customers.find((item) => item.id === customer.id);
    if (!row) throw new StoreError('손님 정보를 찾을 수 없습니다.');
    row.name = normalizeName(info.name);
    row.phone = phoneDigits(info.phone);
    row.email = info.email.trim() || row.email;
    row.updatedAt = nowIso();
    saveDb(db);
    return clone(row);
  },

  async signOut() {
    const db = loadDb();
    db.sessionCustomerId = null;
    saveDb(db);
  },

  // 시안 모드는 이 브라우저의 데이터만 보이므로 사장님 화면을 그대로 엽니다.
  async signInStaff() {},

  async isStaff() {
    return true;
  },

  // 시안 모드는 파일 원본을 보관하지 않습니다(이름·크기·페이지 수만 기록).
  filesEnabled: false,

  async setFileRetain(fileId, retain) {
    const db = loadDb();
    const order = db.orders.find((row) => row.files.some((file) => file.id === fileId));
    const file = order?.files.find((row) => row.id === fileId);
    if (!order || !file) throw new StoreError('파일을 찾을 수 없습니다.');
    if (retain && !order.fileRetentionConsent) throw new StoreError('손님이 파일 보관에 동의한 주문만 보관할 수 있습니다.');
    file.retain = retain;
    saveDb(db);
  },

  async setProofRetain(logId, retain) {
    const db = loadDb();
    const log = db.cardProofLogs.find((row) => row.id === logId);
    if (!log) throw new StoreError('시안 기록을 찾을 수 없습니다.');
    const order = db.orders.find((row) => row.id === log.orderId);
    if (retain && !order?.fileRetentionConsent) throw new StoreError('손님이 파일 보관에 동의한 주문만 보관할 수 있습니다.');
    log.retain = retain;
    saveDb(db);
  },

  async getFileDownloadUrl() {
    return null;
  },

  async readOrderFile(file) {
    const raw = rawFiles.get(file.id);
    return raw ? new Uint8Array(await raw.arrayBuffer()) : null;
  },

  async listBackupFiles() {
    return [];
  },

  async getDbBackupStatus() {
    return null;
  },

  async getFileVaultStatus() {
    return null;
  },

  async getOrderMirrorStatus() {
    return null;
  },

  async checkOrderMirror() {
    return { gaps: [], withdrawnCount: 0 };
  },

  async restoreOrderMirror() {
    return { restored: [], failed: [], remaining: 0, withdrawnCount: 0 };
  },

  async listOrdersByCustomer(customerId) {
    const db = loadDb();
    return clone(
      sortByCreatedDesc(db.orders.filter((order) => order.customerId === customerId)),
    ).map((order) => ({
      ...order,
      pickupPhotos: order.pickupPhotos ?? [],
      // 확정 파일(PC가 만든 시안용·인쇄용)은 사장님만 — 운영에서는 DB 권한이 막습니다.
      files: (order.files ?? []).filter((file) => !isOwnerOnlyFileRole(file.role)),
    }));
  },

  async lookupOrder({ orderNumber, phone }) {
    lookupFails = lookupFails.filter((at) => at > Date.now() - 15 * 60 * 1000);
    if (lookupFails.length >= 5) throw new StoreError(LOOKUP_ERROR.locked);
    const db = loadDb();
    const order = db.orders.find((row) => row.orderNumber === orderNumber);
    const owner = db.customers.find((row) => row.id === order?.customerId && !row.deletedAt);
    if (!order || owner?.phone !== phoneDigits(phone)) {
      lookupFails.push(Date.now());
      throw new StoreError(LOOKUP_ERROR.mismatch);
    }
    return guestOrder(db, order);
  },

  // 시안 모드의 열쇠는 주문 id 그대로입니다. 이 브라우저 밖에서는 열리지 않습니다.
  async openOrderLink(key) {
    const guest = await demoStore.getGuestOrder(key);
    if (!guest) throw new StoreError(LOOKUP_ERROR.link);
    return guest;
  },

  async getGuestOrder(orderId) {
    const db = loadDb();
    const order = db.orders.find((row) => row.id === orderId);
    const open = order && db.customers.some((row) => row.id === order.customerId && !row.deletedAt);
    return open ? guestOrder(db, order) : null;
  },

  async closeGuestOrders() {},

  async requestOrderNumbers() {},

  async getOrderLink(orderId) {
    return orderLinkUrl(orderId);
  },

  async listAllOrders() {
    const db = loadDb();
    // 사장님 화면에는 결제가 끝난 주문만 — 미결제 초안·작성 중 이탈 건은 보이지 않습니다.
    return sortByCreatedDesc(db.orders.filter((order) => order.paymentStatus !== 'unpaid')).map((order) => ({
      ...clone(order),
      pickupPhotos: order.pickupPhotos ?? [],
      customer: clone(db.customers.find((customer) => customer.id === order.customerId) ?? null),
      needsReply: needsReply(db.messages.filter((message) => message.orderId === order.id)),
    }));
  },

  async listCustomers() {
    const db = loadDb();
    return clone(db.customers.filter((customer) => !customer.deletedAt));
  },

  async isFirstOrderOpen() {
    const db = loadDb();
    return firstOrderLeft(db) && !db.orders.some((order) => order.customerId === db.sessionCustomerId && order.status !== 'canceled');
  },

  async createOrder(input) {
    const db = loadDb();
    const customer = db.customers.find((row) => row.id === input.customerId && !row.deletedAt);
    if (!customer) throw new StoreError('손님 정보를 찾을 수 없습니다. 다시 로그인해 주세요.');
    if (input.quote.firstOrderDiscount && !canUseFirstOrder(db, customer, input)) throw new StoreError(FIRST_ORDER_REJECTED);
    if (input.files.length > 0 && !input.copyrightConfirmedAt) throw new StoreError(COPYRIGHT_ERROR);
    const { customerId: _customerId, ...rest } = input;
    void _customerId;
    const order = buildOrder(db, customer, rest, nowIso());
    saveDb(db);
    return clone(order);
  },

  async updateOrderStatus(orderId, status) {
    const db = loadDb();
    updateDemoStatus(db, orderId, status);
    saveDb(db);
  },

  async cancelOrder(orderId, reason) {
    const db = loadDb();
    const order = db.orders.find((row) => row.id === orderId);
    if (!order) throw new StoreError('해당 주문을 찾을 수 없습니다.');
    const block = cancelBlock(order);
    if (block && (order.status === 'canceled' || reason === 'change_mind')) throw new StoreError(block);
    if (reason === 'requested' && cancelRequestState(order) !== 'waiting') throw new StoreError('기다리는 취소 요청이 없어요.');
    order.cancelReason = reason;
    updateDemoStatus(db, orderId, 'canceled', CANCEL_REASON_LABEL[reason]);
    for (const job of db.aiJobs) if (job.orderId === orderId && job.status === 'queued') job.status = 'canceled';
    saveDb(db);
    return order.paymentStatus === 'confirmed' ? 'done' : 'none';
  },

  async requestCancel(orderId, body) {
    const db = loadDb();
    const order = db.orders.find((row) => row.id === orderId);
    if (!order) throw new StoreError('해당 주문을 찾을 수 없습니다.');
    if (cancelRequestState(order) !== 'open') throw new StoreError('취소 요청은 한 번만 보낼 수 있어요. 문의에 남겨 주세요.');
    if (!body.trim()) throw new StoreError('취소하시려는 이유를 적어 주세요.');
    order.cancelRequestedAt = nowIso();
    order.cancelRequest = body.trim().slice(0, 300);
    saveDb(db);
  },

  async refuseCancel(orderId, body) {
    const db = loadDb();
    const order = db.orders.find((row) => row.id === orderId);
    if (!order || cancelRequestState(order) !== 'waiting') throw new StoreError('기다리는 취소 요청이 없어요.');
    order.cancelRefusedAt = nowIso();
    order.cancelRefusal = body.trim().slice(0, 300) || null;
    saveDb(db);
  },

  async confirmPayment(orderId) {
    const db = loadDb();
    const order = db.orders.find((row) => row.id === orderId);
    if (!order) throw new StoreError('해당 주문을 찾을 수 없습니다.');
    if (order.paymentStatus === 'confirmed') return;
    order.paymentStatus = 'confirmed';
    order.paymentConfirmedAt = nowIso();
    order.updatedAt = order.paymentConfirmedAt;
    db.statusHistory.unshift({
      id: uid(),
      orderId: order.id,
      customerId: order.customerId,
      fromStatus: order.status,
      toStatus: order.status,
      changedBy: null,
      note: '결제 확인 완료',
      createdAt: order.paymentConfirmedAt,
    });
    saveDb(db);
  },

  async addPickupPhoto(orderId, photoUrl, caption) {
    const db = loadDb();
    const order = db.orders.find((row) => row.id === orderId);
    if (!order) throw new StoreError('해당 주문을 찾을 수 없습니다.');
    order.pickupPhotos = order.pickupPhotos ?? [];
    if (needsProof(order.product)) throw new StoreError('이 상품은 인쇄소에서 바로 보내 드려 완성 사진을 올리지 않아요.');
    if (order.pickupPhotos.length >= PICKUP_PHOTO_MAX) {
      throw new StoreError(`완성 사진은 주문당 ${PICKUP_PHOTO_MAX}장까지 올릴 수 있어요.`);
    }
    order.pickupPhotos.push({
      id: uid(),
      orderId: order.id,
      customerId: order.customerId,
      photoUrl,
      caption: caption ?? null,
      createdAt: nowIso(),
    });
    order.pickupPhotoAt = nowIso();
    order.updatedAt = order.pickupPhotoAt;
    saveDb(db);
    return clone(order.pickupPhotos);
  },

  async markReadyNotice(orderId) {
    // DB copybox_mark_ready_notice() 와 같은 규칙
    const db = loadDb();
    const order = db.orders.find((row) => row.id === orderId);
    if (!order) throw new StoreError('해당 주문을 찾을 수 없습니다.');
    if (!['done', 'shipped', 'delivered'].includes(order.status)) throw new StoreError('완료로 바꾼 주문만 알릴 수 있어요.');
    order.readyNoticeAt = nowIso();
    order.updatedAt = order.readyNoticeAt;
    saveDb(db);
  },

  async isReadySmsOn() {
    return import.meta.env.VITE_SMS_DEMO === '1';
  },

  async sendReadySms(orderId, input) {
    // DB copybox_ready_sms_begin() 과 같은 규칙 — 시안 모드라 진짜 문자는 나가지 않습니다.
    const logs = demoSms.get(orderId) ?? [];
    if (logs.some((log) => log.id === input.requestId) || (!input.again && logs.length > 0)) throw new StoreError('이미 문자를 보낸 주문이에요.');
    demoSms.set(orderId, [{ id: input.requestId, status: 'accepted', detail: '', createdAt: nowIso() }, ...logs]);
    await demoStore.markReadyNotice(orderId);
    return { status: 'accepted', detail: '' };
  },

  async listReadySms(orderId) {
    return clone(demoSms.get(orderId) ?? []);
  },

  async recordParcel(orderId, input) {
    // DB copybox_record_parcel() 과 같은 규칙
    const db = loadDb();
    const order = db.orders.find((row) => row.id === orderId);
    if (!order) throw new StoreError('해당 주문을 찾을 수 없습니다.');
    if (needsProof(order.product) || order.pickup === 'store') throw new StoreError('택배로 보내는 A4·잉크 주문만 적을 수 있어요.');
    assertParcelInput(input);
    const record = { ...clone(input), recordedAt: nowIso() };
    order.parcelRecord = record;
    order.updatedAt = record.recordedAt;
    saveDb(db);
    return clone(record);
  },

  async confirmPickup(orderId) {
    // DB copybox_confirm_pickup() 과 같은 규칙
    const db = loadDb();
    const order = db.orders.find((row) => row.id === orderId);
    if (!order) throw new StoreError('주문을 찾을 수 없어요.');
    if (order.status === 'canceled') throw new StoreError('취소된 주문이에요.');
    if (order.pickup !== 'store' && order.status !== 'shipped' && order.status !== 'delivered') {
      throw new StoreError('택배를 부친 뒤에 누를 수 있어요.');
    }
    if ((order.pickupPhotos ?? []).length === 0) throw new StoreError('사장님이 완성 사진을 올린 뒤에 누를 수 있어요.');
    if (order.pickupConfirmedAt) return order.pickupConfirmedAt;
    const at = nowIso();
    if (order.status === 'done' || order.status === 'shipped') updateDemoStatus(db, orderId, 'delivered');
    order.pickupConfirmedAt = at;
    order.updatedAt = at;
    saveDb(db);
    return at;
  },

  async removePickupPhoto(orderId, photoId) {
    const db = loadDb();
    const order = db.orders.find((row) => row.id === orderId);
    if (!order) throw new StoreError('해당 주문을 찾을 수 없습니다.');
    order.pickupPhotos = (order.pickupPhotos ?? []).filter((photo) => photo.id !== photoId);
    order.updatedAt = nowIso();
    saveDb(db);
    return clone(order.pickupPhotos);
  },

  async listMessages(orderId) {
    const db = loadDb();
    return clone(
      db.messages
        .filter((message) => message.orderId === orderId)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    );
  },

  async listQuestions(customerId) {
    const db = loadDb();
    return clone(
      db.messages
        .filter((message) => !customerId || message.customerId === customerId)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    );
  },

  async addMessage({ orderId, author, body }) {
    const db = loadDb();
    const order = db.orders.find((row) => row.id === orderId);
    if (!order) throw new StoreError('해당 주문을 찾을 수 없습니다.');
    const trimmed = body.trim();
    if (!trimmed) throw new StoreError('메시지 내용을 입력해 주세요.');
    const message: OrderMessage = {
      id: uid(),
      orderId,
      customerId: order.customerId,
      author,
      body: trimmed.slice(0, 500),
      createdAt: nowIso(),
      checkedAt: null,
    };
    db.messages.push(message);
    saveDb(db);
    return clone(message);
  },

  async checkQuestion(orderId, until) {
    const db = loadDb();
    db.messages.forEach((message) => {
      if (message.orderId === orderId && message.author === 'customer' && message.createdAt <= until) {
        message.checkedAt ??= nowIso();
      }
    });
    saveDb(db);
  },

  async listReviews() {
    const db = loadDb();
    return clone(sortByCreatedDesc(db.reviews));
  },

  async listReviewsForCustomer(customerId) {
    const db = loadDb();
    return clone(sortByCreatedDesc(db.reviews.filter((review) => review.customerId === customerId)));
  },

  async saveReview(input: ReviewInput) {
    const db = loadDb();
    const order = db.orders.find((row) => row.id === input.orderId && row.customerId === input.customerId);
    if (!order) throw new StoreError('리뷰를 남길 주문을 찾을 수 없습니다.');
    if (order.status !== 'delivered') {
      throw new StoreError('리뷰는 배송 완료된 주문에만 남길 수 있어요.');
    }
    const existing = db.reviews.find((review) => review.orderId === input.orderId);
    if (existing) throw new StoreError('이 주문에는 이미 리뷰를 남겼어요.');
    const review: Review = {
      id: uid(),
      orderId: input.orderId,
      customerId: input.customerId,
      rating: Math.min(5, Math.max(1, Math.round(input.rating))),
      body: input.body.trim().slice(0, 200),
      photoUrl: input.photoUrl,
      photoCard: photoCardOffered(order, db.cardProofLogs),
      visible: true,
      adminReply: null,
      adminReplyAt: null,
      createdAt: nowIso(),
    };
    db.reviews.push(review);
    saveDb(db);
    return clone(review);
  },

  async setReviewVisibility(reviewId, visible) {
    const db = loadDb();
    const review = db.reviews.find((row) => row.id === reviewId);
    if (!review) throw new StoreError('리뷰를 찾을 수 없습니다.');
    review.visible = visible;
    saveDb(db);
  },

  async replyReview(reviewId, reply) {
    const db = loadDb();
    const review = db.reviews.find((row) => row.id === reviewId);
    if (!review) throw new StoreError('리뷰를 찾을 수 없습니다.');
    review.adminReply = reply.trim() || null;
    review.adminReplyAt = review.adminReply ? nowIso() : null;
    saveDb(db);
  },

  async listStatusHistory() {
    const db = loadDb();
    return clone(sortByCreatedDesc(db.statusHistory));
  },

  async listCardProofLogs(filter) {
    const db = loadDb();
    const rows = db.cardProofLogs
      .filter((log) => !filter?.orderId || log.orderId === filter.orderId)
      .filter((log) => !filter?.customerId || log.customerId === filter.customerId);
    return clone([...rows].sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
  },

  async uploadCardProof(orderId, input: CardProofUploadInput) {
    const db = loadDb();
    const order = db.orders.find((row) => row.id === orderId);
    if (!order) throw new StoreError('해당 주문을 찾을 수 없습니다.');
    if (!needsProof(order.product)) throw new StoreError('시안을 확인하는 주문에만 시안을 올릴 수 있습니다.');
    if (order.proofStatus === 'confirmed') {
      throw new StoreError('고객이 시안을 확정한 주문에는 새 시안을 올릴 수 없습니다. 새 주문으로 진행해 주세요.');
    }
    const createdAt = nowIso();
    const version = latestProofVersion(db, orderId) + 1;
    const log = proofLog(
      db,
      orderId,
      {
        orderId,
        kind: 'proof',
        version,
        body: `${version}차 시안 등록(사장님 확인 대기)`,
        proofUrl: input.fileUrl,
        proofFileName: input.fileName,
        proofFileType: input.fileType,
        actor: 'admin',
      },
      createdAt,
    );
    // 등록만으로는 고객에게 공개되지 않습니다 — 사장님 [확인] 후 'requested' 로 바뀝니다.
    order.proofStatus = 'pending_review';
    order.updatedAt = createdAt;
    saveDb(db);
    return clone(log);
  },

  async requestCardDesign(orderId, message) {
    const db = loadDb();
    const order = db.orders.find((row) => row.id === orderId);
    if (!order) throw new StoreError('해당 주문을 찾을 수 없습니다.');
    if (!needsProof(order.product)) throw new StoreError('시안을 확인하는 주문에서만 시안 제작을 요청할 수 있습니다.');
    if (order.proofStatus === 'confirmed') {
      throw new StoreError('이미 시안을 확정한 주문입니다.');
    }
    const createdAt = nowIso();
    const log = proofLog(
      db,
      orderId,
      {
        orderId,
        kind: 'request',
        version: null,
        body: message.trim(),
        actor: 'admin',
      },
      createdAt,
    );
    order.proofStatus = 'design_requested';
    order.updatedAt = createdAt;
    saveDb(db);
    return clone(log);
  },

  async approveCardProof(orderId) {
    const db = loadDb();
    const order = db.orders.find((row) => row.id === orderId);
    if (!order) throw new StoreError('해당 주문을 찾을 수 없습니다.');
    if (!needsProof(order.product)) throw new StoreError('시안을 확인하는 주문에서만 시안을 확인할 수 있습니다.');
    if (order.proofStatus === 'confirmed') throw new StoreError('이미 고객이 시안을 확정한 주문입니다.');
    const version = latestProofVersion(db, orderId);
    if (version === 0) throw new StoreError('올린 시안이 없습니다. 받은 시안을 먼저 등록해 주세요.');
    if (order.proofStatus === 'requested') throw new StoreError('이미 고객에게 시안 확인 링크를 보냈습니다.');
    const createdAt = nowIso();
    const log = proofLog(
      db,
      orderId,
      {
        orderId,
        kind: 'approve',
        version,
        body: `시안 v${version} 확인 · 고객 시안 확인 링크 활성화`,
        actor: 'admin',
      },
      createdAt,
    );
    order.proofStatus = 'requested';
    order.updatedAt = createdAt;
    saveDb(db);
    return clone(log);
  },

  async requestCardRevision(orderId, body) {
    const db = loadDb();
    const order = db.orders.find((row) => row.id === orderId);
    if (!order) throw new StoreError('해당 주문을 찾을 수 없습니다.');
    if (!needsProof(order.product)) throw new StoreError('시안을 확인하는 주문에서만 시안 수정을 요청할 수 있습니다.');
    if (order.proofStatus === 'confirmed') {
      throw new StoreError('이미 시안을 확정한 주문입니다. 확정 후에는 고칠 수 없어요.');
    }
    if (order.proofStatus === 'not_requested' || order.proofStatus === 'design_requested') {
      throw new StoreError('아직 사장님이 시안을 확인해 보내 드리지 않았습니다. 시안 확인 요청이 오면 수정을 요청해 주세요.');
    }
    if (order.cardInfo?.proofSource === 'ai') {
      throw new StoreError('이 주문은 [시안 다시 받기]로 다시 받아 주세요.');
    }
    const trimmed = body.trim();
    if (!trimmed) throw new StoreError('수정하실 내용을 적어 주세요.');
    if (order.proofRevisionCount >= CARD_PROOF.maxRevisions) {
      throw new StoreError(`시안 수정은 최대 ${CARD_PROOF.maxRevisions}회까지만 가능합니다 (${CARD_PROOF.maxRevisions}회 초과 수정 불가).`);
    }
    const createdAt = nowIso();
    const version = latestProofVersion(db, orderId) || null;
    const log = proofLog(
      db,
      orderId,
      {
        orderId,
        kind: 'revision',
        version,
        body: trimmed,
        actor: 'customer',
      },
      createdAt,
    );
    order.proofRevisionCount += 1;
    order.proofStatus = 'revision_requested';
    order.updatedAt = createdAt;
    saveDb(db);
    return clone(log);
  },

  async confirmCardProof(orderId, variant, chosenVersion) {
    const db = loadDb();
    const order = db.orders.find((row) => row.id === orderId);
    if (!order) throw new StoreError('해당 주문을 찾을 수 없습니다.');
    if (!needsProof(order.product)) throw new StoreError('시안을 확인하는 주문에서만 시안을 확정할 수 있습니다.');
    if (order.status === 'canceled') throw new StoreError('취소한 주문이에요.');
    if (order.proofStatus === 'confirmed') {
      throw new StoreError('이미 시안을 확정한 주문입니다.');
    }
    const approved = db.cardProofLogs.filter((row) => row.orderId === orderId && row.kind === 'approve').map((row) => row.version ?? 0);
    if (chosenVersion && !approved.includes(chosenVersion)) throw new StoreError('사장님이 보내 드린 시안 중에서 골라 주세요.');
    const version = chosenVersion || latestProofVersion(db, orderId);
    if (version === 0) {
      throw new StoreError('아직 확인하실 시안이 없습니다. 시안 확인 요청이 오면 확정해 주세요.');
    }
    if (db.cardProofLogs.some((row) => row.orderId === orderId && row.kind === 'repick' && row.version === version && row.variant === (variant ?? null))) {
      throw new StoreError('고르신 용지에 맞지 않는 시안이에요. 다른 시안을 골라 주세요.');
    }
    const createdAt = nowIso();
    const candidates = db.cardProofLogs.filter(
      (row) => row.orderId === orderId && row.kind === 'proof' && row.version === version,
    );
    const isAi = order.cardInfo?.proofSource === 'ai';
    if (isAi && candidates.length > 1 && !variant) throw new StoreError('마음에 드는 시안을 한 장 골라 주세요.');
    const confirmedProof = (variant ? candidates.find((row) => row.variant === variant) : null) ?? candidates[0];
    if (variant && confirmedProof?.variant !== variant) throw new StoreError('고른 시안을 찾지 못했어요. 새로고침 후 다시 골라 주세요.');
    const log = proofLog(
      db,
      orderId,
      {
        orderId,
        kind: 'confirm',
        version,
        body: confirmedProof?.variant ? `고객 시안 확정 (v${version} · ${confirmedProof.variant}번)` : `고객 시안 확정 (v${version})`,
        variant: confirmedProof?.variant ?? null,
        proofUrl: confirmedProof?.proofUrl ?? null,
        proofFileName: confirmedProof?.proofFileName ?? null,
        proofFileType: confirmedProof?.proofFileType ?? null,
        actor: 'customer',
      },
      createdAt,
    );
    if (confirmedProof) confirmedProof.retain = order.fileRetentionConsent;
    order.proofStatus = 'confirmed';
    order.proofConfirmedAt = createdAt;
    order.proofConfirmedVersion = version;
    order.dueShipDate = isoDate(cardDueShipDate(createdAt, isGoods(order.product) ? GOODS_LEAD[order.product].days : CARD_PROOF.leadBusinessDays));
    order.updatedAt = createdAt;
    saveDb(db);
    return clone(log);
  },

  async listAiProofJobs(orderId) {
    const db = loadDb();
    return clone(db.aiJobs.filter((job) => job.orderId === orderId).sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
  },

  async getProofProgress(orderId) {
    const job = loadDb().aiJobs.filter((row) => row.orderId === orderId && row.kind === 'make_previews').pop();
    if (!job) return null;
    const progress = demoProgress(job);
    if (job.status === 'queued' && progress.status === 'done') await demoStore.runDemoPc?.(job.id);
    return progress;
  },

  async requestAiProofRedo(orderId, note) {
    const db = loadDb();
    const order = db.orders.find((row) => row.id === orderId);
    if (!order || order.cardInfo?.proofSource !== 'ai') throw new StoreError('AI 시안 주문이 아니에요.');
    if (order.proofStatus === 'confirmed') throw new StoreError('고객이 이미 시안을 확정한 주문이에요.');
    const createdAt = nowIso();
    const last = [...db.aiJobs].reverse().find((job) => job.orderId === orderId && job.kind === 'make_previews');
    const job = queueAiJob(db, order, { kind: 'make_previews', mode: last?.mode ?? 'auto', charged: false, note: note || '사장님 다시 만들기' }, createdAt);
    proofLog(db, orderId, { orderId, kind: 'request', body: `사장님 [다시 만들기 요청]${note.trim() ? ` · ${note.trim()}` : ''}`, actor: 'admin' }, createdAt);
    order.updatedAt = createdAt;
    saveDb(db);
    return clone(job);
  },

  async requestAiProofRound(orderId, mode, note) {
    const db = loadDb();
    const order = db.orders.find((row) => row.id === orderId);
    if (!order || order.cardInfo?.proofSource !== 'ai') throw new StoreError('AI 시안 주문이 아니에요.');
    if (order.proofStatus === 'confirmed') throw new StoreError('이미 시안을 확정한 주문입니다.');
    if (order.proofStatus !== 'requested') {
      throw new StoreError('지금 받은 시안을 확인한 뒤에 다시 받을 수 있어요.');
    }
    if (!isAiProofMode(mode)) throw new StoreError('시안 받을 방법을 골라 주세요.');
    if (mode === 'manual' && !note.trim()) throw new StoreError('원하는 배경·색·배치를 적어 주세요.');
    const createdAt = nowIso();
    const job = queueAiJob(db, order, { kind: 'make_previews', mode, charged: true, note }, createdAt);
    proofLog(
      db,
      orderId,
      {
        orderId,
        kind: 'revision',
        version: latestProofVersion(db, orderId) || null,
        body: `[${AI_PROOF_MODE_LABEL[mode]}] ${note.trim() || '다른 시안으로 다시 받기'}`,
        actor: 'customer',
      },
      createdAt,
    );
    order.proofStatus = 'revision_requested';
    order.updatedAt = createdAt;
    saveDb(db);
    return clone(job);
  },

  async notifyProofReady() {
    // 데모에서는 실제로 보내지 않습니다 — 화면에서 안내 문구 복사·메일 쓰기로 대신합니다.
    return null;
  },

  async requestLogoEnhance(logo) {
    return requestDemoEnhance(logo);
  },

  async getLogoEnhance(id) {
    return getDemoEnhance(id);
  },

  async getPcStatus() {
    return clone(loadDb().pcStatus);
  },

  /** 데모 — 가짜 PC가 대기 작업을 처리합니다. 실제 PC는 Worker /pc/jobs/* 로 같은 일을 합니다. */
  async runDemoPc(onlyJobId) {
    const db = loadDb();
    const now = nowIso();
    db.pcStatus = { lastSeenAt: now, agent: '데모 가짜 PC' };
    let done = 0;
    for (const job of db.aiJobs.filter((row) => row.status === 'queued' && (!onlyJobId || row.id === onlyJobId))) {
      const order = db.orders.find((row) => row.id === job.orderId);
      if (!order) continue;
      job.attempts += 1;
      job.claimedAt = now;
      if (job.kind === 'make_previews') {
        const version = latestProofVersion(db, order.id) + 1;
        for (let variant = 1; variant <= AI_PROOF.previewCount; variant += 1) {
          proofLog(
            db,
            order.id,
            {
              orderId: order.id,
              kind: 'proof',
              version,
              variant,
              body: `PC 시안 v${version}-${variant} (${AI_PROOF_MODE_LABEL[job.mode ?? 'auto']} · 사장님 확인 대기)`,
              proofUrl: buildDemoPreviewSvg(order, version, variant),
              proofFileName: `AI시안_v${version}-${variant}.svg`,
              proofFileType: 'image',
              // 3060이 같이 보내는 시안 정보 (draft = 묶음:시안) — 확정 때 그대로 돌려보냄
              meta: { draft: `${version}:${variant}`, no: variant, layout: '데모', type: 'previews', round: version },
              actor: 'system',
            },
            now,
          );
        }
        order.proofStatus = 'pending_review';
      } else {
        // 3060: 고른 시안을 진짜 정보로 확정 → 시안용·인쇄소 접수용 PDF는 3060 안에만 두고(카피박스에 안 올림),
        // 확정 그림(워터마크) 한 장만 올림 (type 'ready'). 영민님이 3060에서 [접수함]을 누르면 상태만 옴.
        proofLog(
          db,
          order.id,
          {
            orderId: order.id,
            kind: 'final',
            version: job.chosenVersion,
            variant: job.chosenVariant,
            body: '확정 시안 준비 끝',
            proofUrl: buildDemoPreviewSvg(order, job.chosenVersion ?? 1, job.chosenVariant ?? 1),
            proofFileName: '확정시안.svg',
            proofFileType: 'image',
            meta: { type: 'ready', draft: `${job.chosenVersion ?? 1}:${job.chosenVariant ?? 1}` },
            actor: 'system',
          },
          now,
        );
        order.pcReadyAt = now;
      }
      job.status = 'done';
      job.finishedAt = now;
      order.updatedAt = now;
      done += 1;
    }
    saveDb(db);
    return done;
  },

  async deleteMyData(customerId) {
    const db = loadDb();
    const customer = db.customers.find((row) => row.id === customerId);
    if (!customer) throw new StoreError('손님 정보를 찾을 수 없습니다.');
    const now = nowIso();

    // 인쇄 PDF·보관 사진·메시지·요청사항·주소 등 개인 정보는 즉시 파기
    db.orders
      .filter((order) => order.customerId === customerId)
      .forEach((order) => {
        // 재주문용으로 [보관]한 파일도 주인을 알 수 없게 되므로 함께 파기합니다.
        order.files = [];
        order.pickupPhotos = [];
        order.address = null;
        order.customerRequest = null;
        order.cardText = null;
        order.cardInfo = null;
        order.updatedAt = now;
      });
    db.messages = db.messages.filter((message) => message.customerId !== customerId);
    db.cardProofLogs
      .filter((log) => log.customerId === customerId)
      .forEach((log) => {
        // 시안 파일에도 성함·연락처가 들어가므로 탈퇴 시 파기하고, 기록(종류·시각·버전)만 남깁니다.
        log.proofUrl = null;
        log.proofFileName = null;
        log.retain = false;
        log.body = log.kind === 'note' || log.kind === 'revision' ? '(탈퇴로 삭제됨)' : log.body;
      });
    db.reviews
      .filter((review) => review.customerId === customerId)
      .forEach((review) => {
        review.photoUrl = null;
        review.body = '탈퇴한 고객의 리뷰입니다.';
      });

    // 시안 모드는 이 브라우저에만 저장하므로 거래 기록(trade_records)을 따로 옮기지 않습니다.
    customer.name = '탈퇴한 고객';
    customer.phone = '00000000000';
    customer.email = null;
    customer.deletedAt = now;
    customer.updatedAt = now;
    if (db.sessionCustomerId === customerId) db.sessionCustomerId = null;
    saveDb(db);
  },

  async seedSampleData() {
    const db = loadDb();
    if (db.orders.length > 0) return;

    const seeds: {
      name: string;
      phone: string;
      provider: AccountProvider;
      request: string;
      createdAt: Date;
      status: OrderStatus;
      payment: 'awaiting' | 'confirmed';
      quoteInput: SeedQuoteInput;
      file: { name: string; size: number; pages: number | null } | null;
      address?: string;
    }[] = [
      {
        name: DEMO_USER_NAME,
        phone: DEMO_USER_PHONE,
        provider: 'kakao',
        request: '표지 컬러로, 나머지는 흑백 / 방문 수령 때 사진으로 확인할게요',
        createdAt: daysAgo(12, 10, 12),
        status: 'delivered',
        payment: 'confirmed',
        quoteInput: {
          product: 'print',
          size: 'A4',
          color: 'mono',
          sides: 'double',
          pages: 24,
          copies: 2,
          binding: 'coil',
          packaging: 'box',
          cardPaper: 'snow250',
          cardPrint: 'single4',
          cardUnits: 1,
          cardInfo: EMPTY_CARD_INFO,
          cardText: '',
          pickup: 'store',
          deliverySpeed: 'normal',
        },
        file: { name: '중간고사-기출-수학.pdf', size: 842_112, pages: 24 },
      },
      {
        name: '김민수',
        phone: '01023456789',
        provider: 'naver',
        request: '회사 제출용이라 깔끔하게 부탁드려요',
        createdAt: daysAgo(0, 9, 40),
        status: 'printing',
        payment: 'awaiting',
        quoteInput: {
          product: 'print',
          size: 'A4',
          color: 'mono',
          sides: 'single',
          pages: 18,
          copies: 1,
          binding: 'none',
          packaging: 'none',
          cardPaper: 'snow250',
          cardPrint: 'single4',
          cardUnits: 1,
          cardInfo: EMPTY_CARD_INFO,
          cardText: '',
          pickup: 'delivery',
          deliverySpeed: 'normal',
        },
        file: { name: '2026-사업계획서.pdf', size: 1_240_552, pages: 18 },
        address: '서울 마포구 월드컵북로 100, 3층',
      },
      {
        name: '이서연',
        phone: '01034567890',
        provider: 'google',
        request: '스프링 제본으로 3부, 급하지 않습니다',
        createdAt: daysAgo(6, 15, 5),
        status: 'shipped',
        payment: 'confirmed',
        quoteInput: {
          product: 'print',
          size: 'A4',
          color: 'mono',
          sides: 'double',
          pages: 62,
          copies: 3,
          binding: 'coil',
          packaging: 'none',
          cardPaper: 'snow250',
          cardPrint: 'single4',
          cardUnits: 1,
          cardInfo: EMPTY_CARD_INFO,
          cardText: '',
          pickup: 'delivery',
          deliverySpeed: 'eco',
        },
        file: { name: '졸업논문-최종.pdf', size: 3_402_880, pages: 62 },
        address: '경기 고양시 일산동구 중앙로 100',
      },
      {
        name: '박지훈',
        phone: '01045678901',
        provider: 'guest',
        request: '디자인 파일 없이 문구만 남깁니다. 시안 먼저 보여 주세요.',
        createdAt: daysAgo(3, 18, 30),
        status: 'received',
        payment: 'awaiting',
        quoteInput: {
          product: 'card',
          size: 'A4',
          color: 'color',
          sides: 'single',
          pages: 1,
          copies: 1,
          binding: 'none',
          packaging: 'none',
          cardPaper: 'banu250',
          cardPrint: 'double4',
          cardUnits: 1,
          cardInfo: {
            name: '박지훈',
            title: '실장',
            company: '한결설계',
            englishName: '',
            industry: '건축 설계',
            brandDescription: '주거·상가 설계를 하는 5인 규모 설계사무소',
            mood: '차분·신뢰감 있는 분위기',
            phone: '010-4567-8901',
            email: 'jihoon@example.com',
            address: '경기도 고양시 일산동구 중앙로 100',
          },
          cardText: '앞면은 회사 로고와 이름, 뒷면은 계좌와 연락처를 넣고 싶어요.',
          pickup: 'delivery',
          deliverySpeed: 'normal',
        },
        file: null,
      },
      {
        name: '최유진',
        phone: '01056789012',
        provider: 'kakao',
        request: '스프링 제본, 표지 없이',
        createdAt: daysAgo(1, 20, 10),
        status: 'done',
        payment: 'confirmed',
        quoteInput: {
          product: 'print',
          size: 'A4',
          color: 'mono',
          sides: 'double',
          pages: 60,
          copies: 1,
          binding: 'coil',
          packaging: 'box',
          cardPaper: 'snow250',
          cardPrint: 'single4',
          cardUnits: 1,
          cardInfo: EMPTY_CARD_INFO,
          cardText: '',
          pickup: 'store',
          deliverySpeed: 'eco',
        },
        file: { name: '강의자료-모음.pdf', size: 2_100_400, pages: 60 },
      },
    ];

    for (const seed of seeds) {
      const customer = await demoStore.ensureCustomer({
        name: seed.name,
        phone: seed.phone,
        provider: seed.provider,
      });
      const createdAt = seed.createdAt.toISOString();
      const order = buildOrder(
        db,
        customer,
        {
          quote: seedQuote(seed.quoteInput, seed.createdAt),
          customerRequest: seed.request,
          pickup: seed.quoteInput.pickup,
          address: seed.address ?? '',
          files: seed.file ? [{ ...seed.file, role: 'body' }] : [],
          paymentMethod: 'card',
          refundConsentAt: createdAt,
        },
        createdAt,
      );
      if (seed.payment === 'confirmed') {
        order.paymentStatus = 'confirmed';
        order.paymentConfirmedAt = new Date(seed.createdAt.getTime() + 25 * 60 * 1000).toISOString();
      }
      // 상태 이력도 당시 시각으로 남깁니다.
      if (seed.status !== 'received') {
        const flow: OrderStatus[] = ['printing', 'done', 'shipped', 'delivered'];
        const target = flow.indexOf(seed.status);
        flow.slice(0, target + 1).forEach((status, index) => {
          const at = new Date(seed.createdAt.getTime() + (index + 1) * 6 * 60 * 60 * 1000).toISOString();
          order.status = status;
          order.acceptedAt ??= at;
          order.updatedAt = at;
          if ((status === 'shipped' || status === 'delivered') && !order.pdfPurgeAt) {
            order.pdfPurgeAt = pdfPurgeDate(at)?.toISOString() ?? null;
          }
          db.statusHistory.unshift({
            id: uid(),
            orderId: order.id,
            customerId: order.customerId,
            fromStatus: null,
            toStatus: status,
            changedBy: null,
            note: '사장님 상태 변경',
            createdAt: at,
          });
        });
      }
      if (seed.name === DEMO_USER_NAME) {
        db.messages.push({
          id: uid(),
          orderId: order.id,
          customerId: order.customerId,
          author: 'customer',
          body: '혹시 오늘 저녁 7시까지 찾을 수 있을까요?',
          createdAt: new Date(seed.createdAt.getTime() + 60 * 60 * 1000).toISOString(),
          checkedAt: null,
        });
        db.messages.push({
          id: uid(),
          orderId: order.id,
          customerId: order.customerId,
          author: 'admin',
          body: '네, 6시까지 준비해 두겠습니다. 보관 사진도 올려 둘게요!',
          createdAt: new Date(seed.createdAt.getTime() + 80 * 60 * 1000).toISOString(),
          checkedAt: null,
        });
        db.reviews.push({
          id: uid(),
          orderId: order.id,
          customerId: order.customerId,
          rating: 5,
          body: '깔끔하게 잘 나왔고 보관 사진까지 확인할 수 있어서 좋았어요.',
          photoUrl: null,
          photoCard: false,
          visible: true,
          adminReply: '감사합니다! 다음에도 찾아 주세요.',
          adminReplyAt: new Date(seed.createdAt.getTime() + 3 * 24 * 60 * 60 * 1000).toISOString(),
          createdAt: new Date(seed.createdAt.getTime() + 2 * 24 * 60 * 60 * 1000).toISOString(),
        });
      }
    }

    // 명함 예시 주문에는 사장님이 1차 시안을 올려 둔 상태로 시작합니다 (고객 확정 전).
    const cardSeed = db.orders.find((order) => order.product === 'card');
    if (cardSeed && cardSeed.proofStatus === 'not_requested') {
      const at = new Date(new Date(cardSeed.createdAt).getTime() + 3 * 60 * 60 * 1000).toISOString();
      proofLog(
        db,
        cardSeed.id,
        {
          orderId: cardSeed.id,
          kind: 'proof',
          version: 1,
          body: '1차 시안 업로드',
          proofUrl: demoProofSvg(cardSeed.cardInfo?.name ?? '홍길동', 1),
          proofFileName: '시안_v1.svg',
          proofFileType: 'image',
          actor: 'admin',
        },
        at,
      );
      cardSeed.proofStatus = 'requested';
      cardSeed.updatedAt = at;
    }

    saveDb(db);
  },
};

export { demoStore, DEMO_KEY };
