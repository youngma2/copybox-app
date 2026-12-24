import { useState } from 'react';
import { copyText } from '../../lib/clipboard';
import { proofCheckLink } from '../../lib/card-proof';
import { formatOrderDate } from '../../lib/order';
import { useOrderLink } from '../../lib/order-link';
import { readyNoticeText, smsLink } from '../../lib/ready-notice';
import ReadySms from './ReadySms';
import type { OrderWithCustomer } from '../../lib/storage/types';

/** 완성된 주문을 손님에게 알리기 — 문자 앱을 열거나 문구를 복사하고, 누른 시각을 주문에 남깁니다. */
export default function ReadyNotice({
  order,
  onMark,
  onRefresh,
  onNotice,
}: {
  order: OrderWithCustomer;
  onMark: (orderId: string) => Promise<void>;
  onRefresh: () => void;
  onNotice: (message: string) => void;
}) {
  const [place, setPlace] = useState('');
  const isStore = order.pickup === 'store';
  const ready = order.status === 'done' || order.status === 'shipped' || order.status === 'delivered';
  const phone = order.customer?.phone ?? '';
  const orderLink = useOrderLink(order.id);
  const text = readyNoticeText(order, order.customer?.name ?? '고객', place, orderLink ?? proofCheckLink(order.orderNumber));

  return (
    <div className="rounded-lg bg-ink-50/70 px-3 py-2.5 text-[12px] text-ink-800" data-testid="ready-notice">
      <p className="font-bold">{isStore ? '찾으러 오세요 알리기' : '완성 알리기'}</p>
      {!ready ? (
        <p className="mt-1 text-ink-600">위에서 [완료]로 바꾸면 손님에게 알릴 수 있어요.</p>
      ) : (
        <>
          {isStore && (
            <label className="mt-1.5 block text-[11px] text-ink-600">
              캐비닛 위치·비밀번호 (이 문자에만 들어가고 저장되지 않아요)
              <input
                type="text"
                autoComplete="off"
                value={place}
                onChange={(event) => setPlace(event.target.value)}
                data-testid="ready-place"
                placeholder="예: 가게 문 왼쪽 두 번째 칸"
                className="field mt-1"
              />
            </label>
          )}
          <p className="mt-2 whitespace-pre-line break-all rounded-lg bg-white px-2.5 py-2 text-[11px] leading-relaxed text-ink-600" data-testid="ready-text">
            {text}
          </p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <a
              href={smsLink(phone, text)}
              data-testid="ready-sms"
              onClick={() => void onMark(order.id)}
              className="rounded-lg bg-brand-600 px-2 py-2.5 text-center font-bold text-white"
            >
              문자 앱 열기
            </a>
            <button
              type="button"
              data-testid="ready-copy"
              onClick={() => {
                void copyText(text).then((done) => {
                  if (done) void onMark(order.id);
                  onNotice(done ? '문구를 복사했어요. 문자나 카톡에 붙여 보내 주세요.' : '복사하지 못했어요. 문구를 길게 눌러 직접 복사해 주세요.');
                });
              }}
              className="rounded-lg border border-ink-200 bg-white px-2 py-2.5 font-bold text-ink-800"
            >
              문구 복사
            </button>
          </div>
          {isStore && <ReadySms orderId={order.id} phone={phone} text={text} onSent={() => void onRefresh()} onNotice={onNotice} />}
          <p className="num mt-1.5 text-[11px] text-ink-600" data-testid="ready-time">
            {order.readyNoticeAt ? `알리기를 누른 시각 · ${formatOrderDate(order.readyNoticeAt)}` : '아직 알리지 않았어요. 문자는 직접 보내기를 눌러야 나가요.'}
          </p>
        </>
      )}
    </div>
  );
}
