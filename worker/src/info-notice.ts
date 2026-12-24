/**
 * 보관 기간 안내 메일 — 보관에 동의한 손님의 정보가 3년이 되어 지워지기 30일 전에 한 번 알립니다 (schema_batch22.sql·33).
 * 다른 주문·문의 메일과 같은 스위치(AUTO_MAIL = "on")를 씁니다. 끄면 보내지 않고, 정보는 약속한 날에 그대로 지웁니다.
 */

import { INFO_KEEP_YEARS, LAW_KEEP_TEXT } from '../../src/config/retention';
import { BUSINESS } from '../../src/config/store';
import type { Rpc } from './mirror';

export interface NoticeEnv {
  RESEND_API_KEY?: string;
  MAIL_FROM?: string;
  SITE_URL?: string;
  AUTO_MAIL?: string;
}

interface DueNotice {
  customer_id: string;
  customer_name: string;
  customer_email: string;
  keep_until: string;
}

/** 새벽 4시에 고르고 아침 10시에 도착하게 합니다. */
const SEND_DELAY_MS = 6 * 60 * 60 * 1000;

const escape = (value: string) =>
  value.replace(/[<>&"']/g, (char) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' })[char] ?? char);

function noticeHtml(name: string, until: string, link: string): string {
  return `<div style="font-family:sans-serif;line-height:1.6;color:#222;max-width:560px">
<p>${escape(name)}님, 주문하실 때 보관에 동의해 주신 정보를 <b>${until}</b>까지 보관하고 그 뒤 지웁니다.</p>
<p>지우는 것: 이름, 연락처, 이메일, 주소, 지난 주문 내역, 재주문용으로 보관한 파일과 시안<br>지운 뒤에는 지난 주문을 다시 보실 수 없습니다.</p>
<p>그대로 지우시려면 하실 일이 없습니다. 그 전에 보관에 동의하고 다시 주문하시면 그날부터 ${INFO_KEEP_YEARS}년 동안 더 보관합니다.</p>
<p><a href="${escape(link)}" style="display:inline-block;padding:10px 18px;background:#1d4ed8;color:#fff;border-radius:8px;text-decoration:none">내 주문 보기</a></p>
<p style="color:#666;font-size:12px">${LAW_KEEP_TEXT}합니다. 더 일찍 지우시려면 내 주문의 [회원 탈퇴 · 내 정보 삭제]를 누르거나 이 메일에 답장해 주세요.</p>
<hr style="border:0;border-top:1px solid #ddd;margin:20px 0 10px">
<p style="color:#777;font-size:11px">${escape(BUSINESS.brand)} (운영: ${escape(BUSINESS.company)}) · 대표 ${escape(BUSINESS.ceo)} · 사업자등록번호 ${BUSINESS.bizNo}<br>
${escape(BUSINESS.address)} · 전화 ${BUSINESS.phone} · 메일 ${escape(BUSINESS.email)}</p></div>`;
}

/** 매일 — 한 통이 실패해도 나머지는 계속하고, 실패한 손님은 표시하지 않아 다음 날 다시 보냅니다. */
export async function sendInfoNotices(env: NoticeEnv, rpc: Rpc, now: number): Promise<void> {
  if (env.AUTO_MAIL !== 'on' || !env.RESEND_API_KEY || !env.MAIL_FROM) return;
  try {
    const link = `${(env.SITE_URL ?? '').replace(/#.*$/, '')}#/history`;
    for (const row of await rpc<DueNotice[]>('copybox_info_notices_due', { p_limit: 50 })) {
      try {
        const until = new Date(row.keep_until).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric' });
        const response = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${env.RESEND_API_KEY}`,
            'Content-Type': 'application/json',
            'Idempotency-Key': `info-notice-${row.customer_id}-${row.keep_until.slice(0, 10)}`,
          },
          body: JSON.stringify({
            from: env.MAIL_FROM,
            to: [row.customer_email],
            reply_to: BUSINESS.email,
            subject: `[카피박스] 보관 중인 주문 정보를 ${until} 뒤에 지웁니다`,
            html: noticeHtml(row.customer_name, until, link),
            scheduled_at: new Date(now + SEND_DELAY_MS).toISOString(),
          }),
        });
        if (!response.ok) throw new Error(`메일 실패 (${response.status})`);
        await rpc('copybox_mark_info_notice', { p_customer_id: row.customer_id });
      } catch (error) {
        console.error('보관 기간 안내 메일 실패', error);
      }
    }
  } catch (error) {
    // 같이 도는 파기·백업 확인을 막지 않게 여기서 끝냅니다.
    console.error('보관 기간 안내 확인 실패', error);
  }
}
