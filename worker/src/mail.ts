/**
 * 메일 — 보내는 곳(Resend)과 글 모양을 여기 한 곳에 모읍니다.
 *
 *  - 주문·문의 메일은 DB의 보낼 목록(mail_outbox, schema_batch18.sql)을 1분마다 보고 보냅니다. AUTO_MAIL = "on" 일 때만 보냅니다.
 *  - 사장님 메일에는 주문번호·품목·금액·링크만 넣습니다. 손님 이름·연락처·주소·문의 내용은 넣지 않습니다.
 *  - 손님 메일 맨 아래에는 늘 사업자 정보(상호·대표·주소·전화·메일)를 넣습니다. 값은 사이트와 같은 src/config/store.ts 입니다.
 */

import { asGoodsSpec, goodsLeadLabel, isGoods } from '../../src/config/goods';
import { CARD_PROOF } from '../../src/config/business-card';
import { PICKUP_LABEL } from '../../src/config/delivery';
import { refundConsent } from '../../src/config/consents';
import { vatSplitText } from '../../src/lib/format';
import { PAYMENT_METHOD_LABEL, PAYMENT_STATUS_LABEL, asPaymentMethod, asPaymentStatus } from '../../src/config/status';
import { BUSINESS } from '../../src/config/store';
import { describeOrderOptions, formatDateLabel } from '../../src/lib/describe';
import type { Rpc } from './mirror';

export interface MailEnv {
  RESEND_API_KEY?: string;
  MAIL_FROM?: string;
  OWNER_EMAIL?: string;
  SITE_URL?: string;
  /** 주문·문의 메일 스위치 — "on" 이 아니면 보내지 않습니다. */
  AUTO_MAIL?: string;
}

interface Mail {
  to: string;
  subject: string;
  html?: string;
  text?: string;
  replyTo?: string;
}

/** 같은 idempotencyKey 로는 메일 회사가 두 번 보내지 않습니다. */
export function sendMail(env: MailEnv, mail: Mail, idempotencyKey?: string): Promise<Response> {
  return fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
      ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
    },
    body: JSON.stringify({
      from: env.MAIL_FROM,
      to: [mail.to],
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      reply_to: mail.replyTo,
    }),
  });
}

export function escapeHtml(value: string): string {
  return value.replace(/[<>&"']/g, (char) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' })[char] ?? char);
}

const won = (value: number) => `${value.toLocaleString('ko-KR')}원`;

/** 손님 메일의 공통 틀 — 버튼 하나와 맨 아래 사업자 정보 */
export function customerHtml(body: string, button: { label: string; link: string }, orderNumber: string): string {
  return `<div style="font-family:sans-serif;line-height:1.6;color:#222;max-width:560px">
${body}
<p><a href="${escapeHtml(button.link)}" style="display:inline-block;padding:10px 18px;background:#1d4ed8;color:#fff;border-radius:8px;text-decoration:none">${escapeHtml(button.label)}</a></p>
<p style="color:#666;font-size:12px">버튼을 누르면 로그인 없이 이 주문이 열려요. 이 메일을 다른 분께 전달하지 마세요. 나중에 홈페이지 [내 주문]에서 주문번호와 연락처로도 볼 수 있어요.</p>
${businessFooter(orderNumber)}</div>`;
}

/** 손님 메일 맨 아래 사업자 정보 */
function businessFooter(orderNumber?: string): string {
  return `<hr style="border:0;border-top:1px solid #ddd;margin:20px 0 10px">
<p style="color:#777;font-size:11px">${orderNumber ? `주문번호 ${escapeHtml(orderNumber)}<br>\n` : ''}${escapeHtml(BUSINESS.brand)} (운영: ${escapeHtml(BUSINESS.company)}) · 대표 ${escapeHtml(BUSINESS.ceo)} · 사업자등록번호 ${BUSINESS.bizNo} · 통신판매업 신고 ${escapeHtml(BUSINESS.mailOrderNo)}<br>
${escapeHtml(BUSINESS.address)} · 전화 ${BUSINESS.phone} · 메일 ${escapeHtml(BUSINESS.email)}</p>`;
}

export function siteLink(env: MailEnv, path: string): string {
  return `${(env.SITE_URL ?? '').replace(/#.*$/, '')}#/${path}`;
}

/** 로그인 없이 그 주문만 열리는 주소 (앱 src/lib/order-link.ts 와 같은 모양). 열쇠는 DB copybox_order_key 가 줍니다. */
export function orderLink(env: MailEnv, key: string): string {
  return siteLink(env, `o?k=${encodeURIComponent(key)}`);
}

/** DB의 orders 한 줄 가운데 메일에 쓰는 칸 */
interface OrderRow {
  order_number: string;
  product: string;
  status: string;
  color_mode: string;
  sides: string;
  pages: number;
  color_pages: number | null;
  mono_pages: number | null;
  copies: number;
  paper_size: string;
  binding: string;
  binding_unit_price: number;
  card_paper: string | null;
  card_print: string | null;
  card_size: string | null;
  card_qty: number | null;
  goods_spec?: unknown;
  cover_color: string | null;
  cover_pages: number | null;
  cover_cost: number | null;
  print_cost: number;
  discount_amount: number | null;
  shipping_fee: number | null;
  packaging_fee: number | null;
  total_price: number;
  delivery_speed: string | null;
  due_ship_date: string | null;
  payment_status: string;
  payment_method: string;
  pickup: string;
  /** 손님 메일에만 — 주문 링크 열쇠 */
  order_key?: string;
  /** 주문번호 다시 보내기에만 — 같은 메일 주소로 된 주문들 */
  found?: { order_number: string; created_at: string; order_key: string }[];
}

export interface QueuedMail {
  id: string;
  kind: 'order_owner' | 'order_customer' | 'question_owner' | 'reply_customer' | 'find_orders';
  order_row: OrderRow;
  customer_name: string;
  customer_email: string | null;
}

/** 사이트·접수증과 같은 품목 글 — "A4 흑백 · 단면 · 3페이지 × 1부 · 크리스탈링" */
function productText(row: OrderRow): string {
  return describeOrderOptions({
    product: row.product,
    deliverySpeed: row.delivery_speed,
    colorPages: row.color_pages,
    monoPages: row.mono_pages,
    paperSize: row.paper_size,
    colorMode: row.color_mode,
    sides: row.sides,
    pages: row.pages,
    copies: row.copies,
    binding: row.binding,
    cardPaper: row.card_paper,
    cardPrint: row.card_print,
    cardSize: row.card_size,
    cardQty: row.card_qty,
    goods: asGoodsSpec(row.goods_spec),
    coverColor: row.cover_color ?? 'none',
    coverPages: row.cover_pages ?? 0,
  } as Parameters<typeof describeOrderOptions>[0]);
}

function orderMailBody(name: string, row: OrderRow): string {
  const refund = refundConsent(row.product as Parameters<typeof refundConsent>[0]);
  const binding = row.binding_unit_price * row.copies;
  const shipping = (row.shipping_fee ?? 0) + (row.packaging_fee ?? 0);
  const lines: [string, string][] = [
    ['주문번호', row.order_number],
    ['주문 내용', productText(row)],
    ['인쇄비', won(row.print_cost)],
    ...(row.cover_cost ? [['표지', won(row.cover_cost)] as [string, string]] : []),
    ...(binding ? [['제본비', won(binding)] as [string, string]] : []),
    ...(row.discount_amount ? [['할인', `-${won(row.discount_amount)}`] as [string, string]] : []),
    ...(shipping ? [['택배비 + 포장비', won(shipping)] as [string, string]] : []),
    ['총 금액', `${won(row.total_price)} (${vatSplitText(row.total_price)})`],
    ['결제', `${PAYMENT_METHOD_LABEL[asPaymentMethod(row.payment_method)]} · ${PAYMENT_STATUS_LABEL[asPaymentStatus(row.payment_status)]}`],
    ['수령 방법', PICKUP_LABEL[row.pickup as keyof typeof PICKUP_LABEL] ?? row.pickup],
    ['출고 예정', isGoods(row.product) ? goodsLeadLabel(row.product) : row.product === 'card' ? CARD_PROOF.leadLabel : `${formatDateLabel(row.due_ship_date)}까지`],
  ];
  return `<p>${escapeHtml(name)}님, 주문이 접수됐어요.</p>
<table style="border-collapse:collapse;font-size:14px">
${lines.map(([label, value]) => `<tr><td style="padding:4px 14px 4px 0;color:#666;white-space:nowrap;vertical-align:top">${label}</td><td style="padding:4px 0">${escapeHtml(value)}</td></tr>`).join('\n')}
</table>
<p>궁금한 점은 아래 버튼으로 주문을 열고 글로 남겨 주세요. 순서대로 답글을 드리고, 답글이 달리면 메일로 알려 드려요.</p>
<p style="color:#666;font-size:12px"><b>취소·환불</b><br>${[refund.title.replace(/에 동의합니다$/, '을 확인하고 동의하셨습니다.'), ...refund.rows.map((item) => item.text)].map((line) => `· ${escapeHtml(line)}`).join('<br>')}</p>`;
}

function findOrdersHtml(env: MailEnv, name: string, orders: NonNullable<OrderRow['found']>): string {
  return `<div style="font-family:sans-serif;line-height:1.6;color:#222;max-width:560px">
<p>${escapeHtml(name)}님, 물어보신 주문번호예요. 번호를 누르면 로그인 없이 그 주문이 열려요.</p>
<ul style="padding-left:18px">
${orders
  .map((order) => `<li style="padding:4px 0"><a href="${escapeHtml(orderLink(env, order.order_key))}">${escapeHtml(order.order_number)}</a> · ${new Date(order.created_at).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' })} 주문</li>`)
  .join('\n')}
</ul>
<p style="color:#666;font-size:12px">최근 주문 10건까지 보여 드려요. 이 메일을 다른 분께 전달하지 마세요. 요청하신 적이 없으면 그냥 지우시면 돼요.</p>
${businessFooter()}</div>`;
}

function buildMail(env: MailEnv, { kind, order_row: row, customer_name: name, customer_email: email }: QueuedMail): Mail | null {
  const no = row.order_number;
  const query = `order=${encodeURIComponent(no)}`;
  if (kind === 'order_owner' || kind === 'question_owner') {
    if (!env.OWNER_EMAIL) return null;
    return kind === 'order_owner'
      ? {
          to: env.OWNER_EMAIL,
          subject: `[카피박스] 새 주문 - ${no}`,
          text: `주문번호: ${no}\n품목: ${productText(row)}\n금액: ${won(row.total_price)}\n\n주문 열기: ${siteLink(env, `admin?${query}`)}`,
        }
      : {
          to: env.OWNER_EMAIL,
          subject: `[카피박스] 새 문의 - ${no}`,
          text: `주문 ${no}에 새 문의가 있어요.\n\n문의 열고 답하기: ${siteLink(env, `admin?${query}&ask=1`)}`,
        };
  }
  if (!email) return null;
  if (kind === 'find_orders') {
    if (!row.found?.length) return null;
    return { to: email, replyTo: BUSINESS.email, subject: '[카피박스] 주문번호를 알려 드려요', html: findOrdersHtml(env, name, row.found) };
  }
  if (!row.order_key) throw new Error('주문 링크 열쇠가 없어요. DB 30차(schema_batch30.sql)를 실행해 주세요.');
  const link = orderLink(env, row.order_key);
  return kind === 'order_customer'
    ? {
        to: email,
        replyTo: BUSINESS.email,
        subject: `[카피박스] 주문이 접수됐어요 - ${no}`,
        html: customerHtml(orderMailBody(name, row), { label: '내 주문 보기', link }, no),
      }
    : {
        to: email,
        replyTo: BUSINESS.email,
        subject: `[카피박스] 문의에 답글이 달렸어요 - ${no}`,
        html: customerHtml(`<p>${escapeHtml(name)}님, 남겨 주신 문의에 답글이 달렸어요.</p>`, { label: '답글 보기', link: `${link}&ask=1` }, no),
      };
}

/** 1분마다 — 보낼 차례인 메일을 보냅니다. 한 통이 실패해도 나머지는 계속하고, 실패한 것은 다음에 다시 보냅니다. */
export async function sendQueuedMail(env: MailEnv, rpc: Rpc): Promise<void> {
  if (env.AUTO_MAIL !== 'on' || !env.RESEND_API_KEY || !env.MAIL_FROM) return;
  for (const queued of await rpc<QueuedMail[]>('copybox_mail_take', {})) {
    let result = 'retry';
    try {
      const mail = buildMail(env, queued);
      if (!mail) {
        result = 'no_email';
      } else {
        const response = await sendMail(env, mail, queued.id);
        if (response.ok) result = 'sent';
        else console.error(`메일 실패 ${queued.kind} (${response.status})`);
      }
    } catch (error) {
      console.error(`메일 실패 ${queued.kind}`, error);
    }
    await rpc('copybox_mail_done', { p_id: queued.id, p_result: result });
  }
}
