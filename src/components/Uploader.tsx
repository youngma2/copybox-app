import { useEffect, useRef, useState, type ReactNode } from 'react';
import { fileExtension, fileSize } from '../lib/format';
import { IconClose, IconFile, IconUpload } from './Icons';
import { QrReceiveButton } from './QrReceive';
import { countPdfPages } from '../lib/pdf';
import { FILES_API_URL, MAX_FILE_BYTES, MAX_FILE_MB } from '../config/files';

export type FileKind = 'pdf' | 'document' | 'image';

export interface UploadedFileMeta {
  name: string;
  size: number;
  kind: FileKind;
  pages: number | null;
  autoDetected: boolean;
  /** 실제 파일 — 운영 모드에서 주문 확정 후 R2 에 올립니다. */
  raw: File | null;
}

interface UploaderProps {
  file: UploadedFileMeta | null;
  pages: number;
  onFileChange: (file: UploadedFileMeta | null) => void;
  onPagesChange: (pages: number) => void;
  /** 실제 File 객체가 필요할 때(예: PDF 색상 분석) — 선택·해제 시 함께 알려 줍니다. */
  onRawFile?: (file: File | null) => void;
  /** print: 페이지 수 자동 인식 / card: 디자인 파일(페이지 개념 없음) */
  variant?: 'print' | 'card';
  /** 완성된 파일을 받는 상품 이름 — variant card 에서만 */
  itemName?: string;
  /** 칸 맨 아래에 붙이는 내용 (저작권 확인) */
  footer?: ReactNode;
}

const ACCEPT =
  '.pdf,.hwp,.hwpx,.doc,.docx,.txt,.rtf,.ppt,.pptx,.xls,.xlsx,.jpg,.jpeg,.png,.gif,.webp,.bmp,.heic,.tif,.tiff';
/** 완성된 명함 파일 — 안드로이드가 .ai·.eps 를 고를 수 있게 형식 이름도 넣습니다 */
const CARD_ACCEPT = '.pdf,.ai,.eps,.psd,.svg,.jpg,.jpeg,.png,.tif,.tiff,application/pdf,application/postscript,application/octet-stream';


export function detectKind(name: string): FileKind {
  const ext = fileExtension(name).toLowerCase();
  if (ext === 'pdf') return 'pdf';
  if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'heic', 'tif', 'tiff'].includes(ext)) return 'image';
  return 'document';
}

const KIND_STYLE: Record<FileKind, { badge: string; label: string }> = {
  pdf: { badge: 'bg-rose-50 text-rose-600', label: 'PDF' },
  document: { badge: 'bg-brand-50 text-brand-700', label: '문서' },
  image: { badge: 'bg-amber-50 text-amber-600', label: '이미지' },
};

export default function Uploader({ file, pages, onFileChange, onPagesChange, onRawFile, variant = 'print', itemName = '명함', footer }: UploaderProps) {
  const isCard = variant === 'card';
  const inputRef = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!file) {
      setError(null);
      setNotice(null);
    }
  }, [file]);

  async function handleFile(candidate: File) {
    setNotice(null);
    setError(null);

    if (candidate.size > MAX_FILE_BYTES) {
      setError(`파일이 ${MAX_FILE_MB}MB를 넘어요. 나눠서 올리시거나 매장으로 문의해 주세요.`);
      return;
    }

    const kind = detectKind(candidate.name);
    onRawFile?.(candidate);

    if (isCard) {
      onFileChange({ name: candidate.name, size: candidate.size, raw: candidate, kind, pages: null, autoDetected: false });
      // 같은 파일을 다시 고를 때도 change 이벤트가 나도록 입력값을 비웁니다.
      if (inputRef.current) inputRef.current.value = '';
      return;
    }

    if (kind !== 'pdf') {
      onFileChange({ name: candidate.name, size: candidate.size, raw: candidate, kind, pages: null, autoDetected: false });
      setNotice('PDF가 아니면 페이지 수를 직접 입력해 주세요. (아래 인쇄 옵션에서 조정)');
      return;
    }

    setBusy(true);
    try {
      const count = await countPdfPages(candidate);
      if (!Number.isFinite(count) || count < 1) throw new Error('empty-pdf');
      onFileChange({ name: candidate.name, size: candidate.size, raw: candidate, kind, pages: count, autoDetected: true });
      onPagesChange(count);
    } catch {
      onFileChange({ name: candidate.name, size: candidate.size, raw: candidate, kind, pages: null, autoDetected: false });
      setError('PDF 페이지 수를 자동으로 읽지 못했어요. 아래에서 직접 입력해 주세요. (암호가 걸린 파일일 수 있어요)');
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  function clearFile() {
    onFileChange(null);
    onRawFile?.(null);
    if (!isCard) onPagesChange(1);
    setError(null);
    setNotice(null);
    if (inputRef.current) inputRef.current.value = '';
  }

  function openPicker() {
    if (busy) return;
    inputRef.current?.click();
  }

  return (
    <section className="card overflow-hidden" aria-labelledby="upload-title">
      <div className="flex items-center justify-between gap-3 border-b border-ink-100 px-5 py-4 md:px-6">
        <div className="flex items-center gap-2.5">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-50 text-brand-600">
            <IconUpload className="h-4 w-4" />
          </span>
          <div>
            <h3 id="upload-title" className="text-[15px] font-bold tracking-tight text-ink-900">
              {isCard ? `완성된 ${itemName} 파일${itemName === '명함' ? ' (선택)' : ''}` : '인쇄할 파일'}
            </h3>
            <p className="text-[11px] text-ink-400">
              {isCard ? 'PDF · AI · JPG · PNG' : 'PDF는 페이지 수를 자동으로 인식해요'}
            </p>
          </div>
        </div>
        {file && (
          <button
            type="button"
            onClick={openPicker}
            className="rounded-lg border border-ink-200 px-2.5 py-1.5 text-[11px] font-semibold text-ink-600 transition hover:bg-ink-50"
          >
            파일 교체
          </button>
        )}
      </div>

      <div className="p-5 md:p-6">
        <input
          ref={inputRef}
          type="file"
          accept={isCard ? CARD_ACCEPT : ACCEPT}
          className="sr-only"
          data-testid="file-input"
          aria-label={isCard ? `완성된 ${itemName} 파일 선택` : '인쇄할 파일 선택'}
          onChange={(event) => {
            const picked = event.target.files?.[0];
            if (picked) void handleFile(picked);
          }}
        />

        <div
          role="button"
          tabIndex={0}
          data-testid="dropzone"
          aria-label={isCard ? `완성된 ${itemName} 파일을 끌어다 놓거나 눌러서 선택` : '파일을 끌어다 놓거나 눌러서 선택'}
          onClick={openPicker}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              openPicker();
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
            const dropped = event.dataTransfer.files?.[0];
            if (dropped) void handleFile(dropped);
          }}
          className={`relative flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 transition ${file ? 'py-5 sm:py-6' : 'py-8 text-center sm:py-10'} ${
            dragging
              ? 'border-brand-500 bg-brand-50/80'
              : file
                ? 'border-ink-100 bg-white hover:border-brand-300 hover:bg-brand-50/30'
                : 'border-ink-200 bg-ink-50/40 hover:border-brand-400 hover:bg-brand-50/40'
          }`}
        >
          {busy ? (
            <div className="flex flex-col items-center gap-3 py-2">
              <span className="h-8 w-8 animate-spin-slow rounded-full border-[3px] border-brand-100 border-t-brand-600" />
              <p className="text-sm font-semibold text-ink-800">PDF 페이지를 세는 중…</p>
              <p className="text-[11px] text-ink-400">파일은 브라우저 안에서만 확인합니다</p>
            </div>
          ) : file ? (
            <div className="flex w-full items-center gap-3 text-left">
              <span
                className={`grid h-12 w-12 shrink-0 place-items-center rounded-xl ${KIND_STYLE[file.kind].badge}`}
              >
                <IconFile className="h-6 w-6" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-bold text-ink-900" title={file.name}>
                  {file.name}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-ink-400">
                  <span className="font-semibold text-ink-600">
                    {fileExtension(file.name)} · {fileSize(file.size)}
                  </span>
                  {file.autoDetected && file.pages ? (
                    <span
                      data-testid="pagecount-badge"
                      className="inline-flex items-center gap-1 rounded-full bg-mint/10 px-2 py-0.5 font-bold text-mint"
                    >
                      <span className="h-1 w-1 rounded-full bg-mint" />
                      {file.pages}페이지 자동 인식
                    </span>
                  ) : (
                    <span className="rounded-full bg-amber-50 px-2 py-0.5 font-bold text-amber-600">
                      {isCard ? `${itemName} 파일` : '페이지 직접 입력'}
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                aria-label="파일 삭제"
                data-testid="file-remove"
                onClick={(event) => {
                  event.stopPropagation();
                  clearFile();
                }}
                className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink-400 transition hover:bg-ink-100 hover:text-ink-800"
              >
                <IconClose className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <>
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-white text-brand-600 shadow-card">
                <IconUpload className="h-6 w-6" />
              </span>
              <p className="mt-3 text-[15px] font-bold text-ink-900">
                {isCard ? '완성된 파일이 있으면 올려 주세요' : 'PDF를 여기로 끌어다 놓으세요'}
              </p>
              <p className="mt-1 text-xs text-ink-400">
                또는 <span className="font-semibold text-brand-600">클릭해서 파일 선택</span>
                              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-1.5">
                {(isCard ? ['PDF', 'AI', 'JPG · PNG'] : ['PDF', 'HWP', 'DOCX', 'JPG · PNG']).map((label) => (
                  <span key={label} className="rounded-md border border-ink-100 bg-white px-2 py-0.5 text-[10px] font-semibold text-ink-400">
                    {label}
                  </span>
                ))}
              </div>
              <p className="mt-3 text-[10px] text-ink-400">최대 {MAX_FILE_MB}MB · {FILES_API_URL ? '주문 확정 후 매장 보관함에 안전하게 저장돼요' : '파일은 서버로 전송되지 않습니다'}</p>
            </>
          )}
        </div>

        {isCard && !file && (
          <QrReceiveButton kind="draft" testId="card-file-qr" hint="파일이 휴대폰에 있어요" onFile={handleFile} className="btn-ghost mt-3 w-full !py-3 !text-[14px]" />
        )}

        {error && (
          <p role="alert" className="mt-3 flex items-start gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-[11px] font-medium leading-relaxed text-amber-700">
            <span aria-hidden="true">⚠</span>
            {error}
          </p>
        )}
        {!error && notice && (
          <p className="mt-3 rounded-lg bg-ink-50 px-3 py-2 text-[11px] leading-relaxed text-ink-600">{notice}</p>
        )}

        {file?.autoDetected && file.pages ? (
          <p className="mt-3 text-[11px] leading-relaxed text-ink-400">
            총 <strong className="font-bold text-ink-800">{file.pages}페이지</strong>로 계산했어요. 페이지 수가 다르면 아래 옵션에서{' '}
            <strong className="font-bold text-ink-800">직접 입력</strong>을 체크해 고칠 수 있습니다. (현재 견적 기준 {pages}면)
          </p>
        ) : null}
      </div>
      {footer}
    </section>
  );
}
