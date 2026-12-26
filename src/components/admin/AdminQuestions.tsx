import { useCallback, useEffect, useMemo, useState } from 'react';
import { groupQuestions } from '../../lib/questions';
import { store } from '../../lib/storage';
import type { OrderMessage, OrderWithCustomer } from '../../lib/storage/types';
import { IconRefresh } from '../Icons';
import OrderMessages from '../OrderMessages';
import QuestionList from '../QuestionList';

/** 사장님 문의 게시판 — 모든 손님의 문의를 한 화면에서 보고 바로 답합니다. */
export default function AdminQuestions({
  orders,
  linkedOrder,
  onShowOrder,
  onRefresh,
  onAnswered,
  onNotice,
}: {
  orders: OrderWithCustomer[];
  /** 알림 메일 링크로 들어온 주문번호 */
  linkedOrder: string | null;
  onShowOrder: (orderNumber: string) => void;
  onRefresh: () => void;
  onAnswered: (orderId: string) => void;
  onNotice: (message: string) => void;
}) {
  const [messages, setMessages] = useState<OrderMessage[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [waitingOnly, setWaitingOnly] = useState(false);
  const [openOrder, setOpenOrder] = useState(linkedOrder);
  useEffect(() => {
    if (linkedOrder) setOpenOrder(linkedOrder);
  }, [linkedOrder]);

  const load = useCallback(async () => {
    try {
      setMessages(await store.listQuestions());
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '문의를 불러오지 못했어요.');
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const posts = useMemo(() => {
    // 탈퇴한 손님의 글은 내용이 지워져 답할 것이 없습니다.
    const all = groupQuestions(orders.filter((order) => order.customer && !order.customer.deletedAt), messages ?? []);
    // 답변 대기를 위로, 그 안에서는 오래 기다린 순
    return [...all.filter((post) => post.state === 'waiting').reverse(), ...all.filter((post) => post.state !== 'waiting')];
  }, [orders, messages]);
  const waiting = posts.filter((post) => post.state === 'waiting');
  // 답한 글이 바로 사라지지 않게, 펼친 글은 [답변 대기]만 볼 때도 남겨 둡니다.
  const shown = waitingOnly ? posts.filter((post) => post.state === 'waiting' || post.order.orderNumber === openOrder) : posts;

  return (
    <div data-testid="admin-questions">
      <div className="mb-3 flex items-center gap-1.5">
        {[
          { id: 'waiting', label: `답변 대기 ${waiting.length}`, on: waitingOnly },
          { id: 'all', label: `전체 ${posts.length}`, on: !waitingOnly },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            data-testid={`questions-${item.id}`}
            aria-pressed={item.on}
            onClick={() => setWaitingOnly(item.id === 'waiting')}
            className={`rounded-full border px-3 py-1.5 text-[12px] font-bold ${
              item.on ? 'border-brand-600 bg-brand-600 text-white' : 'border-ink-200 bg-white text-ink-600'
            }`}
          >
            {item.label}
          </button>
        ))}
        <button
          type="button"
          data-testid="questions-refresh"
          onClick={() => {
            onRefresh();
            void load();
          }}
          className="ml-auto inline-flex items-center gap-1 rounded-lg border border-ink-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-ink-600 hover:bg-ink-50"
        >
          <IconRefresh className="h-3.5 w-3.5" />
          새로고침
        </button>
      </div>

      {error && <p className="mb-3 text-[12px] font-medium text-rose-600">{error}</p>}

      {messages === null ? (
        !error && <p className="text-[12px] text-ink-400">문의를 불러오는 중…</p>
      ) : shown.length === 0 ? (
        <p className="card px-5 py-10 text-center text-[13px] text-ink-600">{waitingOnly ? '답을 기다리는 문의가 없어요.' : '아직 들어온 문의가 없어요.'}</p>
      ) : (
        <QuestionList
          posts={shown}
          openOrder={openOrder}
          onToggle={(no) => setOpenOrder((current) => (current === no ? null : no))}
          author={(order) => order.customer?.name ?? '손님'}
        >
          {(post) => (
            <>
              <OrderMessages
                orderId={post.order.id}
                role="admin"
                needsReply={post.state === 'waiting'}
                focused={linkedOrder === post.order.orderNumber}
                onAnswered={() => onAnswered(post.order.id)}
                onChanged={() => void load()}
                onNotice={onNotice}
              />
              <button
                type="button"
                data-testid="question-show-order"
                onClick={() => onShowOrder(post.order.orderNumber)}
                className="mt-2 text-[12px] font-semibold text-brand-700 underline underline-offset-4"
              >
                이 주문 보기
              </button>
            </>
          )}
        </QuestionList>
      )}
    </div>
  );
}
