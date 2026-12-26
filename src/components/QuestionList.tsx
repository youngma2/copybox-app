import type { ReactNode } from 'react';
import { describeOrderOptions } from '../lib/describe';
import { formatOrderDate } from '../lib/order';
import type { QuestionPost } from '../lib/questions';
import type { Order } from '../lib/storage/types';
import { IconChevron } from './Icons';

const STATE = {
  waiting: { label: '답변 대기', tone: 'bg-rose-50 text-rose-700' },
  answered: { label: '답변 완료', tone: 'bg-mint/10 text-mint' },
  checked: { label: '확인함', tone: 'bg-ink-100 text-ink-600' },
};

/** 문의 게시판 목록 — 한 줄을 누르면 그 자리에서 글이 펼쳐집니다. */
export default function QuestionList<T extends Order>({
  posts,
  openOrder,
  onToggle,
  author,
  children,
}: {
  posts: QuestionPost<T>[];
  /** 펼친 글의 주문번호 */
  openOrder: string | null;
  onToggle: (orderNumber: string) => void;
  /** 사장님 화면 — 누가 썼는지 */
  author?: (order: T) => string;
  children: (post: QuestionPost<T>) => ReactNode;
}) {
  return (
    <ul className="card divide-y divide-ink-100 overflow-hidden" data-testid="question-list">
      {posts.map((post) => {
        const { order } = post;
        const open = openOrder === order.orderNumber;
        return (
          <li key={order.id} data-testid="question-post" data-order-number={order.orderNumber} data-state={post.state}>
            <button
              type="button"
              data-testid="question-toggle"
              aria-expanded={open}
              onClick={() => onToggle(order.orderNumber)}
              className="flex w-full min-w-0 items-center gap-3 px-4 py-3.5 text-left transition hover:bg-ink-50/60 sm:px-5"
            >
              <span className={`shrink-0 rounded-full px-2 py-1 text-[11px] font-bold ${STATE[post.state].tone}`}>{STATE[post.state].label}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-bold text-ink-900">
                  {post.title} <span className="num text-[12px] font-semibold text-brand-600">[{post.messages.length}]</span>
                </span>
                <span className="mt-0.5 block truncate text-[11px] text-ink-400">
                  {author && `${author(order)} · `}
                  {order.orderNumber} · {describeOrderOptions(order)}
                </span>
                <span className="num mt-0.5 block text-[11px] text-ink-400 sm:hidden">{formatOrderDate(post.updatedAt)}</span>
              </span>
              <span className="num shrink-0 text-[11px] text-ink-400 max-sm:hidden">{formatOrderDate(post.updatedAt)}</span>
              <IconChevron className={`h-4 w-4 shrink-0 text-ink-400 transition ${open ? '-rotate-90' : 'rotate-90'}`} />
            </button>
            {open && <div className="bg-paper px-3 py-3 sm:px-5">{children(post)}</div>}
          </li>
        );
      })}
    </ul>
  );
}
