import { useSyncExternalStore } from 'react';
import { hashParam, hashPath, withParam } from './hash';

/**
 * 화면 이동과 휴대폰 뒤로가기.
 *
 * 누른 순서를 전부 쌓으면 뒤로가기가 왔다 갔다 하고 사이트에서 빠져나가기도 어렵습니다. 그래서 앱처럼 쌓습니다.
 *   첫 화면(상품 1단계) → 다음 단계 → … → 결제 / 가격표·안내·내 주문 / 로그인 창
 * - 앞으로 가면 하나 쌓고, 이미 지나온 화면으로 가면 거기까지 되돌립니다.
 * - 상품끼리, 아래 메뉴끼리 바꾸는 것은 쌓지 않고 바꿔치기합니다.
 * 첫 화면에서 뒤로가기를 누르면 평소처럼 사이트에서 나갑니다.
 */

const STATE_KEY = 'copyboxNav';
const SAVE_KEY = 'copybox.nav';

let products: string[] = [];
let stack: string[] = [''];
let current = 0;
/** history.go()는 늦게 끝나므로, 끝난 뒤 이어서 할 일 */
let moving = false;
let afterMove: (() => void) | null = null;
/** 옮겨 갈 자리 */
let goal = 0;
/** 되돌아가는 중에 누른 화면 — 끝나면 이어서 갑니다. */
let waiting: string | null = null;
const listeners = new Set<() => void>();

function stateIndex(): number | null {
  const value = (window.history.state as Record<string, unknown> | null)?.[STATE_KEY];
  return typeof value === 'number' ? value : null;
}

function commit() {
  try {
    sessionStorage.setItem(SAVE_KEY, JSON.stringify(stack));
  } catch {
    /* 저장할 수 없으면 새로고침 뒤에만 기록이 짧아집니다. */
  }
  listeners.forEach((listener) => listener());
}

function savedStack(): string[] {
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(SAVE_KEY) ?? '[]');
    return Array.isArray(saved) ? saved.map(String) : [];
  } catch {
    return [];
  }
}

function replace(hash: string) {
  stack[current] = hash;
  window.history.replaceState({ [STATE_KEY]: current }, '', hash);
  commit();
}

function push(hash: string) {
  current += 1;
  stack = [...stack.slice(0, current), hash];
  window.history.pushState({ [STATE_KEY]: current }, '', hash);
  commit();
}

interface NavigationEntries {
  currentEntry: { index: number } | null;
  entries: () => { key: string; url: string }[];
  traverseTo: (key: string) => { committed: Promise<unknown>; finished: Promise<unknown> };
}

/**
 * 기록에서 delta 만큼 옮깁니다. 카카오 우편번호처럼 끼워 넣은 화면(iframe)이 안에서 이동하면 기록이 더 쌓여
 * history.go(-1)이 우리 화면을 못 움직입니다. 우리 화면의 기록만 세는 Navigation API 가 있으면 그것을 씁니다.
 */
function travel(delta: number, hash: string) {
  const api = (window as unknown as { navigation?: NavigationEntries }).navigation;
  const entry = api?.currentEntry && api.entries()[api.currentEntry.index + delta];
  if (api && entry && new URL(entry.url).hash === hash) {
    const moved = api.traverseTo(entry.key);
    // 중간에 다른 이동이 끼면 취소됩니다. 아래 확인이 다시 맞춥니다.
    moved.committed.catch(() => undefined);
    moved.finished.catch(() => undefined);
  } else window.history.go(delta);
}

function goTo(index: number, then?: () => void) {
  if (index === current) {
    then?.();
    return;
  }
  const delta = index - current;
  moving = true;
  goal = index;
  afterMove = then ?? null;
  travel(delta, stack[index]);
  if (!then) {
    // 화면은 기다리지 않고 바로 바꿉니다. 기록이 늦거나 안 움직여도 닫은 창이 남지 않습니다.
    current = index;
    commit();
  }
  // 우리 화면이 그대로면(끼워 넣은 화면의 기록만 지워짐) 다시 옮깁니다. 넉넉히 기다려 사이트 밖으로 나가지 않게 합니다.
  let tries = 0;
  const check = () => {
    if (!moving) return;
    const at = stateIndex();
    if (at === null || at <= index) sync();
    else if (tries < 5) {
      tries += 1;
      travel(index - at, stack[index]);
      window.setTimeout(check, 800);
    } else {
      // 끝내 안 움직이면 지금 자리를 그 화면으로 바꿔치기합니다.
      window.history.replaceState({ [STATE_KEY]: at }, '', stack[index]);
      moving = false;
      sync();
    }
  };
  window.setTimeout(check, 800);
}

/** 뒤로가기·앞으로가기·주소 직접 입력 뒤에 지금 위치를 맞춥니다. */
function sync() {
  const index = stateIndex();
  // 끼워 넣은 화면의 기록만 지나온 것 — 아직 목적지가 아니므로 닫은 창을 다시 열지 않습니다.
  if (moving && index !== null && index > goal) return;
  if (index === null) {
    // 주소창이나 링크로 들어온 화면 — 새로 쌓인 것으로 봅니다.
    current += 1;
    stack = [...stack.slice(0, current), window.location.hash];
    window.history.replaceState({ [STATE_KEY]: current }, '', window.location.hash);
  } else {
    current = index;
    stack[current] = window.location.hash;
  }
  const then = afterMove;
  moving = false;
  afterMove = null;
  if (then) then();
  else commit();
  const next = waiting;
  waiting = null;
  if (next !== null) navigate(next);
}

/** 앱을 그리기 전에 한 번 부릅니다. */
export function startNav(home: string, productRoutes: string[]) {
  products = productRoutes.map((route) => hashPath(route));
  const hash = window.location.hash || home;
  const index = stateIndex();
  const saved = savedStack();
  if (index !== null && saved[index] === hash) {
    stack = saved;
    current = index;
  } else {
    stack = [hash];
    current = 0;
  }
  window.history.replaceState({ [STATE_KEY]: current }, '', hash);
  window.addEventListener('popstate', sync);
  window.addEventListener('hashchange', sync);
  // 새로고침하면 올린 파일이 없어지므로 주문은 첫 단계부터 시작합니다.
  if (products.includes(hashPath(hash)) && hash.includes('?')) navigate(hash.split('?')[0]);
}

/** 같은 화면 안에서 얼마나 깊이 들어갔는지 (단계 < 명함 꾸미기 < 우편번호 찾기·로고 만들기 < 결제 < 로그인 창, 문의 목록 < 펼친 문의) */
function depth(hash: string): number {
  const opened = hashPath(hash) === 'ask' && hashParam('order', hash) ? 2 : 0;
  return Number(hashParam('step', hash) ?? 1) * 4 + opened + (hashParam('pay', hash) ? 2 : 0) + (hashParam('login', hash) || hashParam('zip', hash) || hashParam('logo', hash) ? 1 : 0) + (hashParam('design', hash) ? 1 : 0);
}

export function navigate(target: string) {
  if (moving) {
    waiting = target;
    return;
  }
  const here = stack[current];
  if (target === here) return;

  const passed = stack.lastIndexOf(target, current);
  if (passed >= 0) {
    goTo(passed);
    return;
  }

  // 로그인 창에서 다른 화면으로 가면 창부터 닫아, 뒤로가기에 창이 다시 뜨지 않게 합니다.
  if (hashParam('login', here) && hashPath(target) !== hashPath(here) && current > 0 && stack[current - 1] === withParam(here, 'login', null)) {
    goTo(current - 1, () => navigate(target));
    return;
  }

  const isProduct = (hash: string) => products.includes(hashPath(hash));
  const firstProduct = stack.slice(0, current + 1).findIndex(isProduct);
  if (isProduct(target) && !target.includes('?') && firstProduct >= 0) {
    // 다른 상품의 첫 화면 — 보던 상품의 단계를 모두 걷고 바꿔치기합니다.
    goTo(firstProduct, () => replace(target));
    return;
  }

  // 내 주문에서 [이 주문 문의하기]로 가면 뒤로가기로 그 주문에 돌아옵니다.
  const asking = hashPath(here) === 'history' && hashPath(target) === 'ask' && hashParam('order', target) !== null;
  const forward =
    hashPath(target) === hashPath(here) ? depth(target) > depth(here) : asking || isProduct(target) || isProduct(here);
  if (forward) push(target);
  else replace(target);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** 지금 화면 주소 (#/a4?step=2) */
export function useHash(): string {
  return useSyncExternalStore(subscribe, () => stack[current]);
}
