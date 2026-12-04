import { useState } from 'react';
import { store, type OrderFile } from '../lib/storage';
import { IconFile } from './Icons';

/**
 * 주문 첨부파일 한 줄 — 보관 중이면 [받기] 버튼으로 원본을 내려받습니다.
 * (손님은 본인 파일만, 사장님은 전체 — 권한은 파일 Worker 와 DB RLS 가 확인합니다.)
 */
export default function FileLink({ file }: { file: OrderFile }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stored = store.filesEnabled && Boolean(file.storagePath);

  async function download() {
    setBusy(true);
    setError(null);
    try {
      const url = await store.getFileDownloadUrl(file.id);
      if (url) window.location.assign(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : '내려받지 못했어요.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="flex min-w-0 items-start gap-1.5">
      <IconFile className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-400" />
      <span className="min-w-0 break-all">
        {file.fileName}
        {file.pageCount ? ` · ${file.pageCount}페이지` : ''}
        {stored && (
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
        {store.filesEnabled && !file.storagePath && <span className="ml-1 text-[10px] text-ink-400">(원본 없음·파기됨)</span>}
        {error && <span className="block text-[10px] text-rose-600">{error}</span>}
      </span>
    </span>
  );
}
