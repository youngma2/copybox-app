import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PHONE_GIVE } from '../config/qr-drop';
import { isTouchDevice } from '../lib/device';
import { closeDrop, DropError, openGive, pollDrop, type DropBox } from '../lib/qr-drop';
import type { Order } from '../lib/storage/types';
import { IconClose } from './Icons';
import PhotoSave from './PhotoSave';
import { QrPicture } from './QrReceive';

/** 내 주문 — 후기를 남긴 손님에게 주는 명함 사진. 누를 때만 만들고, 휴대폰은 바로 저장, PC는 QR로 휴대폰에 옮깁니다. */
export default function PhotoCard({ order }: { order: Order }) {
  const [open, setOpen] = useState(false);
  return (
    <div data-testid={`photo-card-${order.orderNumber}`} className="rounded-xl border border-brand-200 bg-brand-50 px-4 py-4">
      <p className="text-[15px] font-extrabold text-ink-900">후기 고마워요. 사진 명함을 드려요</p>
      <p className="mt-1 text-[13px] leading-relaxed text-ink-600">명함을 사진으로 만들어 휴대폰에 저장할 수 있어요.</p>
      <button type="button" data-testid={`photo-card-open-${order.orderNumber}`} onClick={() => setOpen(true)} className="btn-primary mt-3 w-full !py-3">
        사진 명함 만들기
      </button>
      {open && <PhotoCardDialog order={order} onClose={() => setOpen(false)} />}
    </div>
  );
}

type Step = { name: 'making' } | { name: 'preparing' } | { name: 'failed'; message: string } | { name: 'done'; files: File[] };

function PhotoCardDialog({ order, onClose }: { order: Order; onClose: () => void }) {
  const [step, setStep] = useState<Step>({ name: 'making' });
  const [round, setRound] = useState(0);
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  // 주문 목록이 새로 와도 만들던 사진을 다시 만들지 않습니다.
  const target = useRef(order);

  useEffect(() => {
    const stop = new AbortController();
    setStep({ name: 'making' });
    import('../lib/photo-card')
      .then(({ makePhotoCards }) => makePhotoCards(target.current, stop.signal, () => !stop.signal.aborted && setStep({ name: 'preparing' })))
      .then((files) => {
        if (!stop.signal.aborted) setStep({ name: 'done', files });
      })
      .catch((error: unknown) => {
        if (!stop.signal.aborted) setStep({ name: 'failed', message: error instanceof Error && error.message ? error.message : '사진을 만들지 못했어요.' });
      });
    return () => stop.abort();
  }, [round]);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const leave = () => close.current();
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && leave();
    panel.current?.focus();
    document.addEventListener('keydown', onKey);
    window.addEventListener('popstate', leave);
    return () => {
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('popstate', leave);
      before?.focus?.();
    };
  }, []);

  return createPortal(
    <div className="fixed inset-0 z-[56] grid items-end sm:place-items-center sm:p-4" role="presentation">
      <div className="absolute inset-0 bg-ink-900/50" onClick={onClose} />
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="photo-card-title"
        data-testid="photo-card"
        className="relative max-h-full w-full overflow-y-auto rounded-t-3xl bg-white px-5 pb-7 pt-5 shadow-2xl outline-none sm:max-w-[440px] sm:rounded-3xl"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 id="photo-card-title" className="text-[20px] font-extrabold tracking-tight text-ink-900">
            {step.name === 'done' ? '사진 명함이 됐어요' : '사진 명함'}
          </h2>
          <button type="button" onClick={onClose} aria-label="닫기" data-testid="photo-card-close" className="-mr-2 grid h-11 w-11 place-items-center rounded-full text-ink-600 hover:bg-ink-50">
            <IconClose className="h-5 w-5" />
          </button>
        </div>

        {step.name === 'done' ? (
          <>
            {!isTouchDevice() && <QrGive files={step.files} />}
            <PhotoSave files={step.files} />
            <p className="mt-3 text-[13px] leading-relaxed text-ink-600">받은 사람에게 남은 사진은 되돌릴 수 없으니, 보내기 전에 연락처를 확인해 주세요. 화면 색은 인쇄한 색과 조금 다를 수 있어요.</p>
          </>
        ) : step.name === 'failed' ? (
          <div className="py-6 text-center">
            <p role="alert" className="text-[14px] leading-relaxed text-ink-800">
              {step.message}
            </p>
            <button type="button" onClick={() => setRound((value) => value + 1)} className="mt-4 rounded-xl border border-ink-200 bg-white px-5 py-3 text-[14px] font-bold text-ink-900">
              다시 만들기
            </button>
          </div>
        ) : (
          <p role="status" className="py-12 text-center text-[14px] text-ink-600">
            {step.name === 'preparing' ? '보관해 둔 파일을 꺼내고 있어요. 1~2분 걸려요.' : '사진을 만들고 있어요.'}
          </p>
        )}
      </div>
    </div>,
    document.body,
  );
}

const POLL_MS = 3000;

type Give = { name: 'opening' } | { name: 'ready'; box: DropBox; opened: boolean } | { name: 'over'; message: string };

/** PC — 만든 사진을 잠깐 올려 두고 QR을 보여 줍니다. 창이 사라지면 서버에서 바로 지웁니다. */
function QrGive({ files }: { files: File[] }) {
  const [give, setGive] = useState<Give>({ name: 'opening' });
  const [round, setRound] = useState(0);

  useEffect(() => {
    let alive = true;
    let timer = 0;
    let box: DropBox | null = null;
    setGive({ name: 'opening' });

    async function watch(current: DropBox) {
      try {
        const news = await pollDrop(current);
        if (!alive) return;
        if (!news.live) return setGive({ name: 'over', message: 'QR 시간이 지났어요.' });
        setGive({ name: 'ready', box: current, opened: news.opened });
      } catch (error) {
        if (alive && error instanceof DropError && error.status === 410) return setGive({ name: 'over', message: 'QR 시간이 지났어요.' });
        // 잠깐 끊긴 것은 다음 번에 다시 물어봅니다.
      }
      if (alive) timer = window.setTimeout(() => void watch(current), POLL_MS);
    }

    openGive(files).then(
      (next) => {
        if (!alive) return void closeDrop(next);
        box = next;
        setGive({ name: 'ready', box: next, opened: false });
        if (!next.demo) timer = window.setTimeout(() => void watch(next), POLL_MS);
      },
      () => alive && setGive({ name: 'over', message: 'QR을 만들지 못했어요.' }),
    );
    return () => {
      alive = false;
      window.clearTimeout(timer);
      if (box) void closeDrop(box);
    };
  }, [files, round]);

  return (
    <div className="mt-3 text-center">
      <p className="text-[15px] text-ink-700">휴대폰 카메라로 찍으면 사진을 받을 수 있어요.</p>
      <div className="mx-auto mt-3 grid aspect-square w-[200px] place-items-center rounded-2xl border border-ink-200 bg-white p-3">
        {give.name === 'ready' ? (
          <QrPicture text={give.box.url} />
        ) : give.name === 'over' ? (
          <div>
            <p role="alert" data-testid="photo-card-qr-over" className="text-[14px] font-bold leading-relaxed text-ink-900">
              {give.message}
            </p>
            <button type="button" data-testid="photo-card-qr-again" onClick={() => setRound((value) => value + 1)} className="btn-primary mt-3 !px-4 !py-2.5">
              새 QR 열기
            </button>
          </div>
        ) : (
          <span className="h-8 w-8 animate-spin-slow rounded-full border-[3px] border-brand-100 border-t-brand-600" />
        )}
      </div>
      <p role="status" data-testid="photo-card-qr-step" className="mb-4 mt-2 min-h-[20px] text-[13px] text-ink-600">
        {give.name === 'ready' && (give.opened ? <strong className="text-brand-700">휴대폰에서 열었어요. 휴대폰에서 저장해 주세요.</strong> : `${PHONE_GIVE.minutes}분 동안 쓸 수 있어요. 이 창을 닫으면 QR도 닫혀요.`)}
      </p>
    </div>
  );
}
