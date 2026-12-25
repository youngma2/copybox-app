import qrcode from 'qrcode-generator';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { DropKind } from '../config/qr-drop';
import { WEB_DROP } from '../config/qr-drop';
import { isTouchDevice } from '../lib/device';
import { closeDrop, doneDrop, DropError, fetchDropFile, openDrop, pollDrop, type DropBox } from '../lib/qr-drop';
import { IconClose } from './Icons';

const POLL_MS = 2000;

/**
 * [QR로 받기] — 휴대폰에 있는 파일을 이 칸으로 받습니다. 휴대폰으로 볼 때는 바로 고를 수 있어 보이지 않습니다.
 * onFile 이 실패하면 그 이유를 이 창과 휴대폰 화면에 함께 보여 줍니다.
 */
export function QrReceiveButton({ kind, testId, className, label = 'QR로 받기', hint, onFile }: { kind: DropKind; testId: string; className: string; label?: string; hint?: string; onFile: (file: File) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  if (isTouchDevice()) return null;
  return (
    <>
      <button type="button" data-testid={testId} onClick={() => setOpen(true)} className={className}>
        {label}
        {hint && <span className="ml-1.5 font-medium text-ink-600">{hint}</span>}
      </button>
      {open && <QrDialog kind={kind} onFile={onFile} onClose={close} />}
    </>
  );
}

type Step = { name: 'opening' } | { name: 'waiting' } | { name: 'opened' } | { name: 'sending'; percent: number } | { name: 'taking' } | { name: 'expired' } | { name: 'failed'; message: string };

function QrDialog({ kind, onFile, onClose }: { kind: DropKind; onFile: (file: File) => Promise<void>; onClose: () => void }) {
  const [round, setRound] = useState(0);
  const [box, setBox] = useState<DropBox | null>(null);
  const [step, setStep] = useState<Step>({ name: 'opening' });
  /** 받은 파일을 칸에 넣지 못한 이유 */
  const [refused, setRefused] = useState<string | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const take = useRef(onFile);
  take.current = onFile;

  useEffect(() => {
    let alive = true;
    let timer = 0;
    let opened: DropBox | null = null;
    /** 칸에 넣는 동안에는 창이 사라져도 끝까지 마치고 닫습니다. */
    let taking = false;
    setBox(null);
    setStep({ name: 'opening' });
    setRefused(null);

    async function receive(current: DropBox, file: { id: string; name: string }) {
      taking = true;
      setStep({ name: 'taking' });
      try {
        const received = await fetchDropFile(current, file);
        if (!alive) return void closeDrop(current);
        const reason = await take.current(received).then(
          () => null,
          (error: unknown) => (error instanceof Error ? error.message : '파일을 열지 못했어요. 다른 파일을 보내 주세요.'),
        );
        // 칸에는 이미 들어갔으므로, 휴대폰에 알리지 못해도 여기서는 끝난 것으로 봅니다.
        await doneDrop(current, file.id, reason).catch(() => undefined);
        if (reason === null || !alive) {
          await closeDrop(current);
          onClose();
        } else setRefused(reason);
      } finally {
        taking = false;
      }
    }

    async function poll(current: DropBox) {
      try {
        const news = await pollDrop(current);
        if (!alive) return;
        if (news.files.length > 0) await receive(current, news.files[0]);
        else if (news.sending !== null) {
          setRefused(null);
          setStep({ name: 'sending', percent: news.sending });
        } else if (!news.live) return setStep({ name: 'expired' });
        else setStep(news.opened ? { name: 'opened' } : { name: 'waiting' });
      } catch (error) {
        if (error instanceof DropError && error.status === 410 && alive) return setStep({ name: 'expired' });
        // 잠깐 끊긴 것은 다음 번에 다시 물어봅니다.
      }
      if (alive) timer = window.setTimeout(() => void poll(current), POLL_MS);
    }

    openDrop(kind).then(
      (next) => {
        if (!alive) return void closeDrop(next);
        opened = next;
        setBox(next);
        setStep({ name: 'waiting' });
        if (!next.demo) void poll(next);
      },
      (error: unknown) => alive && setStep({ name: 'failed', message: error instanceof Error ? error.message : 'QR을 열지 못했어요.' }),
    );
    return () => {
      alive = false;
      window.clearTimeout(timer);
      if (opened && !taking) void closeDrop(opened);
    };
  }, [kind, round, onClose]);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // 아래에 열린 명함 꾸미기 창까지 닫히지 않게 합니다.
      event.stopPropagation();
      onClose();
    };
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('popstate', onClose);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('popstate', onClose);
      before?.focus?.();
    };
  }, [onClose]);

  const over = step.name === 'expired' || step.name === 'failed';
  return createPortal(
    <div className="fixed inset-0 z-[56] grid place-items-center p-4" role="presentation">
      <div className="absolute inset-0 bg-ink-900/50" onClick={onClose} />
      <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="qr-receive-title" data-testid="qr-receive" className="relative max-h-full w-full max-w-[380px] overflow-y-auto rounded-3xl bg-white p-6 text-center shadow-2xl outline-none">
        <button type="button" onClick={onClose} aria-label="닫기" data-testid="qr-receive-close" className="absolute right-3 top-3 grid h-11 w-11 place-items-center rounded-full text-ink-600 hover:bg-ink-50">
          <IconClose className="h-5 w-5" />
        </button>
        <h2 id="qr-receive-title" className="text-[20px] font-extrabold tracking-tight text-ink-900">
          QR로 받기
        </h2>
        <p className="mt-1 text-[15px] text-ink-700">휴대폰 카메라로 찍어 주세요.</p>

        <div className="mx-auto mt-4 grid aspect-square w-[232px] place-items-center rounded-2xl border border-ink-200 bg-white p-3">
          {over ? (
            <div>
              <p role="alert" data-testid="qr-receive-over" className="text-[15px] font-bold leading-relaxed text-ink-900">
                {step.name === 'failed' ? step.message : 'QR 시간이 지났어요.'}
              </p>
              <button type="button" data-testid="qr-receive-again" onClick={() => setRound(round + 1)} className="btn-primary mt-3 !px-4 !py-2.5">
                새 QR 열기
              </button>
            </div>
          ) : box ? (
            <QrPicture text={box.url} />
          ) : (
            <span className="h-8 w-8 animate-spin-slow rounded-full border-[3px] border-brand-100 border-t-brand-600" />
          )}
        </div>

        {!over && box && (
          <p className="mt-4 text-[15px] text-ink-800">
            휴대폰에도{' '}
            <strong data-testid="qr-receive-no" className="num mx-0.5 inline-block rounded-lg bg-brand-50 px-2.5 py-0.5 text-[22px] font-extrabold text-brand-700">
              {box.no}
            </strong>
            번이 보이면 맞아요.
          </p>
        )}
        {refused && !over && (
          <p role="alert" data-testid="qr-receive-refused" className="mt-3 text-[14px] font-bold leading-relaxed text-rose-600">
            {refused}
          </p>
        )}
        <p role="status" data-testid="qr-receive-step" className="mt-3 min-h-[22px] text-[15px] font-bold text-brand-700">
          {step.name === 'waiting' && <span className="font-medium text-ink-600">{WEB_DROP.minutes}분 동안 쓸 수 있어요.</span>}
          {step.name === 'opened' && !refused && '휴대폰이 연결됐어요. 파일을 보내 주세요.'}
          {step.name === 'sending' && `받는 중이에요 ${step.percent}%`}
          {step.name === 'taking' && '칸에 넣는 중이에요…'}
        </p>
      </div>
    </div>,
    document.body,
  );
}

export function QrPicture({ text }: { text: string }) {
  const { size, path } = useMemo(() => {
    const code = qrcode(0, 'M');
    code.addData(text);
    code.make();
    const count = code.getModuleCount();
    let dots = '';
    for (let row = 0; row < count; row += 1) for (let column = 0; column < count; column += 1) if (code.isDark(row, column)) dots += `M${column} ${row}h1v1h-1z`;
    return { size: count, path: dots };
  }, [text]);
  return (
    <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label="휴대폰으로 찍는 QR" data-testid="qr-receive-code" data-url={text} shapeRendering="crispEdges" className="h-full w-full">
      <path d={path} fill="#000" />
    </svg>
  );
}
