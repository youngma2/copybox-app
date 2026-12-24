import { useSyncExternalStore } from 'react';
import { isGsFarStore } from '../config/delivery';

/**
 * 내 주소 — 손님이 [내 주소로 저장]을 눌렀을 때만 이 브라우저(localStorage)에 남깁니다.
 * 서버로 보내지 않습니다. 하나씩 지울 수 있고, 로그아웃·탈퇴하면 모두 지웁니다.
 */

const KEY = 'copybox.addresses.v1';
const MAX_PER_KIND = 5;

export interface DeliveryAddress {
  kind: 'delivery' | 'gs_half';
  /** 우편번호 5자리 — 직접 적은 주소와 GS25 점포는 빈 값 */
  zonecode: string;
  /** 도로명 주소 또는 GS25 점포 이름 */
  base: string;
  /** 동·호수 등 */
  detail: string;
  /** 공동주택이면 동·호수를 꼭 받습니다. */
  apartment: boolean;
  /** 제주·섬 GS25 점포라고 손님이 체크 (점포 이름에 드러나면 체크와 상관없이 제주·섬) */
  far?: boolean;
}

export function emptyAddress(kind: DeliveryAddress['kind']): DeliveryAddress {
  return { kind, zonecode: '', base: '', detail: '', apartment: false };
}

/** 반값택배 제주·섬 요금을 내는 점포인지 */
export function isFarAddress(address: DeliveryAddress): boolean {
  return address.kind === 'gs_half' && (address.far === true || isGsFarStore(formatAddress(address)));
}

/** 주문에 저장하는 한 줄 주소 — '(10364) 경기 고양시 일산동구 중앙로 1234 101동 101호' */
export function formatAddress(address: DeliveryAddress): string {
  const line = [address.base, address.detail].map((part) => part.trim()).filter(Boolean).join(' ');
  return line && address.zonecode ? `(${address.zonecode}) ${line}` : line;
}

function read(): DeliveryAddress[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (!Array.isArray(saved)) return [];
    return saved
      .filter((row) => (row?.kind === 'delivery' || row?.kind === 'gs_half') && typeof row.base === 'string')
      .map((row) => ({
        kind: row.kind,
        zonecode: String(row.zonecode ?? ''),
        base: row.base,
        detail: String(row.detail ?? ''),
        apartment: row.apartment === true,
        far: row.far === true,
      }));
  } catch {
    return [];
  }
}

let book = read();
const listeners = new Set<() => void>();

/** 저장했으면 true — 브라우저가 저장을 막으면 false */
function write(next: DeliveryAddress[]): boolean {
  try {
    if (next.length) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
  } catch {
    return false;
  }
  book = next;
  listeners.forEach((listener) => listener());
  return true;
}

export function savedAddresses(kind: DeliveryAddress['kind']): DeliveryAddress[] {
  return book.filter((row) => row.kind === kind);
}

/** 맨 위에 저장합니다. 한 종류에 5개까지, 넘으면 오래된 것부터 빠집니다. */
export function saveAddress(address: DeliveryAddress): boolean {
  const clean = { ...address, base: address.base.trim(), detail: address.detail.trim() };
  const line = formatAddress(clean);
  const same = savedAddresses(clean.kind).filter((row) => formatAddress(row) !== line);
  return write([clean, ...same.slice(0, MAX_PER_KIND - 1), ...book.filter((row) => row.kind !== clean.kind)]);
}

export function removeAddress(address: DeliveryAddress): boolean {
  const line = formatAddress(address);
  return write(book.filter((row) => row.kind !== address.kind || formatAddress(row) !== line));
}

export function clearAddresses(): boolean {
  return write([]);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useAddressBook(): DeliveryAddress[] {
  return useSyncExternalStore(subscribe, () => book);
}
