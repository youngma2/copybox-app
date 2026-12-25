import { useEffect, useState } from 'react';
import { isAppleTouch, isTouchDevice } from '../lib/device';

/** 만든 사진 명함과 저장 단추 — 휴대폰의 내 주문, QR로 연 화면, PC 창이 같이 씁니다. */
export default function PhotoSave({ file }: { file: File }) {
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);

  const touch = isTouchDevice();
  // 아이폰은 내려받으면 파일 앱에 들어가서, 사진첩에 넣는 [이미지 저장]이 있는 창을 엽니다.
  const sheet = isAppleTouch() && !failed && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });

  async function openSheet() {
    try {
      await navigator.share({ files: [file] });
    } catch (error) {
      // 창을 그냥 닫은 것은 실패가 아닙니다.
      if (!(error instanceof DOMException && error.name === 'AbortError')) setFailed(true);
    }
  }

  return (
    <>
      {url && <img src={url} alt="사진 명함" className={`mx-auto mt-3 w-auto max-w-full rounded-xl ${touch ? 'max-h-[42vh]' : 'max-h-[24vh]'}`} />}
      {sheet ? (
        <button type="button" data-testid="photo-card-sheet" onClick={() => void openSheet()} className="btn-primary mt-4 w-full !py-3.5 !text-[16px]">
          사진 저장
        </button>
      ) : (
        <a
          href={url || undefined}
          download={file.name}
          data-testid="photo-card-save"
          className={touch ? 'btn-primary mt-4 w-full !py-3.5 !text-[16px]' : 'mt-4 block w-full rounded-xl border border-ink-200 bg-white px-4 py-3 text-center text-[14px] font-bold text-ink-900 hover:bg-ink-50'}
        >
          {touch ? '사진 저장' : 'PC에 저장'}
        </a>
      )}
      {touch && (
        <p data-testid="photo-card-hint" className="mt-3 text-[13px] font-bold leading-relaxed text-ink-900">
          {sheet ? '열리는 창에서 [이미지 저장]을 누르면 사진첩에 들어가요.' : '저장이 안 되면 사진을 길게 눌러 저장해 주세요.'}
        </p>
      )}
    </>
  );
}
