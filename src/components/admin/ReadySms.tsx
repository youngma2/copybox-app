import { useEffect, useState } from 'react';
import { SMS, smsBytes, smsTextProblem } from '../../config/sms';
import { formatOrderDate, formatPhone } from '../../lib/order';
import { store } from '../../lib/storage';
import type { ReadySms as ReadySmsLog } from '../../lib/storage/types';

const STATUS_TEXT: Record<ReadySmsLog['status'], string> = {
  sending: '보내는 중',
  accepted: '보냄 · 도착 확인 중',
  delivered: '성공 · 손님 폰에 도착',
  failed: '실패',
  unknown: '나갔는지 확인 안 됨',
};

/** [문자 보내기] — 받는 번호와 문구를 보여 주고 한 번 더 눌러야 나갑니다. 문자가 꺼져 있으면 아무것도 보이지 않습니다. */
export default function ReadySms({ orderId, phone, text: baseText, onSent, onNotice }: {
  orderId: string;
  phone: string;
  text: string;
  onSent: () => void;
  onNotice: (message: string) => void;
}) {
  const [enabled, setEnabled] = useState(false);
  const [logs, setLogs] = useState<ReadySmsLog[]>([]);
  /** 확인 창을 열 때 만드는 요청 번호 — 같은 번호로는 한 통만 나갑니다. */
  const [requestId, setRequestId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const text = `${baseText}\n${SMS.notice}`;
  const problem = smsTextProblem(text);
  const sentBefore = logs.some((log) => log.status !== 'failed');

  useEffect(() => {
    let alive = true;
    void Promise.all([store.isReadySmsOn(), store.listReadySms(orderId)])
      .then(([on, rows]) => {
        if (!alive) return;
        setEnabled(on);
        setLogs(rows);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [orderId]);

  async function reload() {
    setLogs(await store.listReadySms(orderId).catch(() => logs));
  }

  async function send() {
    if (!requestId || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await store.sendReadySms(orderId, { requestId, phone, text, again: sentBefore });
      if (result.status === 'accepted') {
        onNotice('문자를 보냈어요. 도착했는지는 곧 여기에 표시돼요.');
        onSent();
      } else {
        setError(result.status === 'failed' ? `문자를 보내지 못했어요. (${result.detail})` : '문자가 나갔는지 확인하지 못했어요. NHN Cloud 발송 내역을 본 뒤 다시 보내 주세요.');
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '문자를 보내지 못했어요.');
    } finally {
      setRequestId(null);
      setBusy(false);
      await reload();
    }
  }

  if (!enabled && logs.length === 0) return null;
  return (
    <div className="mt-2" data-testid="ready-sms-send">
      {enabled && !requestId && (
        <button
          type="button"
          data-testid="sms-open"
          onClick={() => {
            setError(null);
            setRequestId(crypto.randomUUID());
          }}
          className="w-full rounded-lg bg-ink-900 px-2 py-2.5 font-bold text-white"
        >
          {sentBefore ? '문자 다시 보내기' : '문자 보내기'}
        </button>
      )}
      {requestId && (
        <div className="rounded-lg border border-ink-300 bg-white px-3 py-2.5" data-testid="sms-confirm">
          <p className="font-bold">이대로 보낼까요?</p>
          {sentBefore && <p className="mt-1 font-semibold text-amber-700">이 주문에는 이미 문자를 보냈어요. 한 통 더 나가요.</p>}
          <p className="num mt-1.5">받는 번호 <b data-testid="sms-to">{formatPhone(phone)}</b></p>
          <p className="num text-ink-600">보내는 번호 {SMS.sender}</p>
          <p className="mt-1.5 whitespace-pre-line break-all rounded-lg bg-ink-50 px-2.5 py-2 text-[11px] leading-relaxed" data-testid="sms-text">
            {text}
          </p>
          <p className="num mt-1 text-[11px] text-ink-600" data-testid="sms-size">
            긴 문자 · {smsBytes(text).toLocaleString('ko-KR')}/{SMS.maxBytes.toLocaleString('ko-KR')}바이트 · {SMS.priceLabel}
          </p>
          <p className="mt-0.5 text-[11px] text-ink-600">보낸 문구는 카피박스에는 저장하지 않지만 NHN Cloud 발송 내역에는 남아요.</p>
          {problem && <p className="mt-1 font-semibold text-rose-600" data-testid="sms-problem">{problem}</p>}
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button type="button" disabled={busy} onClick={() => setRequestId(null)} className="rounded-lg border border-ink-200 px-2 py-2.5 font-bold disabled:opacity-50">
              취소
            </button>
            <button
              type="button"
              data-testid="sms-send"
              disabled={busy || problem !== null}
              onClick={() => void send()}
              className="rounded-lg bg-brand-600 px-2 py-2.5 font-bold text-white disabled:opacity-50"
            >
              {busy ? '보내는 중…' : '보내기'}
            </button>
          </div>
        </div>
      )}
      {error && <p className="mt-1.5 font-semibold text-rose-600" data-testid="sms-error">{error}</p>}
      {logs.length > 0 && (
        <ul className="num mt-1.5 space-y-0.5 text-[11px] text-ink-600" data-testid="sms-logs">
          {logs.map((log) => (
            <li key={log.id}>
              문자 {formatOrderDate(log.createdAt)} · {STATUS_TEXT[log.status]}
              {log.status === 'failed' && log.detail ? ` (${log.detail})` : ''}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
