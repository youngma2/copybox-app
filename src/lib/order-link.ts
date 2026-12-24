import { useEffect, useState } from 'react';
import { store } from './storage';

/** 비회원 조회로 연 주문을 새로고침·결제창을 다녀온 뒤에도 이어 보려고 이 탭에만 남기는 주문 id */
const GUEST_KEY = 'copybox.guestOrder';

export function savedGuestOrder(): string | null {
  try {
    return sessionStorage.getItem(GUEST_KEY);
  } catch {
    return null;
  }
}

export function saveGuestOrder(orderId: string | null) {
  try {
    if (orderId) sessionStorage.setItem(GUEST_KEY, orderId);
    else sessionStorage.removeItem(GUEST_KEY);
  } catch {
    /* 저장이 막힌 브라우저에서는 새로고침하면 다시 조회합니다. */
  }
}

/** 로그인 없이 그 주문만 열리는 주소 (worker/src/mail.ts orderLink 와 같은 모양) */
export function orderLinkUrl(key: string): string {
  return `${window.location.origin}${window.location.pathname}#/o?k=${key}`;
}

/** 사장님 — 손님에게 보낼 문구에 넣을 주문 링크. 받아 오기 전이나 실패하면 null */
export function useOrderLink(orderId: string): string | null {
  const [link, setLink] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setLink(null);
    store.getOrderLink(orderId).then(
      (url) => alive && setLink(url),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [orderId]);
  return link;
}
