import { useCallback, useEffect, useMemo, useState } from 'react';
import { STORE } from '../config/store';
import { describeOrderOptions } from '../lib/describe';
import { formatOrderDate } from '../lib/order';
import { groupQuestions } from '../lib/questions';
import { store } from '../lib/storage';
import type { Customer, Order, OrderMessage } from '../lib/storage/types';
import { IconChat, IconShield } from './Icons';
import OrderMessages from './OrderMessages';
import QuestionList from './QuestionList';

interface QuestionBoardProps {
  customer: Customer | null;
  orders: Order[];
  loading: boolean;
  /** 주소에 적힌 접수번호 (#/ask?order=…) — 그 주문의 글을 펼칩니다. */
  openOrder: string | null;
  onOpen: (orderNumber: string | null) => void;
  onLoginClick: () => void;
  onOpenLookup: (orderNumber: string | null) => void;
  onNewOrder: () => void;
  onNotice: (message: string) => void;
}

/** 손님 문의 게시판 (#/ask) — 내가 남긴 문의와 답변만 모아 봅니다. */
export default function QuestionBoard({ customer, orders, loading, openOrder, onOpen, onLoginClick, onOpenLookup, onNewOrder, onNotice }: QuestionBoardProps) {
  const [messages, setMessages] = useState<OrderMessage[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  /** 메일이나 내 주문에서 바로 들어온 글은 그 자리까지 옮깁니다. */
  const [linked] = useState(openOrder);
  const customerId = customer?.id ?? null;

  const load = useCallback(async () => {
    if (!customerId) return;
    try {
      setMessages(await store.listQuestions(customerId));
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '문의를 불러오지 못했어요.');
    }
  }, [customerId]);

  useEffect(() => {
    setMessages(null);
    void load();
  }, [load]);

  const posts = useMemo(() => groupQuestions(orders, messages ?? []), [orders, messages]);
  const ready = messages !== null && !(loading && orders.length === 0);
  // 아직 글이 없는 주문을 골랐으면 목록 위에 새 글 칸을 엽니다.
  const drafting = ready && openOrder && !posts.some((post) => post.order.orderNumber === openOrder) ? openOrder : null;
  const draftOrder = orders.find((order) => order.orderNumber === drafting);

  const thread = (order: Order) => (
    <OrderMessages orderId={order.id} role="customer" focused={linked === order.orderNumber} onChanged={() => void load()} onNotice={onNotice} />
  );

  return (
    <section className="container-page py-10 max-lg:pt-3 sm:py-14" data-testid="page-ask">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[26px] font-extrabold tracking-tight text-ink-900 sm:text-[32px]">문의 게시판</h1>
          <p className="mt-2 text-sm leading-relaxed text-ink-600">취소·환불, 불량, 찾으러 오실 시간도 여기에 남겨 주세요.</p>
          <p className="mt-1 flex items-center gap-1.5 text-[12px] text-ink-400">
            <IconShield className="h-3.5 w-3.5 shrink-0" />
            글은 본인과 사장님만 볼 수 있어요.
          </p>
        </div>
        {customer && orders.length > 0 && (
          <button
            type="button"
            data-testid="ask-new"
            aria-expanded={picking}
            onClick={() => setPicking((current) => !current)}
            className="btn-primary !px-4 !py-2.5 !text-[13px]"
          >
            <IconChat className="h-4 w-4" />
            문의 쓰기
          </button>
        )}
      </div>

      {picking && (
        <div className="card mt-4 p-4" data-testid="ask-pick">
          <p className="text-[13px] font-bold text-ink-900">어떤 주문에 대한 문의인가요?</p>
          <ul className="mt-2 max-h-72 space-y-1.5 overflow-y-auto">
            {orders.map((order) => (
              <li key={order.id}>
                <button
                  type="button"
                  data-testid={`ask-pick-${order.orderNumber}`}
                  onClick={() => {
                    setPicking(false);
                    onOpen(order.orderNumber);
                  }}
                  className="w-full min-w-0 rounded-xl border border-ink-200 bg-white px-3 py-2.5 text-left transition hover:border-brand-300 hover:bg-brand-50"
                >
                  <span className="block truncate text-[13px] font-semibold text-ink-900">{describeOrderOptions(order)}</span>
                  <span className="num mt-0.5 block text-[11px] text-ink-400">
                    {order.orderNumber} · {formatOrderDate(order.createdAt)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {error && <p className="mt-4 text-[12px] font-medium text-rose-600">{error}</p>}

      {drafting && draftOrder && (
        <div className="card mt-4 p-4" data-testid="ask-draft">
          <p className="mb-2 break-words text-[12px] text-ink-600">
            <span className="font-bold text-ink-900">{draftOrder.orderNumber}</span> · {describeOrderOptions(draftOrder)}
          </p>
          {thread(draftOrder)}
        </div>
      )}
      {customer && drafting && !draftOrder && (
        <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[12px] leading-relaxed text-amber-900" data-testid="ask-missing">
          {drafting} 주문을 이 브라우저에서 찾지 못했어요.{' '}
          <button type="button" onClick={() => onOpenLookup(drafting)} className="font-bold underline underline-offset-4">
            주문번호와 연락처로 열기
          </button>
        </p>
      )}

      <div className="mt-4">
        {!customer ? (
          <div className="card flex flex-col items-center gap-4 px-5 py-10 text-center">
            <p className="text-[14px] leading-relaxed text-ink-600">주문하신 분의 문의와 답변이 여기에 모여요.</p>
            <button type="button" data-testid="ask-login" onClick={onLoginClick} className="btn-primary !py-3">
              간편 로그인
            </button>
            <button type="button" data-testid="ask-lookup" onClick={() => onOpenLookup(openOrder)} className="btn-ghost !py-3">
              비회원 주문 조회
            </button>
          </div>
        ) : !ready ? (
          !error && <p className="text-[12px] text-ink-400">문의를 불러오는 중…</p>
        ) : posts.length > 0 ? (
          <QuestionList posts={posts} openOrder={openOrder} onToggle={(no) => onOpen(no === openOrder ? null : no)}>
            {(post) => thread(post.order)}
          </QuestionList>
        ) : (
          !drafting && (
            <div className="card flex flex-col items-center gap-4 px-5 py-10 text-center" data-testid="ask-empty">
              <p className="text-[14px] text-ink-600">
                {orders.length > 0 ? '아직 남긴 문의가 없어요.' : '주문하신 뒤에 여기에 문의를 남길 수 있어요.'}
              </p>
              {orders.length === 0 && (
                <button type="button" onClick={onNewOrder} className="btn-ghost !py-3">
                  새 주문하기
                </button>
              )}
            </div>
          )
        )}
      </div>

      <p className="mt-4 break-words text-[12px] leading-relaxed text-ink-400">
        주문 전 문의는{' '}
        <a href={`mailto:${STORE.email}`} className="break-all underline underline-offset-4">
          {STORE.email}
        </a>
        으로 보내 주세요.
      </p>
    </section>
  );
}
