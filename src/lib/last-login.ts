import type { LoginProvider } from './auth';

/**
 * 마지막에 쓴 간편 로그인 — 다음에 로그인할 때 어느 버튼을 눌렀는지 알려 주려고 종류만 이 브라우저에 남깁니다.
 * 이름·연락처는 담지 않으며, 로그아웃한 뒤에 필요한 값이라 로그아웃해도 지우지 않습니다.
 */

const KEY = 'copybox.lastLogin.v1';

export function readLastLogin(): LoginProvider | null {
  try {
    const saved = localStorage.getItem(KEY);
    return saved === 'kakao' || saved === 'naver' || saved === 'google' ? saved : null;
  } catch {
    return null;
  }
}

export function rememberLastLogin(provider: LoginProvider): void {
  try {
    localStorage.setItem(KEY, provider);
  } catch {
    /* 저장이 막힌 브라우저에서는 안내만 안 보입니다. */
  }
}
