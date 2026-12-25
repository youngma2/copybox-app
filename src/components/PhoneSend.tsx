import { useCallback, useEffect, useRef, useState } from 'react';
import { DROP_KINDS, type DropSource } from '../config/qr-drop';
import { fileSize } from '../lib/format';
import { preparePhoneFile } from '../lib/phone-file';
import { DropError, extensionOf, phoneKeyFromHash, phoneProgress, phoneStatus, phoneUpload, TYPES, type PhoneBox } from '../lib/qr-drop';

const WATCH_MS = 2000;
const BEAT_MS = 2000;
/** 이만큼 답이 없으면 더 기다리지 않고 PC 화면을 보라고 합니다. */
const SLOW_MS = 40_000;

const SOURCE_LABEL: Record<DropSource, string> = { camera: '사진 찍기', album: '사진첩에서 고르기', files: '파일에서 찾기' };

type Step = 'pick' | 'sending' | 'waiting' | 'arrived';

/** QR을 찍으면 열리는 휴대폰 화면 (#/u?k=열쇠) — 설치·로그인 없이 파일만 보냅니다. */
export default function PhoneSend() {
  const [key, setKey] = useState(() => phoneKeyFromHash(window.location.hash));
  const [box, setBox] = useState<PhoneBox | null>(null);
  const [gone, setGone] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [picked, setPicked] = useState<File[]>([]);
  const [step, setStep] = useState<Step>('pick');
  const [percent, setPercent] = useState(0);
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string[]>([]);

  // 같은 창에서 다른 QR을 열면 처음부터 다시 합니다.
  useEffect(() => {
    const onHash = () => setKey(phoneKeyFromHash(window.location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const load = useCallback(async () => {
    setOffline(false);
    try {
      setBox(await phoneStatus(key));
    } catch (caught) {
      if (caught instanceof DropError && (caught.status === 410 || caught.status === 401)) setGone(caught.message);
      else setOffline(true);
    }
  }, [key]);

  useEffect(() => {
    setBox(null);
    setGone(null);
    setPicked([]);
    setSent([]);
    setError(null);
    setStep('pick');
    void load();
  }, [load]);

  // 보낸 뒤 — PC가 칸에 넣었는지 물어봅니다.
  useEffect(() => {
    if (step !== 'waiting') return undefined;
    let alive = true;
    let timer = 0;
    const began = Date.now();
    setSlow(false);
    const watch = async () => {
      const next = await phoneStatus(key).catch(() => null);
      if (!alive) return;
      if (next) {
        const mine = next.files.filter((file) => sent.includes(file.id));
        const bad = mine.find((file) => file.state === 'bad');
        setBox(next);
        if (bad) {
          setPicked([]);
          setError(bad.reason);
          setStep('pick');
          return;
        }
        if (mine.length === sent.length && mine.every((file) => file.state === 'ok')) {
          setStep('arrived');
          return;
        }
      }
      if (Date.now() - began > SLOW_MS) setSlow(true);
      timer = window.setTimeout(() => void watch(), WATCH_MS);
    };
    void watch();
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [step, key, sent]);

  // 고르는 동안 PC에서 창을 닫거나 시간이 지났는지 가끔 봅니다.
  useEffect(() => {
    if (step !== 'pick' || !box || box.demo || box.state !== 'open') return undefined;
    const timer = window.setInterval(() => void phoneStatus(key).then(setBox, (caught) => caught instanceof DropError && caught.status === 410 && setGone(caught.message)), 10_000);
    return () => window.clearInterval(timer);
  }, [step, key, box]);

  const room = box ? box.maxFiles - box.files.filter((file) => file.state === 'ready' || file.state === 'ok').length : 0;

  async function pick(files: File[]) {
    if (!box || files.length === 0) return;
    setError(null);
    setBusy(true);
    try {
      const next = box.maxFiles === 1 ? [] : [...picked];
      for (const file of files) {
        if (next.length >= room) {
          setError(`한 번에 ${room}개까지 보낼 수 있어요.`);
          break;
        }
        next.push(await preparePhoneFile(file, box));
      }
      setPicked(next);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '파일을 열지 못했어요. 다시 골라 주세요.');
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    if (!box) return;
    if (box.demo) {
      setError('아직 문을 열기 전이라 보낼 수 없어요. 카피박스가 문을 열면 이 화면에서 바로 보낼 수 있어요.');
      return;
    }
    setError(null);
    setPercent(0);
    setStep('sending');
    const total = picked.reduce((sum, file) => sum + file.size, 0);
    let before = 0;
    let now = 0;
    const ids: string[] = [];
    // 소식은 한 번에 하나씩 보내, 끝났다는 말이 앞선 숫자에 덮이지 않게 합니다.
    let news = phoneProgress(key, 0);
    const beat = window.setInterval(() => {
      news = news.then(() => phoneProgress(key, now));
    }, BEAT_MS);
    try {
      for (const file of picked) {
        ids.push(
          await phoneUpload(key, file, (ratio) => {
            now = Math.min(99, Math.floor(((before + file.size * ratio) / total) * 100));
            setPercent(now);
          }),
        );
        before += file.size;
      }
      setPicked([]);
      setSent(ids);
      setStep('waiting');
    } catch (caught) {
      // 이미 간 파일은 다시 보내지 않습니다.
      setPicked(picked.slice(ids.length));
      setError(caught instanceof Error ? caught.message : '보내지 못했어요. 다시 보내 주세요.');
      setStep('pick');
      void load();
    } finally {
      window.clearInterval(beat);
      void news.then(() => phoneProgress(key, null));
    }
  }

  const closed = gone ?? (box && step === 'pick' && box.state !== 'open' ? (box.state === 'closed' ? 'PC에서 QR 창을 닫았어요.' : 'QR 시간이 지났어요.') : null);

  return (
    <div className="flex min-h-[100dvh] flex-col bg-white">
      <header className="flex h-14 items-center justify-center border-b border-ink-100">
        <span className="flex items-center gap-2 text-[17px] font-extrabold tracking-tight text-ink-900">
          <img src="./logo/copybox-mark.svg" alt="" className="h-7 w-7" />
          카피박스
        </span>
      </header>
      <main className="mx-auto flex w-full max-w-[460px] flex-1 flex-col px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-7" data-testid="phone-send">
        {closed ? (
          <Message testId="phone-over" title={closed} body="PC 화면에서 [QR로 받기]를 다시 누르고 새 QR을 찍어 주세요." />
        ) : offline ? (
          <Message testId="phone-offline" title="인터넷 연결이 끊겼어요." body="연결을 확인하고 다시 눌러 주세요.">
            <button type="button" onClick={() => void load()} className="btn-primary mt-6 w-full !py-4 !text-[17px]">
              다시 열기
            </button>
          </Message>
        ) : !box ? (
          <div className="grid flex-1 place-items-center">
            <span className="h-9 w-9 animate-spin-slow rounded-full border-[3px] border-brand-100 border-t-brand-600" />
          </div>
        ) : step === 'arrived' ? (
          <Message testId="phone-arrived" title="파일이 잘 도착했어요." body="이제 PC 화면에서 이어서 하시면 돼요. 이 화면은 닫아도 돼요." done />
        ) : step === 'waiting' ? (
          <Message testId="phone-waiting" title={slow ? '파일은 보냈어요.' : 'PC에 넣는 중이에요…'} body={slow ? 'PC 화면에 파일이 들어왔는지 봐 주세요.' : '잠깐만 기다려 주세요.'} />
        ) : (
          <>
            <h1 className="text-center text-[24px] font-extrabold tracking-tight text-ink-900">{DROP_KINDS[box.kind].title}</h1>
            <div className="mt-5 rounded-2xl bg-brand-50 px-4 py-5 text-center">
              <p data-testid="phone-no" className="num text-[56px] font-extrabold leading-none text-brand-700">
                {box.no}
              </p>
              <p className="mt-3 break-keep text-[16px] font-semibold leading-relaxed text-ink-900 [text-wrap:balance]">PC 화면의 번호가 {box.no}번인지 확인해 주세요.</p>
            </div>

            {step === 'sending' ? (
              <div className="mt-8" role="status" data-testid="phone-sending">
                <p className="text-center text-[18px] font-bold text-ink-900">보내는 중이에요 {percent}%</p>
                <div className="mt-4 h-3 overflow-hidden rounded-full bg-ink-100">
                  <div className="h-full rounded-full bg-brand-600 transition-[width]" style={{ width: `${percent}%` }} />
                </div>
                <p className="mt-4 text-center text-[15px] text-ink-700">다 보낼 때까지 화면을 켜 두세요.</p>
              </div>
            ) : (
              <>
                {picked.length > 0 && (
                  <ul className="mt-5 space-y-2">
                    {picked.map((file, index) => (
                      <PickedFile key={`${file.name}-${file.size}-${index}`} file={file} onRemove={() => setPicked(picked.filter((_, at) => at !== index))} />
                    ))}
                  </ul>
                )}
                {error && (
                  <p role="alert" data-testid="phone-error" className="mt-4 rounded-xl bg-rose-50 px-4 py-3 text-[15px] font-semibold leading-relaxed text-rose-700">
                    {error}
                  </p>
                )}
                {picked.length > 0 && (
                  <button type="button" data-testid="phone-submit" onClick={() => void send()} className="btn-primary mt-4 w-full !py-4 !text-[18px]">
                    보내기
                  </button>
                )}
                {(picked.length === 0 || picked.length < room) && <Pickers box={box} busy={busy} first={picked.length === 0} onPick={(files) => void pick(files)} />}
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}

/** 사진첩은 image/* 만, 파일 앱은 다른 형식을 섞어야 열립니다 (안드로이드 크롬). */
function Pickers({ box, busy, first, onPick }: { box: PhoneBox; busy: boolean; first: boolean; onPick: (files: File[]) => void }) {
  const inputs = useRef<Partial<Record<DropSource, HTMLInputElement | null>>>({});
  const filesAccept = [...box.exts.map((ext) => `.${ext}`), ...new Set(box.exts.map((ext) => TYPES[ext]).filter(Boolean)), 'application/octet-stream'].join(',');
  return (
    <div className="mt-5 grid gap-3">
      {DROP_KINDS[box.kind].sources.map((source, index) => (
        <div key={source}>
          <input
            ref={(element) => {
              inputs.current[source] = element;
            }}
            type="file"
            hidden
            multiple={box.maxFiles > 1 && source !== 'camera'}
            accept={source === 'files' ? filesAccept : 'image/*'}
            {...(source === 'camera' ? { capture: 'environment' as const } : {})}
            data-testid={`phone-${source}`}
            onChange={(event) => {
              const files = [...(event.target.files ?? [])];
              event.target.value = '';
              onPick(files);
            }}
          />
          <button type="button" disabled={busy} onClick={() => inputs.current[source]?.click()} className={`${first && index === 0 ? 'btn-primary' : 'btn-ghost'} w-full !py-4 !text-[17px]`}>
            {busy && index === 0 ? '여는 중이에요…' : SOURCE_LABEL[source]}
          </button>
        </div>
      ))}
    </div>
  );
}

function PickedFile({ file, onRemove }: { file: File; onRemove: () => void }) {
  const [url, setUrl] = useState('');
  const [shown, setShown] = useState(true);
  useEffect(() => {
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return (
    <li data-testid="phone-picked" className="flex items-center gap-3 rounded-2xl border border-ink-200 p-3">
      <span className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-xl bg-ink-100 text-[14px] font-bold text-ink-700">
        {url && shown && TYPES[extensionOf(file.name)]?.startsWith('image/') ? <img src={url} alt="" onError={() => setShown(false)} className="h-full w-full object-contain" /> : extensionOf(file.name).toUpperCase()}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-bold text-ink-900">{file.name}</span>
        <span className="num text-[14px] text-ink-600">{fileSize(file.size)}</span>
      </span>
      <button type="button" onClick={onRemove} className="min-h-11 shrink-0 px-2 text-[15px] font-bold text-rose-600">
        빼기
      </button>
    </li>
  );
}

function Message({ testId, title, body, done = false, children }: { testId: string; title: string; body: string; done?: boolean; children?: React.ReactNode }) {
  return (
    <div role="status" data-testid={testId} className="grid flex-1 content-center pb-16 text-center">
      {done && (
        <span className="mx-auto mb-5 grid h-16 w-16 place-items-center rounded-full bg-brand-600 text-white">
          <svg viewBox="0 0 24 24" className="h-9 w-9" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m5 12.5 4.5 4.5L19 7.5" />
          </svg>
        </span>
      )}
      <h1 className="text-[23px] font-extrabold leading-snug tracking-tight text-ink-900">{title}</h1>
      <p className="mt-2 break-keep text-[16px] leading-relaxed text-ink-700 [text-wrap:balance]">{body}</p>
      {children}
    </div>
  );
}
