import { useEffect, useRef, useState, type ReactNode } from 'react';
import LogoEnhance from './LogoEnhance';
import { QrReceiveButton } from '../../components/QrReceive';
import type { DropKind } from '../../config/qr-drop';
import { prepareCardImage, type CardImage } from '../../lib/card-image';
import { isTouchDevice } from '../../lib/device';
import { fileSize } from '../../lib/format';
import type { WhiteChoice, WhitePick } from '../../lib/logo-white';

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
  qrKind,
  skipLabel,
  value,
  onChange,
  prepare = prepareCardImage,
  whiteError = null,
  extra,
}: {
  testId: string;
  title: string;
  hint: string;
  sources: Source[];
  /** [QR로 받기]로 받을 때 휴대폰에 보일 칸 */
  qrKind: DropKind;
  /** 있으면 "없이 하기" 버튼을 보입니다 */
  skipLabel?: string;
  value: CardImage | null;
  onChange: (picture: CardImage | null) => void;
  /** 고른 파일 다듬기. 로고는 prepareLogo */
  prepare?: (file: File) => Promise<CardImage>;
  whiteError?: string | null;
  /** 고르는 버튼 아래에 더 넣을 것 */
  extra?: ReactNode;
}) {
  const inputs = useRef<Partial<Record<Source, HTMLInputElement | null>>>({});
  const [skipped, setSkipped] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);

  // [로고 만들기]처럼 다른 곳에서 넣은 파일도 고른 것과 똑같이 보여 줍니다.
  useEffect(() => {
    if (!value) return;
    setChoosing(false);
    setSkipped(false);
    setError(null);
  }, [value]);

  async function take(file: File) {
    onChange(await prepare(file));
    setChoosing(false);
  }

  async function pick(file: File | undefined) {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      await take(file);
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

      {value && <Preview key={`${value.file.name}-${value.file.size}-${value.file.lastModified}`} picture={value} testId={testId} />}

      {value?.small && !choosing && <LogoEnhance key={`small-${value.small.file.name}-${value.small.file.size}-${value.small.file.lastModified}`} testId={testId} value={value} onChange={onChange} onBigger={() => setChoosing(true)} />}

      {value?.white && <WhiteQuestion white={value.white} picked={value.whitePicked} testId={testId} error={whiteError} onPick={(whitePicked) => onChange({ ...value, whitePicked, file: value.white![whitePicked] })} />}

      {value && !choosing ? (
        <div className={`mt-2 grid gap-2 ${value.enhanced ? '' : 'grid-cols-2'}`}>
          {/* 보정한 결과를 볼 때는 위에 [새 파일 올리기]가 있습니다 */}
          {!value.enhanced && (
            <button type="button" data-testid={`${testId}-change`} onClick={() => setChoosing(true)} className={`${button} border-ink-200 bg-white text-ink-800`}>
              바꾸기
            </button>
          )}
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
            <QrReceiveButton kind={qrKind} testId={`${testId}-qr`} hint="파일이 휴대폰에 있어요" onFile={take} className={`${button} border-ink-200 bg-white text-ink-800`} />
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

function Preview({ picture, testId }: { picture: CardImage; testId: string }) {
  const { file, original, blurry } = picture;
  const [url, setUrl] = useState('');
  useEffect(() => {
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);

  return (
    <>
      <div
        className={`mt-2 gap-3 rounded-xl border border-ink-100 bg-white p-2 ${original ? 'grid' : 'flex items-center'}`}
        data-testid={`${testId}-preview`}
      >
        <span className={`grid shrink-0 place-items-center overflow-hidden rounded-lg bg-ink-100 ${original ? 'h-32 w-full p-3' : 'h-16 w-16'}`}>
          {url && (
            <img
              src={url}
              alt="고른 그림"
              className="h-full min-h-0 w-full object-contain"
            />
          )}
        </span>
        <span className="min-w-0 text-[12px] text-ink-800">
          <span className="block truncate font-semibold">{(original ?? file).name}</span>
          <span className="num text-ink-600">{fileSize((original ?? file).size)}</span>
        </span>
      </div>
      {original && (
        <p data-testid={`${testId}-converted`} className="mt-1.5 text-[12px] leading-relaxed text-ink-800">
          이 그림으로 시안을 만들어요. 모양이나 글자가 다르면 사진이나 PNG로 올려 주세요. 원본 파일도 같이 보내요.
        </p>
      )}
      {blurry && (
        <p data-testid={`${testId}-small`} className="mt-1.5 text-[12px] font-semibold leading-relaxed text-amber-700">
          흐리게 나올 수 있어요. 더 큰 파일이 있으면 바꿔 주세요.
        </p>
      )}
    </>
  );
}

/** 로고 안쪽에 갇힌 흰색 — 빈 곳인지 디자인인지는 손님만 압니다. 미리 골라 두지 않습니다. */
function WhiteQuestion({ white, picked, testId, error, onPick }: { white: WhiteChoice; picked?: WhitePick; testId: string; error: string | null; onPick: (choice: WhitePick) => void }) {
  return (
    <div id="card-logo-white" data-testid={`${testId}-white`} className="mt-3">
      <p id={`${testId}-white-title`} className="text-[13px] font-bold text-ink-900">
        로고 안쪽 흰색을 어떻게 할까요?
      </p>
      <p className="mt-0.5 text-[12px] leading-relaxed text-ink-700">색 있는 명함에 올리면 이렇게 달라요.</p>
      <div role="radiogroup" aria-labelledby={`${testId}-white-title`} className="mt-2 grid grid-cols-2 gap-2">
        {(['clear', 'keep'] as const).map((choice) => (
          <button
            key={choice}
            type="button"
            role="radio"
            aria-checked={picked === choice}
            data-testid={`${testId}-white-${choice}`}
            onClick={() => onPick(choice)}
            className={`min-w-0 rounded-xl border bg-white p-1.5 text-center transition ${picked === choice ? 'border-brand-600 ring-2 ring-brand-600' : 'border-ink-200'}`}
          >
            <span className="grid h-24 place-items-center overflow-hidden rounded-lg bg-[#dcc49a] p-3">
              <img src={white.previews[choice]} alt="" className="h-full min-h-0 w-full object-contain" />
            </span>
            <span className="mt-1.5 block pb-0.5 text-[13px] font-bold text-ink-900">{choice === 'clear' ? '흰색 비우기' : '그대로 두기'}</span>
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" data-testid={`${testId}-white-error`} className="mt-2 text-[13px] font-bold text-rose-600">
          {error}
        </p>
      )}
    </div>
  );
}
