/**
 * "찾으러 오세요" 문자 — NHN Cloud SMS (API v3.0) 긴 문자(LMS)
 *
 *  - 사장님이 [문자 보내기]를 누를 때만 나갑니다. READY_SMS = "on" 이고 열쇠 두 개가 있어야 합니다.
 *  - 같은 요청은 DB(copybox_ready_sms_begin, schema_batch31.sql)가 한 번만 받아 두 통이 나가지 않습니다.
 *  - 문구(캐비닛 비밀번호·주문 링크)와 받는 번호는 DB에도 로그에도 남기지 않습니다.
 *  - NHN 이 답하지 않으면 나갔는지 알 수 없으므로 자동으로 다시 보내지 않습니다.
 */

import { SMS } from '../../src/config/sms';
import type { Rpc } from './mirror';

export interface SmsEnv {
  /** 문자 스위치 — "on" 이 아니면 보내지 않습니다 (출시 때 켬). */
  READY_SMS?: string;
  /** wrangler secret put NHN_SMS_APP_KEY / NHN_SMS_SECRET_KEY */
  NHN_SMS_APP_KEY?: string;
  NHN_SMS_SECRET_KEY?: string;
}

const API = 'https://sms.api.nhncloudservice.com/sms/v3.0/appKeys';
const TIMEOUT_MS = 15_000;

interface NhnReply {
  header?: { isSuccessful?: boolean; resultCode?: number; resultMessage?: string };
  body?: { data?: { requestId?: string; sendResultList?: { resultCode?: number; resultMessage?: string }[]; msgStatus?: string | number; resultCode?: string | number } };
}

export interface SmsResult {
  status: 'accepted' | 'failed' | 'unknown';
  nhnId: string | null;
  detail: string;
}

export function smsEnabled(env: SmsEnv): boolean {
  return env.READY_SMS === 'on' && Boolean(env.NHN_SMS_APP_KEY && env.NHN_SMS_SECRET_KEY);
}

async function callNhn(env: SmsEnv, path: string, body?: unknown): Promise<NhnReply | null> {
  const response = await fetch(`${API}/${env.NHN_SMS_APP_KEY}/sender/mms${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'X-Secret-Key': env.NHN_SMS_SECRET_KEY!, 'Content-Type': 'application/json;charset=UTF-8' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  return (await response.json().catch(() => null)) as NhnReply | null;
}

/** NHN 이 돌려준 이유 — 받는 번호가 섞여 있으면 가립니다. */
const reason = (code: unknown, message: unknown) => `${code ?? '?'} ${message ?? ''}`.replace(/\d[\d-]{7,}\d/g, '(번호)').trim().slice(0, 200);

async function sendLms(env: SmsEnv, phone: string, text: string): Promise<SmsResult> {
  let reply: NhnReply | null;
  try {
    reply = await callNhn(env, '', {
      title: SMS.title,
      body: text,
      sendNo: SMS.sender.replace(/\D/g, ''),
      recipientList: [{ recipientNo: phone }],
    });
  } catch {
    return { status: 'unknown', nhnId: null, detail: 'NHN Cloud가 답하지 않았어요.' };
  }
  if (typeof reply?.header?.isSuccessful !== 'boolean') return { status: 'unknown', nhnId: null, detail: 'NHN Cloud의 답을 읽지 못했어요.' };
  if (!reply.header.isSuccessful) return { status: 'failed', nhnId: null, detail: reason(reply.header.resultCode, reply.header.resultMessage) };
  const nhnId = reply.body?.data?.requestId ?? null;
  const person = reply.body?.data?.sendResultList?.[0];
  if (person?.resultCode) return { status: 'failed', nhnId, detail: reason(person.resultCode, person.resultMessage) };
  return { status: 'accepted', nhnId, detail: '' };
}

export interface ReadySmsInput {
  orderId: string;
  requestId: string;
  phone: string;
  text: string;
  again: boolean;
}

/** staffRpc 는 사장님 로그인으로, serviceRpc 는 서비스 키로 DB를 부릅니다. */
export async function sendReadySms(env: SmsEnv, staffRpc: Rpc, serviceRpc: Rpc, input: ReadySmsInput): Promise<SmsResult> {
  const phone = await staffRpc<string>('copybox_ready_sms_begin', {
    p_order_id: input.orderId,
    p_request_id: input.requestId,
    p_phone: input.phone,
    p_again: input.again,
  });
  const result = await sendLms(env, phone, input.text);
  try {
    await serviceRpc('copybox_ready_sms_finish', {
      p_request_id: input.requestId,
      p_status: result.status,
      p_nhn_id: result.nhnId ?? '',
      p_detail: result.detail,
    });
  } catch (error) {
    // 기록이 '보내는 중'으로 남아, 다시 보낼 때 사장님께 한 번 더 확인합니다.
    console.error('문자 결과 기록 실패', error);
  }
  return result;
}

/** 1분마다 — NHN 이 접수한 문자가 손님 폰에 닿았는지 확인해 기록합니다. 보내지는 않습니다. */
export async function checkSentSms(env: SmsEnv, rpc: Rpc): Promise<void> {
  if (!smsEnabled(env)) return;
  for (const row of await rpc<{ id: string; nhn_id: string }[]>('copybox_ready_sms_waiting', {})) {
    try {
      const reply = await callNhn(env, `/${encodeURIComponent(row.nhn_id)}?recipientSeq=1`);
      const data = reply?.body?.data;
      const state = String(data?.msgStatus ?? '');
      // 3 성공 · 0 실패 · 4 취소 · 5 중복 실패 · 6 광고 제한 실패, 나머지는 아직 가는 중
      const status = state === '3' ? 'delivered' : ['0', '4', '5', '6'].includes(state) ? 'failed' : null;
      if (!status) continue;
      await rpc('copybox_ready_sms_finish', {
        p_request_id: row.id,
        p_status: status,
        p_nhn_id: row.nhn_id,
        p_detail: status === 'failed' ? `통신사 결과 ${reason(data?.resultCode, '')}` : '',
      });
    } catch (error) {
      console.error('문자 결과 확인 실패', error instanceof Error ? error.name : 'error');
    }
  }
}
