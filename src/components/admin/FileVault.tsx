import { useEffect, useState } from 'react';
import { formatOrderDate } from '../../lib/order';
import { store, type FileVaultStatus } from '../../lib/storage';

/** 하루 한 번 옮기므로 이틀 넘게 밀리면 알립니다 — worker/src/vault.ts 와 같은 값 */
const LATE_MS = 2 * 24 * 60 * 60 * 1000;

type Loaded = { state: 'loading' } | { state: 'error' } | { state: 'ready'; status: FileVaultStatus | null };

export function useFileVaultStatus(): Loaded {
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' });
  useEffect(() => {
    let alive = true;
    store
      .getFileVaultStatus()
      .then((status) => alive && setLoaded({ state: 'ready', status }))
      .catch(() => alive && setLoaded({ state: 'error' }));
    return () => {
      alive = false;
    };
  }, []);
  return loaded;
}

function vaultProblem(loaded: Loaded): string | null {
  if (loaded.state === 'loading') return null;
  if (loaded.state === 'error') return '주문 파일 보관 상태를 확인하지 못했어요. 잠시 뒤 새로고침해 주세요.';
  if (!loaded.status) return null;
  const { waitingSince, deletingSince } = loaded.status;
  const late = (since: string | null) => since !== null && Date.now() - Date.parse(since) > LATE_MS;
  if (late(deletingSince)) return '보관 기간이 끝난 파일이나 시안이 3060이나 NAS에 이틀 넘게 남아 있어요. 두 기기가 켜져 있는지 봐 주세요.';
  if (late(waitingSince)) return '주문 파일을 이틀 넘게 3060·NAS로 못 옮겼어요. 원본은 파일 보관함(R2)에 그대로 있어요. 두 기기가 켜져 있는지 봐 주세요.';
  return null;
}

/** 관리자 어느 탭에서나 보이는 경고 */
export function FileVaultAlert({ loaded }: { loaded: Loaded }) {
  const problem = vaultProblem(loaded);
  if (!problem) return null;
  return (
    <p role="alert" data-testid="file-vault-alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-[12px] font-bold leading-relaxed text-red-700">
      {problem}
    </p>
  );
}

function summary(loaded: Loaded): string {
  if (loaded.state === 'loading') return '확인하는 중…';
  if (loaded.state === 'error') return '상태를 확인하지 못했어요.';
  const { status } = loaded;
  if (!status) return '지금은 시안 모드라 옮길 파일이 없어요.';
  return [
    status.lastAt ? `마지막으로 옮긴 때 ${formatOrderDate(status.lastAt)}` : '아직 옮긴 파일이 없어요',
    `보관 ${status.kept}개`,
    status.waiting > 0 && `옮길 것 ${status.waiting}개`,
    status.deleting > 0 && `지울 것 ${status.deleting}건`,
    status.failed > 0 && `실패 ${status.failed}개(하루 뒤 다시 해요)`,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** [백업] 탭 — 주문 파일 보관 안내 */
export function FileVaultCard({ loaded }: { loaded: Loaded }) {
  return (
    <section className="card p-4" data-testid="file-vault-card">
      <h2 className="text-[15px] font-extrabold text-ink-900">주문 파일 보관 (3060·NAS)</h2>
      <p className="mt-1 text-[11px] leading-relaxed text-ink-500">
        3060이 하루 한 번 새 주문 파일을 받아 3060과 NAS에 하나씩 둡니다. 두 곳에 똑같이 들어간 것을 확인하고, 인쇄가 끝난 주문의
        파일만 다음 날부터 파일 보관함(R2)에서 지웁니다. 지난 파일은 주문의 [받기]를 누르면 3060이 다시 꺼내 줍니다.
        보관 기간이 끝나거나 손님이 탈퇴하면 3060이 만든 시안·인쇄 파일까지 3060과 NAS에서도 지웁니다.
      </p>
      <p className="mt-2 text-[12px] font-bold text-ink-800" data-testid="file-vault-summary">{summary(loaded)}</p>
    </section>
  );
}
