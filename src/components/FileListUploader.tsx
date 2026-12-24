import { useRef, useState, type ReactNode } from 'react';
import { fileExtension, fileSize } from '../lib/format';
import { countPdfPages } from '../lib/pdf';
import { FILES_API_URL, MAX_FILE_BYTES, MAX_FILE_MB } from '../config/files';
import { MAX_ORDER_FILES } from '../config/pricing';
import { IconClose, IconFile, IconUpload } from './Icons';
import { detectKind, type UploadedFileMeta } from './Uploader';

/** 목록에 올라간 파일 한 개 — 순서 바꾸기·빼기를 위해 id 를 붙입니다. */
export interface ListedFile extends UploadedFileMeta {
  id: string;
}

const ACCEPT =
  '.pdf,.hwp,.hwpx,.doc,.docx,.txt,.rtf,.ppt,.pptx,.xls,.xlsx,.jpg,.jpeg,.png,.gif,.webp,.bmp,.heic,.tif,.tiff';

let seq = 0;
const nextId = () => `f${Date.now().toString(36)}${(seq += 1)}`;

/** 여러 파일의 페이지 합계 — 페이지를 못 읽은 파일이 있으면 complete=false */
export function sumPages(files: ListedFile[]): { pages: number; complete: boolean } {
  return files.reduce<{ pages: number; complete: boolean }>(
    (acc, file) => ({ pages: acc.pages + (file.pages ?? 0), complete: acc.complete && file.pages !== null }),
    { pages: 0, complete: true },
  );
}

/** 견적·주문서 요약 칸에 보여 줄 한 줄 (파일 여러 개를 하나로 요약) */
export function summarizeFiles(body: ListedFile[], cover: ListedFile[] = []): UploadedFileMeta | null {
  const all = [...body, ...cover];
  if (all.length === 0) return null;
  const { pages, complete } = sumPages(body);
  const name =
    all.length === 1
      ? all[0].name
      : `${all[0].name} 외 ${all.length - 1}개${cover.length ? ` (표지 ${cover.length}개 포함)` : ''}`;
  return {
    name,
    size: all.reduce((sum, file) => sum + file.size, 0),
    kind: all.every((file) => file.kind === 'pdf') ? 'pdf' : 'document',
    pages: complete && pages > 0 ? pages : null,
    autoDetected: complete && pages > 0,
    raw: null,
  };
}

/**
 * 여러 파일 올리기 칸 — 끌어다 놓거나 골라서 여러 개를 한꺼번에 넣고,
 * 파일마다 PDF 페이지를 세고, 위·아래로 순서를 바꾸거나 뺄 수 있습니다.
 * 이 순서대로 한 권으로 묶습니다.
 */
export default function FileListUploader({
  role,
  title,
  subtitle,
  emptyTitle,
  files,
  onChange,
  maxFiles = MAX_ORDER_FILES,
  footer,
}: {
  role: 'body' | 'cover';
  title: string;
  subtitle: string;
  emptyTitle: string;
  files: ListedFile[];
  onChange: (files: ListedFile[]) => void;
  maxFiles?: number;
  /** 칸 맨 아래에 붙이는 내용 (저작권 확인) */
  footer?: ReactNode;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);
  const filesRef = useRef(files);
  filesRef.current = files;
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const testId = (name: string) => `${role}-${name}`;

  async function addFiles(list: FileList | File[]) {
    setError(null);
    const picked = Array.from(list);
    const room = maxFiles - filesRef.current.length;
    if (room <= 0) {
      setError(`파일은 ${maxFiles}개까지 올릴 수 있어요.`);
      return;
    }
    const tooBig = picked.filter((file) => file.size > MAX_FILE_BYTES);
    const accepted = picked.filter((file) => file.size <= MAX_FILE_BYTES).slice(0, room);
    const messages: string[] = [];
    if (tooBig.length) messages.push(`${tooBig.map((file) => file.name).join(', ')} — ${MAX_FILE_MB}MB를 넘어 뺐어요.`);
    if (picked.length - tooBig.length > accepted.length) messages.push(`파일은 ${maxFiles}개까지만 넣었어요.`);

    for (const raw of accepted) {
      const kind = detectKind(raw.name);
      let pages: number | null = null;
      if (kind === 'pdf') {
        setBusy(`${raw.name} 페이지를 세는 중…`);
        try {
          const count = await countPdfPages(raw);
          pages = Number.isFinite(count) && count > 0 ? count : null;
        } catch {
          pages = null;
        }
        if (pages === null) messages.push(`${raw.name} — 페이지 수를 읽지 못했어요(암호가 걸린 파일일 수 있어요).`);
      }
      const entry: ListedFile = { id: nextId(), name: raw.name, size: raw.size, kind, pages, autoDetected: pages !== null, raw };
      filesRef.current = [...filesRef.current, entry];
      onChange(filesRef.current);
    }
    setBusy(null);
    if (messages.length) setError(messages.join(' '));
    if (inputRef.current) inputRef.current.value = '';
  }

  function move(index: number, delta: number) {
    const target = index + delta;
    if (target < 0 || target >= files.length) return;
    const next = [...files];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  }

  function remove(id: string) {
    onChange(files.filter((file) => file.id !== id));
    setError(null);
  }

  const { pages, complete } = sumPages(files);

  return (
    <section className="card overflow-hidden" data-testid={testId('uploader')}>
      <div className="flex items-center gap-2.5 border-b border-ink-100 px-5 py-4 md:px-6">
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-50 text-brand-600">
          <IconUpload className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <h3 className="text-[15px] font-bold tracking-tight text-ink-900">{title}</h3>
          <p className="text-[11px] text-ink-400">{subtitle}</p>
        </div>
      </div>

      <div className="p-5 md:p-6">
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={ACCEPT}
          className="sr-only"
          data-testid={testId('file-input')}
          aria-label={title}
          onChange={(event) => {
            if (event.target.files?.length) void addFiles(event.target.files);
          }}
        />

        <div
          role="button"
          tabIndex={0}
          data-testid={testId('dropzone')}
          aria-label={`${emptyTitle} — 끌어다 놓거나 눌러서 선택`}
          onClick={() => !busy && inputRef.current?.click()}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              if (!busy) inputRef.current?.click();
            }
          }}
          onDragEnter={(event) => {
            event.preventDefault();
            dragDepth.current += 1;
            setDragging(true);
          }}
          onDragOver={(event) => event.preventDefault()}
          onDragLeave={(event) => {
            event.preventDefault();
            dragDepth.current = Math.max(0, dragDepth.current - 1);
            if (dragDepth.current === 0) setDragging(false);
          }}
          onDrop={(event) => {
            event.preventDefault();
            dragDepth.current = 0;
            setDragging(false);
            if (event.dataTransfer.files?.length && !busy) void addFiles(event.dataTransfer.files);
          }}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 text-center transition ${
            files.length ? 'py-4' : 'py-8 sm:py-10'
          } ${dragging ? 'border-brand-500 bg-brand-50/80' : 'border-ink-200 bg-ink-50/40 hover:border-brand-400 hover:bg-brand-50/40'}`}
        >
          {busy ? (
            <div className="flex flex-col items-center gap-2 py-1">
              <span className="h-7 w-7 animate-spin-slow rounded-full border-[3px] border-brand-100 border-t-brand-600" />
              <p className="break-all text-[13px] font-semibold text-ink-800">{busy}</p>
            </div>
          ) : (
            <>
              {!files.length && (
                <span className="grid h-12 w-12 place-items-center rounded-2xl bg-white text-brand-600 shadow-card">
                  <IconUpload className="h-6 w-6" />
                </span>
              )}
              <p className={`${files.length ? '' : 'mt-3 '}text-[14px] font-bold text-ink-900`}>
                {files.length ? '파일 더 넣기 (끌어다 놓거나 클릭)' : emptyTitle}
              </p>
              {!files.length && (
                <p className="mt-1 text-xs text-ink-400">
                  여러 파일을 한꺼번에 끌어다 놓을 수 있어요 · 또는 <span className="font-semibold text-brand-600">클릭해서 선택</span>
                </p>
              )}
              <p className="mt-2 text-[10px] text-ink-400">
                파일 한 개 최대 {MAX_FILE_MB}MB · {FILES_API_URL ? '주문 확정 후 매장 보관함에 저장돼요' : '파일은 서버로 전송되지 않습니다'}
              </p>
            </>
          )}
        </div>

        {files.length > 0 && (
          <ol className="mt-3 divide-y divide-ink-100 rounded-xl border border-ink-100" data-testid={testId('file-list')}>
            {files.map((file, index) => (
              <li key={file.id} className="flex items-center gap-2 px-3 py-2" data-testid={testId('file-row')}>
                <span className="num w-5 shrink-0 text-center text-[11px] font-bold text-ink-400">{index + 1}</span>
                <IconFile className="h-4 w-4 shrink-0 text-ink-400" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12px] font-semibold text-ink-800" title={file.name}>
                    {file.name}
                  </span>
                  <span className="text-[10px] text-ink-400">
                    {fileExtension(file.name)} · {fileSize(file.size)} ·{' '}
                    {file.pages !== null ? (
                      <span className="font-bold text-mint">{file.pages}페이지</span>
                    ) : (
                      <span className="font-bold text-amber-600">페이지 직접 확인</span>
                    )}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-0.5">
                  <button
                    type="button"
                    aria-label="위로"
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                    data-testid={testId('move-up')}
                    className="grid h-7 w-7 place-items-center rounded-md text-[12px] text-ink-500 hover:bg-ink-100 disabled:opacity-30"
                  >
                    ▲
                  </button>
                  <button
                    type="button"
                    aria-label="아래로"
                    disabled={index === files.length - 1}
                    onClick={() => move(index, 1)}
                    data-testid={testId('move-down')}
                    className="grid h-7 w-7 place-items-center rounded-md text-[12px] text-ink-500 hover:bg-ink-100 disabled:opacity-30"
                  >
                    ▼
                  </button>
                  <button
                    type="button"
                    aria-label="빼기"
                    onClick={() => remove(file.id)}
                    data-testid={testId('remove')}
                    className="grid h-7 w-7 place-items-center rounded-md text-ink-400 hover:bg-ink-100 hover:text-ink-800"
                  >
                    <IconClose className="h-3.5 w-3.5" />
                  </button>
                </span>
              </li>
            ))}
          </ol>
        )}

        {files.length > 0 && (
          <p className="mt-2 text-[11px] leading-relaxed text-ink-500" data-testid={testId('total')}>
            {role === 'body' ? '위 순서대로 한 권으로 묶어요. ' : ''}파일 {files.length}개 · 합계{' '}
            <strong className="font-bold text-ink-800">{pages}페이지</strong>
            {complete ? '' : ' (페이지를 못 읽은 파일은 빠져 있어요 — 아래에서 직접 입력해 주세요)'}
          </p>
        )}

        {error && (
          <p role="alert" className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-[11px] font-medium leading-relaxed text-amber-700">
            ⚠ {error}
          </p>
        )}
      </div>
      {footer}
    </section>
  );
}
