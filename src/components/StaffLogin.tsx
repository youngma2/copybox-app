import { useState, type FormEvent } from 'react';
import { IconShield } from './Icons';

interface StaffLoginProps {
  checking: boolean;
  onLogin: (email: string, password: string) => Promise<void>;
}

/**
 * 사장님 로그인 (운영 모드 전용)
 *
 * Supabase Authentication 에 만든 사장님 이메일·비밀번호로 로그인합니다.
 * staff_members 에 등록된 계정만 관리자 화면이 열리고, 데이터는 RLS 가 한 번 더 지킵니다.
 */
export default function StaffLogin({ checking, onLogin }: StaffLoginProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!email.trim() || !password) {
      setError('이메일과 비밀번호를 입력해 주세요.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onLogin(email, password);
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : '로그인하지 못했습니다.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="container-page py-14 max-lg:pt-3 sm:py-20">
      <div className="mx-auto max-w-sm rounded-2xl border border-ink-100 bg-white p-6 shadow-sm">
        <div className="flex items-center gap-2 text-brand-600">
          <IconShield className="h-5 w-5" />
          <p className="text-xs font-bold tracking-[0.18em]">ADMIN</p>
        </div>
        <h1 className="mt-2 text-[22px] font-extrabold tracking-tight text-ink-900">사장님 로그인</h1>
        <p className="mt-1 text-[12px] leading-relaxed text-ink-500">
          {checking ? '로그인 상태를 확인하는 중이에요…' : '등록된 사장님 계정으로 로그인해야 주문·고객 정보를 볼 수 있어요.'}
        </p>
        <form onSubmit={(event) => void submit(event)} className="mt-5 space-y-3" data-testid="staff-login">
          <label className="block">
            <span className="text-[12px] font-semibold text-ink-700">이메일</span>
            <input
              type="email"
              autoComplete="username"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="mt-1 w-full rounded-xl border border-ink-200 px-3 py-2.5 text-sm"
              data-testid="staff-email"
            />
          </label>
          <label className="block">
            <span className="text-[12px] font-semibold text-ink-700">비밀번호</span>
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="mt-1 w-full rounded-xl border border-ink-200 px-3 py-2.5 text-sm"
              data-testid="staff-password"
            />
          </label>
          {error && (
            <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-[11px] font-medium text-rose-700">
              {error}
            </p>
          )}
          <button type="submit" disabled={busy || checking} className="btn-primary w-full !py-3 !text-[13px]">
            {busy ? '로그인 중…' : '로그인'}
          </button>
        </form>
      </div>
    </section>
  );
}
