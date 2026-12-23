import { useEffect, useState } from 'react';
import { fileSize } from '../../lib/format';
import { formatOrderDate } from '../../lib/order';
import { store, type DbBackupStatus as Status } from '../../lib/storage';

/** 매일 새벽 3시 30분 백업 — 25시간 넘게 성공이 없으면 밀린 것으로 봅니다. */
const LATE_MS = 25 * 60 * 60 * 1000;

type Loaded = { state: 'loading' } | { state: 'error' } | { state: 'ready'; status: Status | null };

export function useDbBackupStatus(): Loaded {
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' });
  useEffect(() => {
    let alive = true;
    store
      .getDbBackupStatus()
      .then((status) => alive && setLoaded({ state: 'ready', status }))
      .catch(() => alive && setLoaded({ state: 'error' }));
    return () => {
      alive = false;
    };
  }, []);
  return loaded;
}

/** 사장님이 알아야 할 문제. 없으면 null */
export function dbBackupProblem(loaded: Loaded, now = Date.now()): string | null {
  if (loaded.state === 'loading') return null;
  if (loaded.state === 'error') return 'DB 백업 기록을 확인하지 못했어요. 잠시 뒤 새로고침해 주세요.';
  if (!loaded.status) return null; // 시안 모드
  const { last, lastOk } = loaded.status;
  if (last && !last.ok) return `마지막 DB 백업이 실패했어요. ${last.detail ?? ''}`.trim();
  if (!lastOk) return 'DB 백업이 아직 한 번도 안 됐어요. 매장 PC에서 백업을 켜 주세요.';
  if (now - Date.parse(lastOk.at) > LATE_MS) {
    return `DB 백업이 밀렸어요. 마지막 백업은 ${formatOrderDate(lastOk.at)}예요. 매장 PC가 켜져 있는지 확인해 주세요.`;
  }
  return null;
}

/** 관리자 어느 탭에서나 보이는 경고 */
export function DbBackupAlert({ loaded }: { loaded: Loaded }) {
  const problem = dbBackupProblem(loaded);
  if (!problem) return null;
  return (
    <p role="alert" data-testid="db-backup-alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-[12px] font-bold leading-relaxed text-red-700">
      {problem} 매장 PC 바탕화면의 [카피박스 지금 백업]을 더블클릭하면 바로 백업할 수 있어요.
    </p>
  );
}

/** [백업] 탭의 DB 전체 백업 안내 */
export function DbBackupCard({ loaded }: { loaded: Loaded }) {
  const lastOk = loaded.state === 'ready' ? loaded.status?.lastOk : null;
  return (
    <section className="card p-4" data-testid="db-backup-card">
      <h2 className="text-[15px] font-extrabold text-ink-900">DB 전체 백업 (되살리기용)</h2>
      <p className="mt-1 text-[11px] leading-relaxed text-ink-500">
        매장 PC가 매일 새벽 3시 30분에 DB 전체를 암호로 잠가 NAS에 저장하고, 14일 지난 것은 지웁니다.
        바로 하고 싶으면 매장 PC 바탕화면의 [카피박스 지금 백업]을 더블클릭하세요.
      </p>
      <p className="mt-2 text-[12px] font-bold text-ink-800">
        {loaded.state === 'ready' && !loaded.status
          ? '지금은 시안 모드라 백업할 DB가 없어요.'
          : lastOk
            ? `마지막 백업 ${formatOrderDate(lastOk.at)} · ${lastOk.kind === 'auto' ? '자동' : '직접'} · 주문 ${lastOk.orderCount ?? 0}건${lastOk.sizeBytes ? ` · ${fileSize(lastOk.sizeBytes)}` : ''}`
            : loaded.state === 'loading'
              ? '확인하는 중…'
              : '성공한 백업 기록이 없어요.'}
      </p>
    </section>
  );
}
