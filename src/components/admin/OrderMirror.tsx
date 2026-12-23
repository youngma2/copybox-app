import { useEffect, useState } from 'react';
import { won } from '../../lib/format';
import { formatOrderDate } from '../../lib/order';
import { store, type OrderMirrorCheck, type OrderMirrorStatus } from '../../lib/storage';

/** 사본은 1분마다 갑니다. 15분 넘게 못 간 주문이 있으면 알립니다. */
const LATE_MS = 15 * 60 * 1000;

type Loaded = { state: 'loading' } | { state: 'error' } | { state: 'ready'; status: OrderMirrorStatus | null };

export function useOrderMirrorStatus(): Loaded {
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' });
  useEffect(() => {
    let alive = true;
    store
      .getOrderMirrorStatus()
      .then((status) => alive && setLoaded({ state: 'ready', status }))
      .catch(() => alive && setLoaded({ state: 'error' }));
    return () => {
      alive = false;
    };
  }, []);
  return loaded;
}

function mirrorProblem(loaded: Loaded): string | null {
  if (loaded.state === 'loading') return null;
  if (loaded.state === 'error') return '주문 사본 상태를 확인하지 못했어요. 잠시 뒤 새로고침해 주세요.';
  if (!loaded.status) return null;
  if (!loaded.status.enabled) return '주문 사본 보관이 아직 꺼져 있어요. 파일 Worker에 사본 저장소를 연결해 주세요.';
  const { waitingSince } = loaded.status;
  if (waitingSince && Date.now() - Date.parse(waitingSince) > LATE_MS) {
    return `주문 사본이 ${formatOrderDate(waitingSince)}부터 밀려 있어요. 주문은 정상으로 들어오고, 연결되면 저절로 다시 보내요.`;
  }
  return null;
}

/** 관리자 어느 탭에서나 보이는 경고 */
export function OrderMirrorAlert({ loaded }: { loaded: Loaded }) {
  const problem = mirrorProblem(loaded);
  if (!problem) return null;
  return (
    <p role="alert" data-testid="order-mirror-alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-[12px] font-bold leading-relaxed text-red-700">
      {problem}
    </p>
  );
}

/** [백업] 탭 — 주문 사본 상태와 빠진 주문 되살리기 */
export function OrderMirrorCard({ loaded, onNotice }: { loaded: Loaded; onNotice: (message: string) => void }) {
  const [check, setCheck] = useState<OrderMirrorCheck | null>(null);
  const [busy, setBusy] = useState(false);
  const status = loaded.state === 'ready' ? loaded.status : null;
  const nothing = check !== null && check.gaps.length === 0 && check.withdrawnCount === 0;

  async function run(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      onNotice(error instanceof Error ? error.message : '주문 사본을 확인하지 못했어요.');
    } finally {
      setBusy(false);
    }
  }

  const find = () => run(async () => setCheck(await store.checkOrderMirror()));
  const restore = () =>
    run(async () => {
      const result = await store.restoreOrderMirror();
      const notes = [`주문 ${result.restored.length}건을 되살렸어요.`];
      if (result.withdrawnCount) notes.push(`탈퇴한 손님 ${result.withdrawnCount}명을 다시 탈퇴 처리했어요.`);
      if (result.failed.length) notes.push(`못 되살린 주문: ${result.failed.join(', ')}`);
      if (result.remaining) notes.push('아직 남은 것이 있으니 한 번 더 눌러 주세요.');
      onNotice(`${notes.join(' ')} 새로고침하면 목록에 보여요.`);
      setCheck(await store.checkOrderMirror());
    });

  return (
    <section className="card p-4" data-testid="order-mirror-card">
      <h2 className="text-[15px] font-extrabold text-ink-900">주문·결제 사본</h2>
      <p className="mt-1 text-[11px] leading-relaxed text-ink-500">
        주문이 들어오거나 바뀌면 1분 안에 다른 회사(Cloudflare)에 사본을 하나 더 남깁니다. DB를 백업으로 되살렸을 때
        그 뒤에 들어온 주문을 여기서 찾아 넣습니다. 손님 정보가 든 사본은 5일 뒤 비웁니다.
      </p>
      <p className="mt-2 text-[12px] font-bold text-ink-800">
        {loaded.state === 'loading'
          ? '확인하는 중…'
          : loaded.state === 'error'
            ? '상태를 확인하지 못했어요.'
            : !status
              ? '지금은 시안 모드라 남길 사본이 없어요.'
              : !status.enabled
                ? '아직 연결 전이에요.'
                : status.lastSavedAt
                  ? `마지막 사본 ${formatOrderDate(status.lastSavedAt)}`
                  : '아직 남긴 사본이 없어요.'}
      </p>
      {status?.enabled && (
        <div className="mt-3">
          <button type="button" disabled={busy} onClick={() => void find()} className="btn-ghost !py-2 !text-[12px]" data-testid="mirror-check">
            {busy ? '잠시만요…' : '빠진 주문 찾기'}
          </button>
          {nothing && <p className="mt-2 text-[12px] font-bold text-ink-700">빠진 주문이 없어요. 사본과 DB가 같아요.</p>}
          {check && !nothing && (
            <div className="mt-3 rounded-lg bg-amber-50 p-3 text-[11px] leading-relaxed text-amber-900" data-testid="mirror-gaps">
              <p className="font-bold">
                DB에 없거나 옛 내용인 주문 {check.gaps.length}건
                {check.withdrawnCount > 0 && ` · 다시 탈퇴 처리할 손님 ${check.withdrawnCount}명`}
              </p>
              <ul className="mt-1">
                {check.gaps.map((gap) => (
                  <li key={gap.orderNumber} className="break-all">
                    <span className="num font-bold">{gap.orderNumber}</span> · {gap.customerName}
                    {gap.totalPrice !== null && ` · ${won(gap.totalPrice)}`} · {gap.reason === 'missing' ? 'DB에 없음' : 'DB가 옛 내용'}
                  </li>
                ))}
              </ul>
              <button type="button" disabled={busy} onClick={() => void restore()} className="btn-primary mt-2 !py-2 !text-[12px]" data-testid="mirror-restore">
                모두 되살리기
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
