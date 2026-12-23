/**
 * 주문·결제 사본 — Supabase(주문 DB)와 다른 회사인 Cloudflare D1에 하나 더 보관합니다.
 *
 *  - 1분마다 DB의 '보낼 목록'(order_mirror_queue)을 가져와 저장하고, 저장된 것만 목록에서 뺍니다.
 *    여기나 Cloudflare가 멈춰도 주문 접수는 막히지 않고, 목록에 남아 있다가 다시 갑니다.
 *  - 바뀔 때마다 새 줄로 남겨, DB 쪽 실수가 앞선 사본을 덮어쓰지 않습니다.
 *  - 손님 정보가 든 payload 는 5일 뒤 비웁니다. 하루 한 번 다시 보내기(2일)와 D1 자체 되돌리기(무료 7일)까지 합쳐 최대 14일입니다.
 *    금액·상태만 남은 거래 기록은 5년 뒤 지웁니다. 탈퇴한 손님 것은 바로 비웁니다.
 */

const TAKE = 20;
const RESTORE_LIMIT = 30;
const FULL_DAYS = 5;
const WITHDRAWN_ID_DAYS = 30;
const RECORD_YEARS = 5;
/** D1 한 줄 한도(2MB)보다 작게 */
const MAX_PAYLOAD_BYTES = 1_500_000;
const DAY_MS = 24 * 60 * 60 * 1000;

type Row = Record<string, unknown>;

interface Payload {
  order: Row & { id: string; order_number: string; created_at: string; updated_at: string; customer_id: string };
  customer: Row & { id: string; name: string; deleted_at: string | null };
  files: Row[];
  history: Row[];
}

interface Taken {
  order_id: string;
  changed_at: string;
  payload: Payload;
}

/** service_role 로 DB 함수를 부릅니다. */
export type Rpc = <T>(name: string, args: Row) => Promise<T>;

function payloadText(payload: Payload): string {
  const text = JSON.stringify(payload);
  if (new TextEncoder().encode(text).length <= MAX_PAYLOAD_BYTES) return text;
  // 명함 정보에 큰 그림이 들어온 드문 경우 — 주문·결제는 살리고 그 칸만 뺍니다.
  const { card_info: _large, ...order } = payload.order;
  return JSON.stringify({ ...payload, order });
}

export async function mirrorOrders(d1: D1Database, rpc: Rpc): Promise<number> {
  const taken = await rpc<Taken[]>('copybox_mirror_take', { p_limit: TAKE });
  if (taken.length === 0) return 0;
  const savedAt = new Date().toISOString();
  const statements: D1PreparedStatement[] = [];
  const withdrawn = new Set<string>();
  for (const { order_id, changed_at, payload } of taken) {
    const { order, customer } = payload;
    const gone = customer.deleted_at !== null;
    if (gone) withdrawn.add(customer.id);
    statements.push(
      d1
        .prepare(
          `insert or replace into order_copies (order_id, changed_at, saved_at, order_number, ordered_at, product, status,
             payment_status, payment_method, total_price, customer_id, withdrawn, payload)
           values (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)`,
        )
        .bind(
          order_id, changed_at, savedAt, order.order_number, new Date(order.created_at).toISOString(), order.product ?? null,
          order.status ?? null, order.payment_status ?? null, order.payment_method ?? null, order.total_price ?? null,
          customer.id, gone ? 1 : 0, gone ? null : payloadText(payload),
        ),
    );
  }
  for (const id of withdrawn) {
    statements.push(d1.prepare('update order_copies set payload = null, withdrawn = 1 where customer_id = ?1').bind(id));
  }
  // batch 는 전부 저장되거나 전부 취소됩니다. 실패하면 아래 확인(ack)까지 가지 않아 다음 1분에 다시 보냅니다.
  await d1.batch(statements);
  await rpc('copybox_mirror_ack', { p_items: taken.map(({ order_id, changed_at }) => ({ order_id, changed_at })) });
  return taken.length;
}

/** 하루 한 번 — 손님 정보 비우기, 오래된 줄 지우기, 최근 주문 다시 보내기 */
export async function cleanMirror(d1: D1Database, rpc: Rpc, now = Date.now()): Promise<void> {
  const before = (days: number) => new Date(now - days * DAY_MS).toISOString();
  const recordLimit = new Date(now);
  recordLimit.setUTCFullYear(recordLimit.getUTCFullYear() - RECORD_YEARS);
  await d1.batch([
    // 지난 판은 지우고 주문마다 마지막 줄만 거래 기록으로 남깁니다.
    d1.prepare(
      `delete from order_copies where changed_at < ?1
         and exists (select 1 from order_copies newer where newer.order_id = order_copies.order_id and newer.changed_at > order_copies.changed_at)`,
    ).bind(before(FULL_DAYS)),
    d1.prepare('update order_copies set payload = null where changed_at < ?1 and payload is not null').bind(before(FULL_DAYS)),
    d1.prepare('update order_copies set customer_id = null where changed_at < ?1 and customer_id is not null').bind(before(WITHDRAWN_ID_DAYS)),
    d1.prepare('delete from order_copies where ordered_at < ?1').bind(recordLimit.toISOString()),
  ]);
  await rpc('copybox_mirror_requeue_recent', {});
}

export interface MirrorGap {
  orderNumber: string;
  customerName: string;
  totalPrice: number | null;
  orderedAt: string;
  /** missing DB에 없음 / older DB가 옛 내용 */
  reason: 'missing' | 'older';
}

interface Found {
  gaps: (MirrorGap & { payload: Payload })[];
  /** 사본에서는 탈퇴했는데 DB에는 아직 남아 있을 수 있는 손님 */
  withdrawn: string[];
}

export async function lastMirroredAt(d1: D1Database): Promise<string | null> {
  const row = await d1.prepare('select saved_at from order_copies order by changed_at desc limit 1').first<{ saved_at: string }>();
  return row?.saved_at ?? null;
}

export async function findGaps(d1: D1Database, rpc: Rpc): Promise<Found> {
  const { results } = await d1
    .prepare(
      `select c.payload from order_copies c where c.payload is not null
         and not exists (select 1 from order_copies newer where newer.order_id = c.order_id and newer.changed_at > c.changed_at)
       order by c.ordered_at`,
    )
    .all<{ payload: string }>();
  const payloads = new Map(results.map((row) => JSON.parse(row.payload) as Payload).map((payload) => [payload.order.id, payload]));
  const compared = payloads.size
    ? await rpc<{ order_id: string; reason: 'missing' | 'older' }[]>('copybox_mirror_compare', {
        p_items: [...payloads.values()].map(({ order, files }) => ({ order_id: order.id, updated_at: order.updated_at, files: files.length })),
      })
    : [];
  const reasons = new Map(compared.map((row) => [row.order_id, row.reason]));
  const gaps = [...payloads.values()].flatMap((payload) => {
    const reason = reasons.get(payload.order.id);
    if (!reason) return [];
    return [{
      orderNumber: payload.order.order_number,
      customerName: payload.customer.name,
      totalPrice: typeof payload.order.total_price === 'number' ? payload.order.total_price : null,
      orderedAt: payload.order.created_at,
      reason,
      payload,
    }];
  });
  const gone = await d1
    .prepare('select distinct customer_id from order_copies where withdrawn = 1 and customer_id is not null')
    .all<{ customer_id: string }>();
  return { gaps, withdrawn: gone.results.map((row) => row.customer_id) };
}

/** 오래된 주문부터 하나씩. 하나가 실패해도 나머지는 계속합니다. */
export async function restoreGaps(d1: D1Database, rpc: Rpc): Promise<{ restored: string[]; failed: string[]; remaining: number }> {
  const { gaps } = await findGaps(d1, rpc);
  const restored: string[] = [];
  const failed: string[] = [];
  for (const gap of gaps.slice(0, RESTORE_LIMIT)) {
    try {
      if (await rpc<boolean>('copybox_mirror_restore', { p_payload: gap.payload as unknown as Row })) restored.push(gap.orderNumber);
    } catch {
      failed.push(gap.orderNumber);
    }
  }
  return { restored, failed, remaining: Math.max(0, gaps.length - RESTORE_LIMIT) };
}
