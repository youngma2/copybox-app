import { needsReply } from './order';
import type { Order, OrderMessage } from './storage/types';

/** 문의 게시판의 글 한 줄 — 주문 하나에 문의 하나로 묶습니다. */
export interface QuestionPost<T extends Order = Order> {
  order: T;
  messages: OrderMessage[];
  /** waiting 답변 대기 / answered 답변 완료 / checked 사장님이 답글 없이 확인함 */
  state: 'waiting' | 'answered' | 'checked';
  /** 목록에 보이는 글 — 손님이 마지막으로 쓴 글 */
  title: string;
  updatedAt: string;
}

/** 글을 주문별로 묶어 최근 것부터 늘어놓습니다. */
export function groupQuestions<T extends Order>(orders: T[], messages: OrderMessage[]): QuestionPost<T>[] {
  const byOrder = new Map<string, OrderMessage[]>();
  messages.forEach((message) => byOrder.set(message.orderId, [...(byOrder.get(message.orderId) ?? []), message]));
  return orders
    .flatMap((order): QuestionPost<T>[] => {
      const rows = byOrder.get(order.id);
      if (!rows) return [];
      const last = rows[rows.length - 1];
      const question = rows.filter((row) => row.author === 'customer').pop();
      const answered = !question || rows.some((row) => row.author === 'admin' && row.createdAt >= question.createdAt);
      return [
        {
          order,
          messages: rows,
          state: needsReply(rows) ? 'waiting' : answered ? 'answered' : 'checked',
          title: (question ?? last).body,
          updatedAt: last.createdAt,
        },
      ];
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
