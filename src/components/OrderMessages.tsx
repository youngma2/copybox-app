import { useCallback, useEffect, useRef, useState } from 'react';
import { formatOrderDate } from '../lib/order';
import { store } from '../lib/storage';
import type { OrderMessage } from '../lib/storage/types';
import { IconChat } from './Icons';

interface OrderMessagesProps {
  orderId: string;
  role: 'customer' | 'admin';
  /** 알림 메일 링크로 들어왔을 때 — 펼친 채로 이 자리까지 옮깁니다. */
  focused?: boolean;
  /** 사장님 — 답할 문의가 있는지 */
  needsReply?: boolean;
  /** 사장님 — 답글을 달거나 [확인함]을 눌렀을 때 */
  onAnswered?: () => void;
  onNotice?: (message: string) => void;
}

/** 주문별 1:1 문의 — 그 주문의 손님과 사장님만 봅니다. */
export default function OrderMessages({ orderId, role, focused = false, needsReply = false, onAnswered, onNotice }: OrderMessagesProps) {
  const [messages, setMessages] = useState<OrderMessage[]>([]);
  const [body, setBody] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [opened, setOpened] = useState(focused);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setMessages(await store.listMessages(orderId));
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '문의를 불러오지 못했어요.');
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!focused || loading) return undefined;
    const timer = window.setTimeout(() => box.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 120);
    return () => window.clearTimeout(timer);
  }, [focused, loading]);

  // 새 글이 늘 보이게 맨 아래로
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [messages, opened]);

  async function run(action: () => Promise<void>, failed: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : failed);
    } finally {
      setBusy(false);
    }
  }

  const send = () =>
    run(async () => {
      await store.addMessage({ orderId, author: role, body });
      setBody('');
      await load();
      if (role === 'admin') onAnswered?.();
      onNotice?.(role === 'admin' ? '답글을 달았어요.' : '문의를 남겼어요. 답글이 달리면 메일로 알려 드려요.');
    }, '글을 보내지 못했어요.');

  const markChecked = () =>
    run(async () => {
      await store.checkQuestion(orderId, messages[messages.length - 1].createdAt);
      onAnswered?.();
      onNotice?.('확인한 문의로 표시했어요.');
    }, '표시하지 못했어요.');

  // 손님이 아직 쓴 글이 없으면 버튼만 보여 화면을 짧게 둡니다.
  if (role === 'customer' && !opened && !loading && !error && messages.length === 0) {
    return (
      <button
        type="button"
        data-testid={`ask-${orderId}`}
        onClick={() => setOpened(true)}
        className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-ink-200 bg-white px-3 py-2.5 text-[12px] font-bold text-brand-700 transition hover:border-brand-300 hover:bg-brand-50"
      >
        <IconChat className="h-4 w-4" />이 주문 문의하기
      </button>
    );
  }

  return (
    <div ref={box} className="rounded-xl border border-ink-100 bg-white px-3 py-2.5" data-testid={`messages-${orderId}`}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-bold text-ink-800">{role === 'admin' ? '손님 문의' : '이 주문 문의하기'}</p>
        {role === 'admin' && needsReply && !loading && messages.length > 0 && (
          <button
            type="button"
            data-testid={`message-check-${orderId}`}
            disabled={busy}
            onClick={() => void markChecked()}
            className="shrink-0 rounded-lg border border-ink-200 px-2 py-1 text-[10px] font-semibold text-ink-600 transition hover:bg-ink-50 disabled:opacity-40"
          >
            답글 없이 확인함
          </button>
        )}
      </div>

      <div ref={list} className="mt-2 max-h-48 space-y-1.5 overflow-y-auto">
        {loading && messages.length === 0 ? (
          <p className="text-[10px] text-ink-400">문의를 불러오는 중…</p>
        ) : messages.length === 0 ? (
          <p className="text-[10px] text-ink-400">아직 남긴 글이 없습니다.</p>
        ) : (
          messages.map((message) => {
            const mine = message.author === role;
            return (
              <div key={message.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[85%] rounded-xl px-2.5 py-1.5 text-[11px] leading-relaxed ${
                    mine ? 'bg-brand-600 text-white' : 'bg-ink-50 text-ink-800'
                  }`}
                >
                  <p className="whitespace-pre-line break-words">{message.body}</p>
                  <p className={`mt-0.5 text-[9px] ${mine ? 'text-white/60' : 'text-ink-400'}`}>
                    {message.author === 'admin' ? '사장님' : '손님'} · {formatOrderDate(message.createdAt)}
                  </p>
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="mt-2 flex items-end gap-1.5">
        <textarea
          value={body}
          rows={2}
          maxLength={500}
          data-testid={`message-input-${orderId}`}
          onChange={(event) => setBody(event.target.value)}
          placeholder={role === 'admin' ? '손님에게 답글 쓰기' : '궁금한 점, 취소·환불, 불량도 여기에 남겨 주세요'}
          className="field min-w-0 flex-1 resize-none !py-1.5 !text-[11px]"
          aria-label={role === 'admin' ? '답글 입력' : '문의 입력'}
        />
        <button
          type="button"
          disabled={busy || !body.trim()}
          data-testid={`message-send-${orderId}`}
          onClick={() => void send()}
          className="shrink-0 rounded-lg bg-ink-900 px-2.5 py-2 text-[11px] font-bold text-white transition disabled:opacity-40"
        >
          {role === 'admin' ? '답글 달기' : '보내기'}
        </button>
      </div>
      {role === 'customer' && (
        <p className="mt-1.5 text-[10px] leading-relaxed text-ink-400">
          전화 대신 여기로 문의를 받습니다. 순서대로 답글을 드리고, 답글이 달리면 메일로 알려 드려요.
        </p>
      )}
      {error && <p className="mt-1 text-[10px] font-medium text-rose-600">{error}</p>}
    </div>
  );
}
