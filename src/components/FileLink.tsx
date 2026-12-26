import { useEffect, useRef, useState } from 'react';
import { FilePreparingError, store, type OrderFile } from '../lib/storage';
import { IconFile } from './Icons';
import RetainToggle from './admin/RetainToggle';

/** 3060에서 꺼내는 동안 다시 묻는 간격과 횟수 (약 3분) */
const RETRY_MS = 10_000;
const RETRY_MAX = 18;

/**
 * 주문 첨부파일 한 줄 — 보관 중이면 [받기] 버튼으로 원본을 내려받습니다.
 * (손님은 본인 파일만, 사장님은 전체 — 권한은 파일 Worker 와 DB RLS 가 확인합니다.)
 */
export default function FileLink({
  file,
  admin,
  label,
  locked = false,
}: {
  file: OrderFile;
  /** 묶는 순서 표시 — "본문 1" / "표지" */
  label?: string;
  /** 사장님 화면 — 접수 전이라 내려받기를 숨김 (config/accept.ts) */
  locked?: boolean;
  /** 사장님 화면 — 손님 보관 동의 여부와 [보관] 체크 */
  admin?: { consent: boolean; onChanged: () => void; onNotice: (message: string) => void };
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const stored = store.filesEnabled && Boolean(file.storagePath);

  async function download() {
    setBusy(true);
    setError(null);
    try {
      for (let tries = 0; alive.current; tries += 1) {
        try {
          const url = await store.getFileDownloadUrl(file.id);
          if (url && alive.current) window.location.assign(url);
          return;
        } catch (err) {
          if (!(err instanceof FilePreparingError) || !err.pcOnline || tries >= RETRY_MAX) throw err;
          setPreparing(true);
          await new Promise((resolve) => window.setTimeout(resolve, RETRY_MS));
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '내려받지 못했어요.');
    } finally {
      setBusy(false);
      setPreparing(false);
    }
  }

  return (
    <span className="flex min-w-0 items-start gap-1.5">
      <IconFile className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-400" />
      <span className="min-w-0 break-all">
        {label && <span className="mr-1 rounded bg-ink-100 px-1 py-0.5 text-[9px] font-bold text-ink-600">{label}</span>}
        {file.fileName}
        {file.pageCount ? ` · ${file.pageCount}페이지` : ''}
        {stored && !locked && (
          <button
            type="button"
            onClick={() => void download()}
            disabled={busy}
            data-testid="file-download"
            className="ml-1.5 rounded-md border border-ink-200 bg-white px-1.5 py-0.5 text-[10px] font-bold text-brand-700 hover:bg-ink-50"
          >
            {busy ? '준비 중…' : '받기'}
          </button>
        )}
        {stored && admin && file.inVault && (
          <span className="ml-1 text-[10px] font-semibold text-ink-500" data-testid="file-in-vault">
            3060·NAS에 보관
          </span>
        )}
        {preparing && (
          <span role="status" className="block text-[10px] text-ink-500" data-testid="file-preparing">
            보관해 둔 파일을 꺼내고 있어요. 준비되면 바로 받아져요(1~2분).
          </span>
        )}
        {store.filesEnabled && !file.storagePath && <span className="ml-1 text-[10px] text-ink-400">(원본 없음·파기됨)</span>}
        {admin ? (
          <RetainToggle
            retained={file.retain}
            consent={admin.consent}
            testId="file-retain"
            onNotice={admin.onNotice}
            onChange={async (retain) => {
              await store.setFileRetain(file.id, retain);
              admin.onChanged();
            }}
          />
        ) : (
          file.retain && <span className="ml-1 text-[10px] font-semibold text-brand-700">(재주문용 매장 보관 중)</span>
        )}
        {error && <span className="block text-[10px] text-rose-600">{error}</span>}
      </span>
    </span>
  );
}
