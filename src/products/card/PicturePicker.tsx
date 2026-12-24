import { useEffect, useRef, useState, type ReactNode } from 'react';
import { prepareCardImage } from '../../lib/card-image';
import { isTouchDevice } from '../../lib/device';
import { fileExtension, fileSize } from '../../lib/format';

/** 긴 쪽이 이보다 작으면 명함에 인쇄했을 때 흐릴 수 있습니다 */
const SMALL_EDGE = 600;

/**
 * 안드로이드 크롬은 accept 에 따라 여는 화면이 다릅니다.
 *  - image/* 만: 사진첩 / capture: 카메라 / 다른 형식을 섞으면: 파일 앱
 */
const SOURCES = {
  camera: { label: '사진 찍기', accept: 'image/*' },
  album: { label: '사진첩에서 고르기', accept: 'image/*' },
  files: { label: '파일에서 찾기', accept: '.pdf,.ai,.eps,.svg,.png,.jpg,.jpeg,application/pdf,application/postscript,application/octet-stream' },
} as const;

type Source = keyof typeof SOURCES;

/** PC에는 사진첩도 바로 열리는 카메라도 없어 파일 고르는 창을 여는 버튼 하나만 보입니다. */
function buttonsFor(sources: Source[]): { source: Source; label: string }[] {
  if (isTouchDevice()) return sources.map((source) => ({ source, label: SOURCES[source].label }));
  return sources.includes('files')
    ? [{ source: 'files', label: '내 컴퓨터에서 파일 고르기' }]
    : [{ source: 'album', label: '내 컴퓨터에서 사진 고르기' }];
}

/** 로고·명함 사진 한 장 고르기 — 고르면 바로 미리보기와 [바꾸기]·[빼기]가 보입니다. */
export default function PicturePicker({
  testId,
  title,
  hint,
  sources,
  skipLabel,
  value,
  onChange,
  extra,
}: {
  testId: string;
  title: string;
  hint: string;
  sources: Source[];
  /** 있으면 "없이 하기" 버튼을 보입니다 */
  skipLabel?: string;
  value: File | null;
  onChange: (file: File | null) => void;
  /** 고르는 버튼 아래에 더 넣을 것 */
  extra?: ReactNode;
}) {
  const inputs = useRef<Partial<Record<Source, HTMLInputElement | null>>>({});
  const [skipped, setSkipped] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);

  async function pick(file: File | undefined) {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      onChange(await prepareCardImage(file));
      setChoosing(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '파일을 열지 못했어요. 다시 골라 주세요.');
    } finally {
      setBusy(false);
    }
  }

  const button = 'min-h-11 rounded-xl border px-3 text-[13px] font-bold transition disabled:opacity-60';

  return (
    <div className="rounded-xl border border-ink-100 bg-ink-50/40 p-3" data-testid={testId}>
      <p className="text-[13px] font-bold text-ink-800">
        {title} <span className="text-[11px] font-medium text-ink-600">(선택)</span>
      </p>
      <p className="mt-0.5 text-[11px] leading-relaxed text-ink-600">{hint}</p>

      {sources.map((source) => (
        <input
          key={source}
          ref={(element) => {
            inputs.current[source] = element;
          }}
          type="file"
          hidden
          accept={SOURCES[source].accept}
          {...(source === 'camera' ? { capture: 'environment' as const } : {})}
          data-testid={`${testId}-${source}`}
          onChange={(event) => {
            void pick(event.target.files?.[0]);
            event.target.value = '';
          }}
        />
      ))}

      {value && <Preview key={`${value.name}-${value.size}-${value.lastModified}`} file={value} testId={testId} />}

      {value && !choosing ? (
        <div className="mt-2 grid grid-cols-2 gap-2">
          <button type="button" data-testid={`${testId}-change`} onClick={() => setChoosing(true)} className={`${button} border-ink-200 bg-white text-ink-800`}>
            바꾸기
          </button>
          <button type="button" data-testid={`${testId}-remove`} onClick={() => onChange(null)} className={`${button} border-ink-200 bg-white text-rose-600`}>
            빼기
          </button>
        </div>
      ) : skipped && !value ? (
        <div className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-white px-3 text-[13px] text-ink-800">
          <span>로고 없이 만들어요.</span>
          <button type="button" data-testid={`${testId}-unskip`} onClick={() => setSkipped(false)} className="min-h-11 font-bold text-brand-700">
            로고 넣기
          </button>
        </div>
      ) : (
        <>
          <div className="mt-2 grid gap-2">
            {buttonsFor(sources).map(({ source, label }, index) => (
              <button
                key={source}
                type="button"
                disabled={busy}
                data-testid={`${testId}-open-${source}`}
                onClick={() => inputs.current[source]?.click()}
                className={`${button} ${index === 0 ? 'border-brand-600 bg-brand-600 text-white' : 'border-ink-200 bg-white text-ink-800'}`}
              >
                {busy && index === 0 ? '여는 중이에요…' : label}
              </button>
            ))}
            {value ? (
              <button type="button" onClick={() => setChoosing(false)} className="min-h-11 text-[13px] font-semibold text-ink-600">
                그대로 두기
              </button>
            ) : (
              skipLabel && (
                <button
                  type="button"
                  data-testid={`${testId}-skip`}
                  onClick={() => {
                    setError(null);
                    setSkipped(true);
                  }}
                  className="min-h-11 text-[13px] font-semibold text-ink-600"
                >
                  {skipLabel}
                </button>
              )
            )}
          </div>
          {extra}
        </>
      )}

      {error && (
        <p role="alert" data-testid={`${testId}-error`} className="mt-2 text-[12px] font-semibold leading-relaxed text-rose-600">
          {error}
        </p>
      )}
    </div>
  );
}

function Preview({ file, testId }: { file: File; testId: string }) {
  const [url, setUrl] = useState('');
  const [small, setSmall] = useState(false);
  const isImage = file.type.startsWith('image/');
  /** AI 시안에 바로 들어가는 것은 JPG·PNG뿐입니다 (docs/ai-proof-pc-api.md logo_url) */
  const readable = ['jpg', 'jpeg', 'png'].includes(fileExtension(file.name).toLowerCase());
  useEffect(() => {
    if (!isImage) return;
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file, isImage]);

  return (
    <>
      <div className="mt-2 flex items-center gap-3 rounded-xl border border-ink-100 bg-white p-2" data-testid={`${testId}-preview`}>
        <span className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-lg bg-ink-100 text-[12px] font-bold text-ink-600">
          {isImage ? (
            url && (
              <img
                src={url}
                alt="고른 그림"
                className="h-full w-full object-contain"
                onLoad={({ currentTarget: image }) =>
                  setSmall(file.type !== 'image/svg+xml' && Math.max(image.naturalWidth, image.naturalHeight) < SMALL_EDGE)
                }
              />
            )
          ) : (
            fileExtension(file.name).toUpperCase()
          )}
        </span>
        <span className="min-w-0 text-[12px] text-ink-800">
          <span className="block truncate font-semibold">{file.name}</span>
          <span className="num text-ink-600">{fileSize(file.size)}</span>
        </span>
      </div>
      {!readable && (
        <p data-testid={`${testId}-unreadable`} className="mt-1.5 text-[12px] font-semibold leading-relaxed text-amber-700">
          이 파일은 시안에 안 들어가요. JPG·PNG로 올려 주세요.
        </p>
      )}
      {small && (
        <p data-testid={`${testId}-small`} className="mt-1.5 text-[12px] font-semibold leading-relaxed text-amber-700">
          인쇄하면 흐릴 수 있어요. 더 큰 파일이 있으면 바꿔 주세요.
        </p>
      )}
    </>
  );
}
