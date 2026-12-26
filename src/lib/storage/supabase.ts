/**
 * Supabase 저장소 — PostgREST(REST) 경유
 *
 * · VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY 가 있으면 이 저장소가 선택됩니다.
 * · RLS 때문에 로그인 세션(access token)이 있어야 읽고 쓸 수 있습니다.
 * · 인쇄 PDF 원본·보관 사진은 Cloudflare R2 에 두고, 여기에는 경로(메타데이터)만 남깁니다.
 * · 사장님 화면 목록은 payment_status <> 'unpaid' 만 조회해 미결제 건을 제외합니다.
 */

import { isProofStep } from '../../config/proof-progress';
import { asGoodsSpec, asGoodsText, goodsNote, isGoods, needsProof } from '../../config/goods';
import { createOrderNumber, needsReply, phoneDigits } from '../order';
import { asBodyPaper } from '../../config/paper';
import { asCoverPaper, asCoverSides } from '../../config/cover';
import { asVolumeEnds } from '../volumes';
import { PICKUP_PHOTO_MAX } from '../../config/store';
import { COPYRIGHT_VERSION } from '../../config/copyright';
import { orderLinkUrl } from '../order-link';
import { pdfPurgeDate } from '../../config/delivery';
import { FILES_API_URL, offersFileRetention } from '../../config/files';
import { asOrderStatus, asPaymentMethod, asPaymentStatus, type OrderStatus } from '../../config/status';
import {
  isCardPrintMode,
  isCardPaper,
  isCardSize,
  type CardInfo,
  type CardPaper,
  type CardPrintMode,
  type CardProofStatus,
  type CardSize,
} from '../../config/business-card';
import type { BindingId, ColorMode, ProductKind, Sides } from '../../config/pricing';
import { isProductKind } from '../../config/pricing';
import {
  LOOKUP_ERROR,
  FilePreparingError,
  StoreError,
  type AiProofJob,
  type CardProofLog,
  type BackupFile,
  type CancelRefund,
  type DbBackupRun,
  type OrderMirrorCheck,
  type OrderMirrorRestore,
  type CardProofUploadInput,
  type CopyboxStore,
  type Customer,
  type GuestOrder,
  type Order,
  type OrderFile,
  type OrderFileRole,
  type OrderMessage,
  type PickupPhoto,
  type ReadySms,
  type ParcelRecord,
  type Review,
} from './types';

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();
/** 로그인 세션 보관 키 — 같은 기기·브라우저에서 다시 열어도 주문 이력이 이어지도록 localStorage 에 둡니다. */
const SESSION_KEY = 'copybox.supabase.session';
/** 예전 버전이 쓰던 키 — 남아 있으면 지웁니다. */
const LEGACY_TOKEN_KEY = 'copybox.supabase.access_token';

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

/* ------------------------------------------------------------------------- */
/* 로그인 세션 (Supabase Auth · REST)                                          */
/*   · 손님: 주문 직전에 익명 계정을 자동으로 만듭니다(비회원 주문).              */
/*   · 사장님: 이메일·비밀번호로 로그인하고, staff_members 에 있어야 관리자입니다. */
/* ------------------------------------------------------------------------- */

interface AuthSession {
  accessToken: string;
  refreshToken: string;
  /** 만료 시각 (epoch 초) */
  expiresAt: number;
  userId: string;
}

interface AuthResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  expires_at?: number;
  user?: { id?: string } | null;
  msg?: string;
  error_description?: string;
  message?: string;
}

let memorySession: AuthSession | null = null;

function readSession(): AuthSession | null {
  if (memorySession) return memorySession;
  try {
    localStorage.removeItem(LEGACY_TOKEN_KEY);
    sessionStorage.removeItem(LEGACY_TOKEN_KEY);
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthSession>;
    if (!parsed.accessToken || !parsed.refreshToken || !parsed.userId || !parsed.expiresAt) return null;
    memorySession = parsed as AuthSession;
    return memorySession;
  } catch {
    return null;
  }
}

function writeSession(session: AuthSession | null): void {
  memorySession = session;
  try {
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    /* 저장이 막힌 브라우저에서는 이 탭에서만 유지합니다. */
  }
}

/** 로그인 전에는 공개 키만 보냅니다. 새 공개 키(sb_publishable_…)는 JWT 가 아니라서 Authorization 에 넣으면 거절됩니다. */
function authHeaders(token?: string): Record<string, string> {
  const bearer = token ?? (SUPABASE_ANON_KEY.startsWith('sb_') ? '' : SUPABASE_ANON_KEY);
  return { apikey: SUPABASE_ANON_KEY, ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}) };
}

async function authRequest(path: string, body: unknown, bearer?: string): Promise<AuthSession> {
  const response = await fetch(`${SUPABASE_URL}/auth/v1/${path}`, {
    method: 'POST',
    headers: {
      ...authHeaders(bearer),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  let data: AuthResponse = {};
  try {
    data = (await response.json()) as AuthResponse;
  } catch {
    /* ignore */
  }
  if (!response.ok || !data.access_token || !data.refresh_token || !data.user?.id) {
    const detail = data.msg ?? data.error_description ?? data.message ?? '';
    throw new StoreError(`로그인하지 못했습니다 (${response.status}). ${detail}`.trim());
  }
  const expiresAt = data.expires_at ?? Math.floor(Date.now() / 1000) + (data.expires_in ?? 3600);
  const session: AuthSession = {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt,
    userId: data.user.id,
  };
  writeSession(session);
  return session;
}

let refreshing: Promise<AuthSession | null> | null = null;

/** 유효한 세션을 돌려줍니다. 만료 1분 전이면 refresh token 으로 새로 받습니다. */
async function currentSession(): Promise<AuthSession | null> {
  const session = readSession();
  if (!session) return null;
  if (session.expiresAt - 60 > Date.now() / 1000) return session;
  if (!refreshing) {
    refreshing = authRequest('token?grant_type=refresh_token', { refresh_token: session.refreshToken })
      .catch(() => {
        // refresh token 도 만료·폐기됐으면 세션을 비웁니다.
        writeSession(null);
        return null;
      })
      .finally(() => {
        refreshing = null;
      });
  }
  return refreshing;
}

/** 비회원 손님용 익명 계정 — 대시보드에서 Anonymous sign-ins 를 켜야 합니다. */
async function signInAnonymously(): Promise<AuthSession> {
  try {
    return await authRequest('signup', { data: {} });
  } catch (error) {
    throw new StoreError(
      `비회원 주문용 로그인을 만들지 못했습니다. (사장님: Supabase > Authentication 에서 Anonymous sign-ins 를 켜 주세요) ${
        error instanceof Error ? error.message : ''
      }`.trim(),
    );
  }
}

async function ensureSession(): Promise<AuthSession> {
  return (await currentSession()) ?? signInAnonymously();
}

async function signOutSession(): Promise<void> {
  const session = readSession();
  writeSession(null);
  if (!session) return;
  try {
    await fetch(`${SUPABASE_URL}/auth/v1/logout`, {
      method: 'POST',
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${session.accessToken}` },
    });
  } catch {
    /* 서버 로그아웃이 실패해도 이 기기에서는 이미 지웠습니다. */
  }
}

interface CustomerRow {
  id: string;
  auth_user_id: string | null;
  name: string;
  phone: string;
  email: string | null;
  provider: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

interface OrderFileRow {
  id: string;
  order_id: string;
  customer_id: string;
  file_name: string;
  file_size: number | null;
  page_count: number | null;
  storage_path: string | null;
  role?: string | null;
  sort_order?: number | null;
  retain?: boolean | null;
  in_vault?: boolean | null;
  created_at: string;
}

interface PickupPhotoRow {
  id: string;
  order_id: string;
  customer_id: string;
  photo_url: string;
  caption: string | null;
  created_at: string;
}

interface OrderRow {
  id: string;
  order_number: string;
  customer_id: string;
  status: string;
  product: string | null;
  paper_size: string;
  color_mode: string;
  sides: string;
  pages: number;
  color_pages?: number | null;
  mono_pages?: number | null;
  copies: number;
  binding: string;
  card_paper: string | null;
  card_print: string | null;
  card_size: string | null;
  card_qty: number | null;
  card_text: string | null;
  card_info: CardInfo | Record<string, unknown> | null;
  goods_spec?: unknown;
  proof_status: string | null;
  proof_revision_count: number | null;
  proof_confirmed_at: string | null;
  proof_confirmed_version: number | null;
  ai_credits_used?: number | null;
  pc_ready_at?: string | null;
  pc_received_at?: string | null;
  accepted_at?: string | null;
  cancel_reason?: Order['cancelReason'];
  cancel_requested_at?: string | null;
  cancel_request?: string | null;
  cancel_refused_at?: string | null;
  cancel_refusal?: string | null;
  page_unit_price: number;
  binding_unit_price: number;
  single_volume?: boolean | null;
  volume_ends?: number[] | null;
  color_page_list?: number[] | null;
  gray_page_list?: number[] | null;
  cover_paper?: string | null;
  cover_sides?: string | null;
  body_paper?: string | null;
  cover_color?: string | null;
  cover_pages?: number | null;
  cover_cost?: number | null;
  print_cost: number | null;
  discount_amount: number | null;
  first_order_discount?: boolean | null;
  shipping_fee: number | null;
  packaging_fee: number | null;
  total_price: number;
  delivery_speed: string | null;
  due_ship_date: string | null;
  payment_status: string | null;
  payment_method: string | null;
  payment_confirmed_at: string | null;
  customer_request: string | null;
  pickup: string | null;
  address: string | null;
  pdf_purge_at: string | null;
  parcel_actual_boxes?: number | null;
  parcel_actual_grams?: number | null;
  parcel_actual_fee?: number | null;
  parcel_estimate?: ParcelRecord['estimate'] | null;
  parcel_recorded_at?: string | null;
  pickup_confirmed_at?: string | null;
  pickup_photo_at?: string | null;
  ready_notice_at?: string | null;
  file_retention_consent?: boolean | null;
  info_retention_consent?: boolean | null;
  reorder_of?: string | null;
  created_at: string;
  updated_at: string;
  order_files?: OrderFileRow[];
  pickup_photos?: PickupPhotoRow[];
  customers?: CustomerRow | null;
}

interface StatusHistoryRow {
  id: string;
  order_id: string;
  customer_id: string;
  from_status: string | null;
  to_status: string;
  changed_by: string | null;
  note: string | null;
  created_at: string;
}

interface MessageRow {
  id: string;
  order_id: string;
  customer_id: string;
  author: string;
  body: string;
  created_at: string;
  checked_at: string | null;
}

interface ReviewRow {
  id: string;
  order_id: string;
  customer_id: string;
  rating: number;
  body: string;
  photo_url: string | null;
  photo_card?: boolean;
  visible: boolean;
  admin_reply: string | null;
  admin_reply_at: string | null;
  created_at: string;
}

interface CardProofLogRow {
  id: string;
  order_id: string;
  customer_id: string;
  kind: string;
  version: number | null;
  body: string | null;
  proof_url: string | null;
  proof_file_name: string | null;
  proof_file_type: string | null;
  retain?: boolean | null;
  variant?: number | null;
  image_key?: string | null;
  back_key?: string | null;
  meta?: Record<string, unknown> | null;
  actor: string;
  created_at: string;
}

interface AiProofJobRow {
  id: string;
  order_id: string;
  kind: string;
  status: string;
  mode: string | null;
  charged: boolean;
  note: string | null;
  chosen_version: number | null;
  chosen_variant: number | null;
  attempts: number;
  error: string | null;
  claimed_at: string | null;
  finished_at: string | null;
  created_at: string;
}

/** copybox_proof_progress() 의 답 (43차) */
interface ProofProgressRow {
  job_id: string;
  status: AiProofJob['status'];
  step: string | null;
  n: number | null;
  total: number | null;
  eta_sec: number | null;
  age_sec: number;
  ahead: number;
}

function mapAiJob(row: AiProofJobRow): AiProofJob {
  return {
    id: row.id,
    orderId: row.order_id,
    kind: row.kind === 'make_print_pdf' ? 'make_print_pdf' : 'make_previews',
    status: (['queued', 'claimed', 'done', 'failed', 'canceled'] as const).find((value) => value === row.status) ?? 'queued',
    mode: row.mode === 'manual' ? 'manual' : row.mode === 'auto' ? 'auto' : null,
    charged: Boolean(row.charged),
    note: row.note,
    chosenVersion: row.chosen_version,
    chosenVariant: row.chosen_variant,
    attempts: row.attempts,
    error: row.error,
    claimedAt: row.claimed_at,
    finishedAt: row.finished_at,
    createdAt: row.created_at,
  };
}

const FILE_ROLES: OrderFileRole[] = ['body', 'cover', 'logo', 'sample', 'back', 'print', 'design'];

function mapCustomer(row: CustomerRow): Customer {
  return {
    id: row.id,
    authUserId: row.auth_user_id,
    name: row.name,
    phone: row.phone,
    email: row.email,
    provider: (row.provider as Customer['provider']) ?? 'guest',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

function mapFile(row: OrderFileRow): OrderFile {
  return {
    id: row.id,
    orderId: row.order_id,
    customerId: row.customer_id,
    fileName: row.file_name,
    fileSize: row.file_size,
    pageCount: row.page_count,
    storagePath: row.storage_path,
    role: FILE_ROLES.find((role) => role === row.role) ?? 'body',
    sortOrder: Number(row.sort_order ?? 1),
    retain: Boolean(row.retain),
    inVault: Boolean(row.in_vault),
    createdAt: row.created_at,
  };
}

function mapPhoto(row: PickupPhotoRow): PickupPhoto {
  return {
    id: row.id,
    orderId: row.order_id,
    customerId: row.customer_id,
    photoUrl: row.photo_url,
    caption: row.caption,
    createdAt: row.created_at,
  };
}

function mapOrder(row: OrderRow): Order {
  const binding = (row.binding === 'coil' || row.binding === 'wire' ? row.binding : 'none') as BindingId;
  return {
    id: row.id,
    orderNumber: row.order_number,
    customerId: row.customer_id,
    status: asOrderStatus(row.status),
    product: (isProductKind(row.product) ? row.product : 'print') as ProductKind,
    paperSize: 'A4',
    colorMode: (row.color_mode === 'color' ? 'color' : row.color_mode === 'mixed' ? 'mixed' : 'mono') as ColorMode,
    sides: (row.sides === 'double' ? 'double' : 'single') as Sides,
    pages: row.pages,
    colorPages: row.color_pages ?? null,
    monoPages: row.mono_pages ?? null,
    colorPageList: row.color_page_list ?? null,
    grayPageList: row.gray_page_list ?? null,
    copies: row.copies,
    binding,
    cardPaper: isCardPaper(row.card_paper) ? (row.card_paper as CardPaper) : null,
    cardPrint: isCardPrintMode(row.card_print) ? (row.card_print as CardPrintMode) : null,
    cardSize: isCardSize(row.card_size)
      ? (row.card_size as CardSize)
      : row.product === 'card'
        ? 'standard'
        : null,
    cardQty: row.card_qty ?? null,
    cardText: row.card_text ?? null,
    cardInfo: isGoods(row.product) ? null : (row.card_info as CardInfo | null) ?? null,
    goods: asGoodsSpec(row.goods_spec),
    goodsText: asGoodsText(row.product, row.card_info),
    proofStatus: (row.proof_status as CardProofStatus) ?? (needsProof(row.product) ? 'not_requested' : 'confirmed'),
    proofRevisionCount: row.proof_revision_count ?? 0,
    proofConfirmedAt: row.proof_confirmed_at,
    proofConfirmedVersion: row.proof_confirmed_version,
    aiCreditsUsed: row.ai_credits_used ?? 0,
    pcReadyAt: row.pc_ready_at ?? null,
    pcReceivedAt: row.pc_received_at ?? null,
    acceptedAt: row.accepted_at ?? null,
    cancelReason: row.cancel_reason ?? null,
    cancelRequestedAt: row.cancel_requested_at ?? null,
    cancelRequest: row.cancel_request ?? null,
    cancelRefusedAt: row.cancel_refused_at ?? null,
    cancelRefusal: row.cancel_refusal ?? null,
    pageUnitPrice: row.page_unit_price,
    bindingUnitPrice: row.binding_unit_price,
    singleVolume: row.single_volume === true,
    volumeEnds: asVolumeEnds(row.volume_ends),
    bodyPaper: asBodyPaper(row.body_paper),
    coverColor: row.cover_color === 'color' || row.cover_color === 'mono' ? row.cover_color : 'none',
    coverPaper: asCoverPaper(row.cover_paper),
    coverSides: asCoverSides(row.cover_sides),
    coverPages: Number(row.cover_pages ?? 0),
    coverCost: Number(row.cover_cost ?? 0),
    printCost: row.print_cost ?? row.page_unit_price * row.pages * row.copies,
    discount: row.discount_amount ?? 0,
    firstOrderDiscount: Boolean(row.first_order_discount),
    shippingFee: row.shipping_fee ?? 0,
    packagingFee: row.packaging_fee ?? 0,
    totalPrice: row.total_price,
    deliverySpeed: row.delivery_speed === 'eco' ? 'eco' : 'normal',
    dueShipDate: row.due_ship_date ?? '',
    paymentStatus: asPaymentStatus(row.payment_status),
    paymentMethod: asPaymentMethod(row.payment_method),
    paymentConfirmedAt: row.payment_confirmed_at,
    customerRequest: row.customer_request,
    pickup: row.pickup === 'delivery' || row.pickup === 'gs_half' ? row.pickup : 'store',
    address: row.address,
    pdfPurgeAt: row.pdf_purge_at,
    parcelRecord:
      row.parcel_recorded_at && row.parcel_estimate
        ? {
            actualBoxes: Number(row.parcel_actual_boxes),
            actualGrams: Number(row.parcel_actual_grams),
            actualFee: Number(row.parcel_actual_fee),
            estimate: row.parcel_estimate,
            recordedAt: row.parcel_recorded_at,
          }
        : null,
    pickupConfirmedAt: row.pickup_confirmed_at ?? null,
    pickupPhotoAt: row.pickup_photo_at ?? null,
    readyNoticeAt: row.ready_notice_at ?? null,
    fileRetentionConsent: Boolean(row.file_retention_consent),
    infoRetentionConsent: Boolean(row.info_retention_consent),
    reorderOf: row.reorder_of ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    files: (row.order_files ?? []).map(mapFile),
    pickupPhotos: (row.pickup_photos ?? []).map(mapPhoto),
  };
}

function mapMessage(row: MessageRow): OrderMessage {
  return {
    id: row.id,
    orderId: row.order_id,
    customerId: row.customer_id,
    author: row.author === 'admin' ? 'admin' : 'customer',
    body: row.body,
    createdAt: row.created_at,
    checkedAt: row.checked_at,
  };
}

function mapReview(row: ReviewRow): Review {
  return {
    id: row.id,
    orderId: row.order_id,
    customerId: row.customer_id,
    rating: row.rating,
    body: row.body,
    photoUrl: row.photo_url,
    photoCard: row.photo_card ?? false,
    visible: row.visible,
    adminReply: row.admin_reply,
    adminReplyAt: row.admin_reply_at,
    createdAt: row.created_at,
  };
}

function mapCardProofLog(row: CardProofLogRow): CardProofLog {
  const kinds = ['note', 'request', 'proof', 'approve', 'revision', 'confirm', 'final', 'repick'] as const;
  const kind = kinds.find((value) => value === row.kind) ?? 'note';
  return {
    id: row.id,
    orderId: row.order_id,
    customerId: row.customer_id,
    kind,
    version: row.version,
    body: row.body,
    proofUrl: row.proof_url,
    proofFileName: row.proof_file_name,
    proofFileType: row.proof_file_type,
    retain: Boolean(row.retain),
    variant: row.variant ?? null,
    backUrl: null,
    meta: row.meta ?? null,
    actor: row.actor === 'admin' ? 'admin' : row.actor === 'system' ? 'system' : 'customer',
    createdAt: row.created_at,
  };
}

/**
 * PostgREST 호출. 기본은 로그인 세션이 있어야 합니다(손님 정보 보호).
 * `auth: 'optional'` 이면 로그인 전에도 공개 데이터(공개 후기)를 읽습니다.
 */
async function rest<T>(path: string, init: RequestInit = {}, auth: 'required' | 'optional' = 'required'): Promise<T> {
  const session = await currentSession();
  if (!session && auth === 'required') {
    throw new StoreError('로그인 세션이 없습니다. 손님 정보 보호를 위해 로그인 후에만 읽고 쓸 수 있습니다.');
  }
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      ...authHeaders(session?.accessToken),
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
      ...(init.headers ?? {}),
    },
  });
  if (!response.ok) {
    let detail = '';
    try {
      const body = (await response.json()) as { message?: string; hint?: string };
      detail = body.message ?? '';
    } catch {
      /* ignore */
    }
    throw new StoreError(`Supabase 요청에 실패했습니다 (${response.status}). ${detail}`.trim());
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

interface DbBackupRunRow {
  created_at: string;
  ok: boolean;
  kind: 'auto' | 'manual';
  size_bytes: number | null;
  order_count: number | null;
  detail: string | null;
}

function mapDbBackupRun(row: DbBackupRunRow): DbBackupRun {
  return {
    at: row.created_at,
    ok: row.ok,
    kind: row.kind,
    sizeBytes: row.size_bytes,
    orderCount: row.order_count,
    detail: row.detail,
  };
}

const ORDER_SELECT = 'orders?select=*,order_files(*),pickup_photos(*),customers(*)&order=created_at.desc';

/** 목록 전체 — 1,000건씩 나눠 끝까지 읽습니다 (매출·백업이 최근 500건에서 잘리지 않도록). */
async function restAll<T>(path: string, pageSize = 1000): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const page = await rest<T[]>(`${path}&limit=${pageSize}&offset=${offset}`);
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}

/* ------------------------------------------------------------------------- */
/* 파일 Worker (Cloudflare R2) — 서명 URL 로 브라우저가 R2 에 바로 올립니다.     */
/* ------------------------------------------------------------------------- */

const filesEnabled = Boolean(FILES_API_URL);

async function filesApi<T>(path: string, body: unknown): Promise<T> {
  const session = await currentSession();
  if (!session) throw new StoreError('로그인 세션이 없습니다. 새로고침 후 다시 시도해 주세요.');
  const response = await fetch(`${FILES_API_URL}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${session.accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    /* ignore */
  }
  if (!response.ok) {
    const message = (data as { error?: string } | null)?.error ?? '';
    throw new StoreError(`파일 서버 요청에 실패했습니다 (${response.status}). ${message}`.trim());
  }
  return data as T;
}

/** 내려받기 주소 — 3060·NAS에 보관한 파일이면 꺼내 달라고 부탁하고 FilePreparingError 를 냅니다. */
async function downloadUrl(fileId: string, check = false): Promise<string> {
  const result = await filesApi<{ url: string } | { preparing: true; pcOnline: boolean }>('/download-url', { fileId, check });
  if ('preparing' in result) throw new FilePreparingError(result.pcOnline);
  return result.url;
}

/**
 * 3060 시안 그림은 R2에 있고 DB엔 주소(image_key)만 있습니다 → 파일 Worker에서 보기 주소(1시간)를 받아 채웁니다.
 * 확정(confirm) 기록엔 그림이 없으니 고른 시안의 그림을 같이 보여 줍니다.
 */
async function withProofImages(rows: CardProofLogRow[]): Promise<CardProofLog[]> {
  const logs = rows.map(mapCardProofLog);
  const orderIds = [...new Set(rows.filter((row) => row.image_key).map((row) => row.order_id))];
  if (filesEnabled && orderIds.length > 0) {
    const results = await Promise.all(
      orderIds.map((orderId) =>
        filesApi<{ images: Record<string, { front: string; back: string | null }> }>('/proof-images', { orderId }).catch(() => ({ images: {} })),
      ),
    );
    const images = Object.assign({}, ...results.map((result) => result.images)) as Record<string, { front: string; back: string | null }>;
    for (const log of logs) {
      const image = images[log.id];
      if (image) {
        log.proofUrl = image.front;
        log.backUrl = image.back;
      }
    }
  }
  for (const log of logs) {
    if (log.kind !== 'confirm' || log.proofUrl) continue;
    const chosen = logs.find(
      (row) => row.kind === 'proof' && row.orderId === log.orderId && row.version === log.version && (row.variant ?? 1) === (log.variant ?? 1),
    );
    if (chosen) {
      log.proofUrl = chosen.proofUrl;
      log.backUrl = chosen.backUrl;
    }
  }
  return logs;
}

/** 서명 URL 로 R2 에 올립니다 — 진행률을 보여 주려고 XMLHttpRequest 를 씁니다. */
function putWithProgress(url: string, file: File, onProgress?: (ratio: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(event.loaded / event.total);
    };
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(new StoreError(`파일을 올리지 못했습니다 (${xhr.status}).`));
    xhr.onerror = () => reject(new StoreError('파일을 올리는 중 연결이 끊겼습니다.'));
    xhr.send(file);
  });
}

/** 주문 파일 업로드 — 서명 URL 받기 → R2 에 올리기 → Worker 가 크기 확인 후 주문자·주문에 연결해 기록 */
async function uploadOrderFile(
  orderId: string,
  file: { raw: File; name: string; pages: number | null; role: OrderFileRole; sortOrder: number },
  onProgress?: (ratio: number) => void,
): Promise<OrderFileRow> {
  const { uploadUrl, key } = await filesApi<{ uploadUrl: string; key: string }>('/upload-url', {
    orderId,
    fileName: file.name,
    size: file.raw.size,
    role: file.role,
    sortOrder: file.sortOrder,
  });
  await putWithProgress(uploadUrl, file.raw, onProgress);
  const row = await filesApi<OrderFileRow | null>('/complete', {
    orderId,
    key,
    fileName: file.name,
    pages: file.pages,
    role: file.role,
    sortOrder: file.sortOrder,
  });
  if (!row) throw new StoreError('파일 기록을 저장하지 못했습니다.');
  return row;
}

/** 로그인한 계정에 연결된 손님 한 명 (customers.auth_user_id = 내 계정) */
async function ownCustomer(userId: string): Promise<Customer | null> {
  const rows = await rest<CustomerRow[]>(
    `customers?select=*&auth_user_id=eq.${encodeURIComponent(userId)}&deleted_at=is.null&limit=1`,
  );
  return rows[0] ? mapCustomer(rows[0]) : null;
}

async function readGuestOrder(orderId: string): Promise<GuestOrder | null> {
  const id = encodeURIComponent(orderId);
  const [rows, logs] = await Promise.all([
    rest<OrderRow[]>(`orders?select=*,pickup_photos(*)&id=eq.${id}&limit=1`),
    rest<CardProofLogRow[]>(`card_proof_logs?select=*&order=created_at.asc&limit=500&order_id=eq.${id}`),
  ]);
  return rows[0] ? { order: mapOrder(rows[0]), logs: await withProofImages(logs) } : null;
}

/** 비회원 조회 함수를 부르고, 열린 주문을 읽어 옵니다. 다른 기기에는 세션이 없으니 익명 계정부터 만듭니다. */
async function openGuestOrder(rpc: string, args: Record<string, string>, mismatch: string): Promise<GuestOrder> {
  await ensureSession();
  const result = await rest<{ order_id?: string; error?: string }>(`rpc/${rpc}`, { method: 'POST', body: JSON.stringify(args) });
  if (result.error === 'locked') throw new StoreError(LOOKUP_ERROR.locked);
  const guest = result.order_id ? await readGuestOrder(result.order_id) : null;
  if (!guest) throw new StoreError(mismatch);
  return guest;
}

const supabaseStore: CopyboxStore = {
  mode: 'supabase',

  async getSessionCustomer() {
    const session = await currentSession();
    if (!session) return null;
    // 사장님 계정은 손님 전체를 볼 수 있으므로, 반드시 '내 계정에 연결된 손님'으로 좁혀 찾습니다.
    return ownCustomer(session.userId);
  },

  async startSession() {
    // Supabase 모드의 세션은 로그인 access token 이 담당합니다.
  },

  async ensureCustomer({ name, phone, provider, email }) {
    const normalized = name.trim();
    const digits = phoneDigits(phone);
    const trimmedEmail = email?.trim() ?? '';
    let session = await ensureSession();
    const own = await ownCustomer(session.userId);
    if (own && own.phone === digits && own.name.trim() === normalized) {
      if (trimmedEmail && own.email !== trimmedEmail) {
        await rest<CustomerRow[]>(`customers?id=eq.${encodeURIComponent(own.id)}`, {
          method: 'PATCH',
          body: JSON.stringify({ email: trimmedEmail }),
        }).catch(() => undefined);
        return { ...own, email: trimmedEmail };
      }
      return own;
    }
    if (own) {
      // 이 기기에 다른 손님(또는 사장님) 세션이 남아 있으면, 새 손님용 익명 계정으로 바꿔
      // 손님끼리 주문 이력이 섞이지 않게 합니다.
      await signOutSession();
      session = await signInAnonymously();
    }
    const created = await rest<CustomerRow[]>('customers', {
      method: 'POST',
      body: JSON.stringify({
        auth_user_id: session.userId,
        name: normalized,
        phone: digits,
        provider,
        email: trimmedEmail || null,
      }),
    });
    if (!created[0]) throw new StoreError('손님 정보를 저장하지 못했습니다.');
    return mapCustomer(created[0]);
  },

  async signInDemo() {
    throw new StoreError(
      'Supabase 모드에서는 카카오·네이버·구글 OAuth 연동이 필요합니다. 연동 전에는 연락처로 이어서 주문할 수 있어요.',
    );
  },

  async saveLoginProfile(customer, info) {
    const body = { name: info.name.trim(), phone: phoneDigits(info.phone), email: info.email.trim() || customer.email };
    // 처음 로그인한 손님은 연락처를 받은 뒤에야 손님 기록을 만들 수 있습니다 (customers.phone 필수).
    const session = await ensureSession();
    const own = await ownCustomer(session.userId);
    const rows = own
      ? await rest<CustomerRow[]>(`customers?id=eq.${encodeURIComponent(own.id)}`, { method: 'PATCH', body: JSON.stringify(body) })
      : await rest<CustomerRow[]>('customers', {
          method: 'POST',
          body: JSON.stringify({ ...body, auth_user_id: session.userId, provider: customer.provider }),
        });
    if (!rows[0]) throw new StoreError('손님 정보를 저장하지 못했습니다.');
    return mapCustomer(rows[0]);
  },

  async signOut() {
    await signOutSession();
  },

  async signInStaff(email, password) {
    await signOutSession();
    await authRequest('token?grant_type=password', { email: email.trim(), password });
    const staff = await rest<boolean>('rpc/is_copybox_staff', { method: 'POST', body: '{}' });
    if (!staff) {
      await signOutSession();
      throw new StoreError('사장님 계정으로 등록되지 않은 계정입니다. staff_members 에 등록해 주세요.');
    }
  },

  async isStaff() {
    if (!(await currentSession())) return false;
    try {
      return Boolean(await rest<boolean>('rpc/is_copybox_staff', { method: 'POST', body: '{}' }));
    } catch {
      return false;
    }
  },

  async listOrdersByCustomer(customerId) {
    const rows = await rest<OrderRow[]>(
      `orders?select=*,order_files(*),pickup_photos(*)&customer_id=eq.${encodeURIComponent(
        customerId,
      )}&order=created_at.desc`,
    );
    return rows.map(mapOrder);
  },

  lookupOrder({ orderNumber, phone }) {
    return openGuestOrder('copybox_lookup_order', { p_order_number: orderNumber, p_phone: phoneDigits(phone) }, LOOKUP_ERROR.mismatch);
  },

  openOrderLink(key) {
    return openGuestOrder('copybox_open_order_link', { p_key: key }, LOOKUP_ERROR.link);
  },

  async getGuestOrder(orderId) {
    return (await currentSession()) ? readGuestOrder(orderId) : null;
  },

  async closeGuestOrders() {
    if (await currentSession()) await rest<void>('rpc/copybox_close_guest_orders', { method: 'POST', body: '{}' });
  },

  async requestOrderNumbers(email) {
    await rest<void>('rpc/copybox_request_order_numbers', { method: 'POST', body: JSON.stringify({ p_email: email.trim() }) }, 'optional');
  },

  async getOrderLink(orderId) {
    return orderLinkUrl(await rest<string>('rpc/copybox_staff_order_key', { method: 'POST', body: JSON.stringify({ p_order_id: orderId }) }));
  },

  async listAllOrders() {
    // 사장님 화면 — 결제가 끝난 주문만 (미결제 초안 제외)
    const select = ORDER_SELECT.replace('customers(*)', 'customers(*),order_messages(author,created_at,checked_at)');
    const rows = await restAll<OrderRow & { order_messages: Pick<MessageRow, 'author' | 'created_at' | 'checked_at'>[] }>(
      `${select}&payment_status=neq.unpaid`,
    );
    return rows.map((row) => {
      const customer = row.customers ? mapCustomer(row.customers) : null;
      const messages = row.order_messages.map((message) => ({
        author: message.author,
        createdAt: message.created_at,
        checkedAt: message.checked_at,
      }));
      // 탈퇴한 손님의 글은 내용이 지워져 답할 것이 없습니다.
      return { ...mapOrder(row), customer, needsReply: !customer?.deletedAt && needsReply(messages) };
    });
  },

  async listCustomers() {
    const rows = await restAll<CustomerRow>('customers?select=*&deleted_at=is.null&order=created_at.desc');
    return rows.map(mapCustomer);
  },

  async isFirstOrderOpen() {
    // 처음 온 손님은 아직 로그인 세션이 없습니다.
    return Boolean(await rest<boolean>('rpc/copybox_first_order_open', { method: 'POST', body: '{}' }, 'optional'));
  },

  async createOrder(input) {
    const { quote } = input;
    const orderNumber = createOrderNumber();
    const orderRows = await rest<OrderRow[]>('orders', {
      method: 'POST',
      body: JSON.stringify({
        order_number: orderNumber,
        customer_id: input.customerId,
        status: 'received',
        product: quote.product,
        paper_size: quote.size,
        color_mode: quote.color,
        sides: quote.sides,
        pages: quote.pages,
        color_pages: quote.colorPages > 0 ? quote.colorPages : null,
        mono_pages: quote.monoPages > 0 ? quote.monoPages : null,
        color_page_list: quote.colorPageList,
        gray_page_list: quote.grayPageList,
        copies: quote.copies,
        binding: quote.binding.id,
        card_paper: quote.product === 'card' ? quote.cardPaper : null,
        card_print: quote.product === 'card' ? quote.cardPrint : null,
        card_size: quote.product === 'card' ? quote.cardSize : null,
        card_qty: quote.product === 'card' ? quote.cardQty : null,
        card_text: quote.product === 'card' ? quote.cardText.trim() || null : null,
        card_info: quote.product === 'card' ? quote.cardInfo : quote.goodsText,
        goods_spec: quote.goods,
        proof_status: needsProof(quote.product) ? 'not_requested' : 'confirmed',
        page_unit_price: quote.unitPrice,
        binding_unit_price: quote.bindingUnitPrice,
        single_volume: quote.singleVolume,
        volume_ends: quote.volumeEnds,
        body_paper: quote.bodyPaper,
        cover_color: quote.coverColor,
        cover_paper: quote.coverPaper,
        cover_sides: quote.coverSides,
        cover_pages: quote.coverPages,
        cover_cost: quote.coverCost,
        print_cost: quote.printCost,
        discount_amount: quote.discount,
        first_order_discount: quote.firstOrderDiscount,
        shipping_fee: quote.shippingFee,
        packaging_fee: quote.packagingFee,
        total_price: quote.total,
        delivery_speed: quote.deliverySpeed,
        due_ship_date: quote.dueDate,
        payment_status: 'awaiting_deposit',
        payment_method: input.paymentMethod,
        refund_consent_at: input.refundConsentAt || null,
        copyright_confirmed_at: input.copyrightConfirmedAt || null,
        copyright_version: input.copyrightConfirmedAt ? COPYRIGHT_VERSION : null,
        customer_request: input.customerRequest.trim() || null,
        pickup: quote.pickup,
        address: quote.pickup !== 'store' ? input.address.trim() || null : null,
        file_retention_consent: offersFileRetention(quote.product) && Boolean(input.infoRetentionConsent && input.fileRetentionConsent),
        info_retention_consent: Boolean(input.infoRetentionConsent),
        // 같은 손님·보관된 시안이 아니면 DB 트리거가 비웁니다.
        reorder_of: quote.product === 'card' ? input.reorderOf ?? null : null,
      }),
    });
    const row = orderRows[0];
    if (!row) throw new StoreError('주문을 저장하지 못했습니다.');

    // 본문 1, 2, 3… · 표지 1, 2… 순서를 붙여 그 주문 폴더에 올립니다.
    const counter: Record<string, number> = {};
    const planned = input.files.map((file) => {
      counter[file.role] = (counter[file.role] ?? 0) + 1;
      return { ...file, sortOrder: counter[file.role] };
    });
    const files: OrderFile[] = [];
    const failed: string[] = [];
    const totalBytes = planned.reduce((sum, file) => sum + (file.raw?.size ?? 0), 0) || 1;
    let doneBytes = 0;
    for (const file of planned) {
      if (file.raw && filesEnabled) {
        // 주문을 먼저 저장해야 파일이 그 주문·주문자 경로에 연결됩니다.
        try {
          const size = file.raw.size;
          const fileRow = await uploadOrderFile(
            row.id,
            { raw: file.raw, name: file.name, pages: file.pages, role: file.role, sortOrder: file.sortOrder },
            (ratio) => input.onUploadProgress?.((doneBytes + ratio * size) / totalBytes),
          );
          files.push(mapFile(fileRow));
        } catch (error) {
          failed.push(`${file.name} (${error instanceof Error ? error.message : '알 수 없는 오류'})`);
        } finally {
          doneBytes += file.raw.size;
        }
      } else {
        // 파일 Worker 연결 전 — 이름·크기·페이지 수·순서만 기록합니다(원본은 보관하지 않음).
        const fileRows = await rest<OrderFileRow[]>('order_files', {
          method: 'POST',
          body: JSON.stringify({
            order_id: row.id,
            customer_id: input.customerId,
            file_name: file.name,
            file_size: file.size,
            page_count: file.pages,
            role: file.role,
            sort_order: file.sortOrder,
            storage_path: null,
          }),
        });
        files.push(...fileRows.map(mapFile));
      }
    }
    const uploadWarning = failed.length
      ? `주문(${orderNumber})은 저장됐지만 파일 ${failed.length}개를 올리지 못했어요. 이 파일만 매장으로 다시 보내 주세요: ${failed.join(', ')}`
      : undefined;

    if (needsProof(quote.product)) {
      // ⑦ 주문 메모·명함 정보를 시안 타임라인의 첫 기록으로 남깁니다.
      const noteBody = [
        quote.cardText.trim() ? `명함 문구: ${quote.cardText.trim()}` : '',
        ...goodsNote(quote.product, quote.goodsText),
        quote.product === 'card' && quote.cardInfo ? `명함 정보: ${JSON.stringify({ ...quote.cardInfo, design: undefined })}` : '',
        input.customerRequest.trim() ? `주문 메모: ${input.customerRequest.trim()}` : '',
      ]
        .filter(Boolean)
        .join('\n');
      await rest<CardProofLogRow[]>('card_proof_logs', {
        method: 'POST',
        body: JSON.stringify({
          order_id: row.id,
          customer_id: input.customerId,
          kind: 'note',
          body: noteBody || null,
          actor: 'customer',
        }),
      }).catch(() => undefined);
    }

    return { ...mapOrder(row), files, uploadWarning };
  },

  async updateOrderStatus(orderId, status: OrderStatus) {
    const body: Record<string, unknown> = { status };
    if (status === 'shipped' || status === 'delivered') {
      body.pdf_purge_at = pdfPurgeDate(new Date().toISOString())?.toISOString() ?? null;
    }
    await rest<OrderRow[]>(`orders?id=eq.${encodeURIComponent(orderId)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  },
  async cancelOrder(orderId, reason) {
    return (await filesApi<{ refund: CancelRefund }>('/orders/cancel', { orderId, reason })).refund;
  },
  async requestCancel(orderId, body) {
    await rest('rpc/copybox_request_cancel', { method: 'POST', body: JSON.stringify({ p_order_id: orderId, p_body: body }) });
  },
  async refuseCancel(orderId, body) {
    await rest('rpc/copybox_refuse_cancel', { method: 'POST', body: JSON.stringify({ p_order_id: orderId, p_body: body }) });
  },
  async confirmPayment(orderId) {
    await rest<OrderRow[]>(`orders?id=eq.${encodeURIComponent(orderId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ payment_status: 'confirmed', payment_confirmed_at: new Date().toISOString() }),
    });
  },

  async addPickupPhoto(orderId, photoUrl, caption) {
    const orderRows = await rest<OrderRow[]>(
      `orders?select=customer_id,pickup_photos(*)&id=eq.${encodeURIComponent(orderId)}&limit=1`,
    );
    const order = orderRows[0];
    if (!order) throw new StoreError('해당 주문을 찾을 수 없습니다.');
    if ((order.pickup_photos ?? []).length >= PICKUP_PHOTO_MAX) {
      throw new StoreError(`완성 사진은 주문당 ${PICKUP_PHOTO_MAX}장까지 올릴 수 있어요.`);
    }
    await rest<PickupPhotoRow[]>('pickup_photos', {
      method: 'POST',
      body: JSON.stringify({
        order_id: orderId,
        customer_id: order.customer_id,
        photo_url: photoUrl,
        caption: caption ?? null,
      }),
    });
    const current = await rest<PickupPhotoRow[]>(
      `pickup_photos?select=*&order_id=eq.${encodeURIComponent(orderId)}&order=created_at.asc`,
    );
    return current.map(mapPhoto);
  },

  async markReadyNotice(orderId) {
    await rest<string>('rpc/copybox_mark_ready_notice', { method: 'POST', body: JSON.stringify({ p_order_id: orderId }) });
  },

  async isReadySmsOn() {
    if (!filesEnabled) return false;
    return (await filesApi<{ enabled: boolean }>('/notify/ready-sms-status', {})).enabled;
  },

  async sendReadySms(orderId, input) {
    return filesApi<Pick<ReadySms, 'status' | 'detail'>>('/notify/ready-sms', { orderId, ...input });
  },

  async listReadySms(orderId) {
    const rows = await rest<{ id: string; status: ReadySms['status']; detail: string; created_at: string }[]>(
      `ready_sms_logs?select=id,status,detail,created_at&order_id=eq.${encodeURIComponent(orderId)}&order=created_at.desc`,
    );
    // 결과를 못 받고 2분이 지난 것은 나갔는지 알 수 없습니다 (schema_batch31.sql 과 같은 기준).
    return rows.map((row) => ({
      id: row.id,
      status: row.status === 'sending' && Date.now() - Date.parse(row.created_at) > 120_000 ? 'unknown' : row.status,
      detail: row.detail,
      createdAt: row.created_at,
    }));
  },

  async recordParcel(orderId, input) {
    const at = await rest<string>('rpc/copybox_record_parcel', {
      method: 'POST',
      body: JSON.stringify({
        p_order_id: orderId,
        p_actual_boxes: input.actualBoxes,
        p_actual_grams: input.actualGrams,
        p_actual_fee: input.actualFee,
        p_estimate: input.estimate,
      }),
    });
    return { ...input, recordedAt: at };
  },

  async confirmPickup(orderId) {
    const at = await rest<string>('rpc/copybox_confirm_pickup', {
      method: 'POST',
      body: JSON.stringify({ p_order_id: orderId }),
    });
    return at;
  },

  async removePickupPhoto(orderId, photoId) {
    await rest<void>(`pickup_photos?id=eq.${encodeURIComponent(photoId)}`, { method: 'DELETE' });
    const rows = await rest<PickupPhotoRow[]>(
      `pickup_photos?select=*&order_id=eq.${encodeURIComponent(orderId)}&order=created_at.asc`,
    );
    return rows.map(mapPhoto);
  },

  async listMessages(orderId) {
    const rows = await rest<MessageRow[]>(
      `order_messages?select=*&order_id=eq.${encodeURIComponent(orderId)}&order=created_at.asc`,
    );
    return rows.map(mapMessage);
  },

  async listQuestions(customerId) {
    const mine = customerId ? `&customer_id=eq.${encodeURIComponent(customerId)}` : '';
    const rows = await restAll<MessageRow>(`order_messages?select=*${mine}&order=created_at.asc,id.asc`);
    return rows.map(mapMessage);
  },

  async addMessage({ orderId, author, body }) {
    const trimmed = body.trim();
    if (!trimmed) throw new StoreError('메시지 내용을 입력해 주세요.');
    const orderRows = await rest<OrderRow[]>(
      `orders?select=customer_id&id=eq.${encodeURIComponent(orderId)}&limit=1`,
    );
    const order = orderRows[0];
    if (!order) throw new StoreError('해당 주문을 찾을 수 없습니다.');
    const rows = await rest<MessageRow[]>('order_messages', {
      method: 'POST',
      body: JSON.stringify({
        order_id: orderId,
        customer_id: order.customer_id,
        author,
        body: trimmed.slice(0, 500),
      }),
    });
    if (!rows[0]) throw new StoreError('메시지를 저장하지 못했습니다.');
    return mapMessage(rows[0]);
  },

  async checkQuestion(orderId, until) {
    await rest<void>('rpc/copybox_check_question', {
      method: 'POST',
      body: JSON.stringify({ p_order_id: orderId, p_until: until }),
    });
  },

  async listReviews() {
    const rows = await rest<ReviewRow[]>('reviews?select=*&order=created_at.desc&limit=200', {}, 'optional');
    return rows.map(mapReview);
  },

  async listReviewsForCustomer(customerId) {
    const rows = await rest<ReviewRow[]>(
      `reviews?select=*&customer_id=eq.${encodeURIComponent(customerId)}&order=created_at.desc`,
    );
    return rows.map(mapReview);
  },

  async saveReview(input) {
    const rows = await rest<ReviewRow[]>('reviews', {
      method: 'POST',
      body: JSON.stringify({
        order_id: input.orderId,
        customer_id: input.customerId,
        rating: input.rating,
        body: input.body.trim().slice(0, 200),
        photo_url: input.photoUrl,
      }),
    });
    if (!rows[0]) throw new StoreError('리뷰를 저장하지 못했습니다.');
    return mapReview(rows[0]);
  },

  async setReviewVisibility(reviewId, visible) {
    await rest<ReviewRow[]>(`reviews?id=eq.${encodeURIComponent(reviewId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ visible }),
    });
  },

  async replyReview(reviewId, reply) {
    await rest<ReviewRow[]>(`reviews?id=eq.${encodeURIComponent(reviewId)}`, {
      method: 'PATCH',
      body: JSON.stringify({
        admin_reply: reply.trim() || null,
        admin_reply_at: reply.trim() ? new Date().toISOString() : null,
      }),
    });
  },

  async listStatusHistory() {
    const rows = await restAll<StatusHistoryRow>('order_status_history?select=*&order=created_at.desc');
    return rows.map((row) => ({
      id: row.id,
      orderId: row.order_id,
      customerId: row.customer_id,
      fromStatus: row.from_status ? asOrderStatus(row.from_status) : null,
      toStatus: asOrderStatus(row.to_status),
      changedBy: row.changed_by,
      note: row.note,
      createdAt: row.created_at,
    }));
  },

  async listCardProofLogs(filter) {
    const params: string[] = ['select=*', 'order=created_at.asc', 'limit=500'];
    if (filter?.orderId) params.push(`order_id=eq.${encodeURIComponent(filter.orderId)}`);
    if (filter?.customerId) params.push(`customer_id=eq.${encodeURIComponent(filter.customerId)}`);
    const rows = await rest<CardProofLogRow[]>(`card_proof_logs?${params.join('&')}`);
    return withProofImages(rows);
  },

  async uploadCardProof(orderId, input: CardProofUploadInput) {
    const orderRows = await rest<OrderRow[]>(
      `orders?select=id,customer_id,product,proof_status&id=eq.${encodeURIComponent(orderId)}&limit=1`,
    );
    const order = orderRows[0];
    if (!order) throw new StoreError('해당 주문을 찾을 수 없습니다.');
    if (!needsProof(order.product)) throw new StoreError('시안을 확인하는 주문에만 올릴 수 있습니다.');
    if (order.proof_status === 'confirmed') {
      throw new StoreError('고객이 시안을 확정한 주문에는 새 시안을 올릴 수 없습니다. 새 주문으로 진행해 주세요.');
    }
    const existing = await rest<CardProofLogRow[]>(
      `card_proof_logs?select=version&order_id=eq.${encodeURIComponent(orderId)}&kind=eq.proof`,
    );
    const version = existing.reduce((max, row) => Math.max(max, row.version ?? 0), 0) + 1;
    const rows = await rest<CardProofLogRow[]>('card_proof_logs', {
      method: 'POST',
      body: JSON.stringify({
        order_id: orderId,
        customer_id: order.customer_id,
        kind: 'proof',
        version,
        body: `${version}차 시안 업로드`,
        proof_url: input.fileUrl,
        proof_file_name: input.fileName,
        proof_file_type: input.fileType,
        actor: 'admin',
      }),
    });
    // 등록만으로는 고객에게 공개하지 않습니다 — 사장님 [확인] 후 'requested' 로 바뀝니다.
    await rest<OrderRow[]>(`orders?id=eq.${encodeURIComponent(orderId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ proof_status: 'pending_review' }),
    });
    if (!rows[0]) throw new StoreError('시안을 저장하지 못했습니다.');
    return mapCardProofLog(rows[0]);
  },

  async requestCardDesign(orderId, message) {
    const orderRows = await rest<OrderRow[]>(
      `orders?select=id,customer_id,product,proof_status&id=eq.${encodeURIComponent(orderId)}&limit=1`,
    );
    const order = orderRows[0];
    if (!order) throw new StoreError('해당 주문을 찾을 수 없습니다.');
    if (!needsProof(order.product)) throw new StoreError('시안을 확인하는 주문에서만 요청할 수 있습니다.');
    if (order.proof_status === 'confirmed') throw new StoreError('이미 시안을 확정한 주문입니다.');
    const rows = await rest<CardProofLogRow[]>('card_proof_logs', {
      method: 'POST',
      body: JSON.stringify({
        order_id: orderId,
        customer_id: order.customer_id,
        kind: 'request',
        version: null,
        body: message.trim().slice(0, 2000),
        actor: 'admin',
      }),
    });
    await rest<OrderRow[]>(`orders?id=eq.${encodeURIComponent(orderId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ proof_status: 'design_requested' }),
    });
    if (!rows[0]) throw new StoreError('시안 요청을 기록하지 못했습니다.');
    return mapCardProofLog(rows[0]);
  },

  async approveCardProof(orderId) {
    // 기록 남기기와 상태 변경(고객 링크 열기)을 DB 함수 하나로 한 번에 처리합니다 — 중간에 끊겨도 상태가 꼬이지 않습니다.
    const rows = await rest<CardProofLogRow[] | CardProofLogRow>('rpc/copybox_approve_card_proof', {
      method: 'POST',
      body: JSON.stringify({ p_order_id: orderId }),
    });
    const row = Array.isArray(rows) ? rows[0] : rows;
    if (!row) throw new StoreError('시안 확인을 기록하지 못했습니다.');
    return mapCardProofLog(row);
  },

  async requestCardRevision(orderId, body) {
    // 손님은 주문 행을 직접 고칠 수 없어 RPC(security definer)로 기록·상태를 함께 저장합니다.
    const trimmed = body.trim();
    if (!trimmed) throw new StoreError('수정하실 내용을 적어 주세요.');
    const rows = await rest<CardProofLogRow[] | CardProofLogRow>('rpc/copybox_request_card_revision', {
      method: 'POST',
      body: JSON.stringify({ p_order_id: orderId, p_body: trimmed.slice(0, 1000) }),
    });
    // 행 하나를 돌려주는 DB 함수는 배열이 아니라 객체 하나로 옵니다.
    const row = Array.isArray(rows) ? rows[0] : rows;
    if (!row) throw new StoreError('수정 요청을 저장하지 못했습니다.');
    return mapCardProofLog(row);
  },

  async confirmCardProof(orderId, variant, version) {
    const rows = await rest<CardProofLogRow[] | CardProofLogRow>('rpc/copybox_confirm_card_proof', {
      method: 'POST',
      body: JSON.stringify({ p_order_id: orderId, p_variant: variant ?? null, p_version: version ?? null }),
    });
    // 행 하나를 돌려주는 DB 함수는 배열이 아니라 객체 하나로 옵니다.
    const row = Array.isArray(rows) ? rows[0] : rows;
    if (!row) throw new StoreError('시안 확정을 저장하지 못했습니다.');
    return mapCardProofLog(row);
  },

  async listAiProofJobs(orderId) {
    const rows = await rest<AiProofJobRow[]>(`ai_proof_jobs?select=*&order_id=eq.${encodeURIComponent(orderId)}&order=created_at.asc`);
    return rows.map(mapAiJob);
  },

  async getProofProgress(orderId) {
    const row = await rest<ProofProgressRow | null>('rpc/copybox_proof_progress', { method: 'POST', body: JSON.stringify({ p_order_id: orderId }) });
    if (!row) return null;
    return {
      jobId: row.job_id,
      status: row.status,
      step: isProofStep(row.step) ? row.step : null,
      n: row.n,
      total: row.total,
      etaSec: row.eta_sec,
      ageSec: row.age_sec,
      ahead: row.ahead,
    };
  },

  async requestAiProofRedo(orderId, note) {
    const rows = await rest<AiProofJobRow[] | AiProofJobRow>('rpc/copybox_request_ai_redo', {
      method: 'POST',
      body: JSON.stringify({ p_order_id: orderId, p_note: note }),
    });
    const row = Array.isArray(rows) ? rows[0] : rows;
    if (!row) throw new StoreError('다시 만들기를 요청하지 못했습니다.');
    return mapAiJob(row);
  },

  async requestAiProofRound(orderId, mode, note) {
    const rows = await rest<AiProofJobRow[] | AiProofJobRow>('rpc/copybox_request_ai_round', {
      method: 'POST',
      body: JSON.stringify({ p_order_id: orderId, p_mode: mode, p_note: note }),
    });
    const row = Array.isArray(rows) ? rows[0] : rows;
    if (!row) throw new StoreError('시안을 다시 요청하지 못했습니다.');
    return mapAiJob(row);
  },

  // 매장 PC와 Worker(/logo/*)를 연결하면 바꿉니다 — docs/ai-proof-pc-api.md '로고 보정'. 그 전에는 '쉬는 중'으로 보입니다.
  async requestLogoEnhance() {
    return { id: '', status: 'off' };
  },

  async getLogoEnhance(id) {
    return { id, status: 'off' };
  },

  async getPcStatus() {
    const rows = await rest<{ last_seen_at: string | null; agent: string | null }[]>('pc_status?select=last_seen_at,agent&id=eq.1');
    return { lastSeenAt: rows[0]?.last_seen_at ?? null, agent: rows[0]?.agent ?? null };
  },

  async notifyProofReady(orderId) {
    if (!filesEnabled) return null;
    const result = await filesApi<{ ok: boolean; channel: string }>('/notify/proof-ready', { orderId });
    return { channel: result.channel };
  },

  async deleteMyData(customerId) {
    // 앱에서는 DELETE 권한이 없습니다. 개인정보 파기는 RPC(security definer)로만 수행합니다.
    await rest<void>('rpc/copybox_delete_my_data', {
      method: 'POST',
      body: JSON.stringify({ p_customer_id: customerId }),
    });
    await signOutSession();
  },

  async seedSampleData() {
    throw new StoreError('Supabase 모드에서는 예시 데이터를 넣지 않습니다.');
  },

  filesEnabled,

  async setFileRetain(fileId, retain) {
    await rest<void>('rpc/copybox_set_file_retain', {
      method: 'POST',
      body: JSON.stringify({ p_file_id: fileId, p_retain: retain }),
    });
  },

  async setProofRetain(logId, retain) {
    await rest<void>('rpc/copybox_set_proof_retain', {
      method: 'POST',
      body: JSON.stringify({ p_log_id: logId, p_retain: retain }),
    });
  },

  async getFileDownloadUrl(fileId) {
    if (!filesEnabled) return null;
    return downloadUrl(fileId);
  },

  async readOrderFile(file, check) {
    if (!filesEnabled || !file.storagePath) return null;
    const response = await fetch(await downloadUrl(file.id, check));
    if (!response.ok) throw new StoreError('파일을 내려받지 못했어요. 잠시 뒤 다시 눌러 주세요.');
    return new Uint8Array(await response.arrayBuffer());
  },

  async listBackupFiles(range) {
    if (!filesEnabled) return [];
    const { files } = await filesApi<{ files: BackupFile[] }>('/backup/files', range);
    return files;
  },

  async getDbBackupStatus() {
    const latest = async (filter: string) => {
      const rows = await rest<DbBackupRunRow[]>(
        `backup_runs?select=created_at,ok,kind,size_bytes,order_count,detail${filter}&order=created_at.desc&limit=1`,
      );
      return rows[0] ? mapDbBackupRun(rows[0]) : null;
    };
    const [last, lastOk] = await Promise.all([latest(''), latest('&ok=is.true')]);
    return { last, lastOk };
  },

  async getFileVaultStatus() {
    if (!filesEnabled) return null;
    const row = await rest<Record<string, string | number | null>>('rpc/copybox_vault_status', { method: 'POST', body: '{}' });
    return {
      kept: Number(row.kept),
      lastAt: row.last_at as string | null,
      waiting: Number(row.waiting),
      waitingSince: row.waiting_since as string | null,
      deleting: Number(row.deleting),
      deletingSince: row.deleting_since as string | null,
      failed: Number(row.failed),
    };
  },

  async getOrderMirrorStatus() {
    if (!filesEnabled) return null;
    const status = await filesApi<{ enabled: boolean; lastSavedAt: string | null }>('/mirror/status', {});
    if (!status.enabled) return { ...status, waitingSince: null };
    const rows = await rest<{ queued_at: string }[]>('order_mirror_queue?select=queued_at&order=queued_at.asc&limit=1');
    return { ...status, waitingSince: rows[0]?.queued_at ?? null };
  },

  async checkOrderMirror() {
    return filesApi<OrderMirrorCheck>('/mirror/check', {});
  },

  async restoreOrderMirror() {
    return filesApi<OrderMirrorRestore>('/mirror/restore', {});
  },
};

export { supabaseStore };
