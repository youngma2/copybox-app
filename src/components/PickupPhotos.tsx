import { useRef, useState } from 'react';
import { isTouchDevice } from '../lib/device';
import { fileToDataUrl } from '../lib/image';
import { PHOTO_POLICY, PICKUP_PHOTO_GUIDE, PICKUP_PHOTO_MAX } from '../config/store';
import { formatOrderDate } from '../lib/order';
import type { Order } from '../lib/storage/types';
import { IconClose, IconPlus } from './Icons';

interface PickupPhotosProps {
  order: Pick<Order, 'pickup' | 'status' | 'pickupPhotos' | 'pickupPhotoAt' | 'pickupConfirmedAt'>;
  editable: boolean;
  onAdd?: (dataUrls: string[]) => Promise<void>;
  onRemove?: (photoId: string) => Promise<void>;
  /** 손님 화면 — [받았어요] */
  onConfirm?: () => Promise<void>;
}

/**
 * 완성 사진 — 사장님이 다 만든 물건 사진을 올리고(찍기·고르기·삭제),
 * 손님은 내 주문 이력에서 사진을 보고 받은 뒤 [받았어요]를 누릅니다. 올린 시각과 누른 시각이 주문에 남습니다.
 */
export default function PickupPhotos({ order, editable, onAdd, onRemove, onConfirm }: PickupPhotosProps) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const albumRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const photos = order.pickupPhotos;
  const left = PICKUP_PHOTO_MAX - photos.length;
  const isStore = order.pickup === 'store';
  // 택배는 부친 뒤에만 받을 수 있습니다 (DB copybox_confirm_pickup() 과 같은 규칙).
  const canConfirm = photos.length > 0 && (isStore || order.status === 'shipped' || order.status === 'delivered');

  async function run(job: () => Promise<void>, fallback: string) {
    setBusy(true);
    setError(null);
    try {
      await job();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : fallback);
    } finally {
      setBusy(false);
    }
  }

  async function handleFiles(input: HTMLInputElement) {
    const files = Array.from(input.files ?? []);
    if (files.length === 0 || !onAdd) return;
    await run(async () => {
      if (files.length > left) throw new Error(`사진은 ${PICKUP_PHOTO_MAX}장까지예요. ${left}장 더 고를 수 있어요.`);
      await onAdd(await Promise.all(files.map((file) => fileToDataUrl(file))));
    }, '사진을 올리지 못했어요.');
    input.value = '';
  }

  return (
    <div className="rounded-lg bg-ink-50/70 px-3 py-2" data-testid="pickup-photos">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-semibold text-ink-400">완성 사진</p>
        {editable && (
          <span className="num text-[10px] text-ink-400">
            {photos.length}/{PICKUP_PHOTO_MAX}
          </span>
        )}
      </div>

      {photos.length === 0 ? (
        <p className="mt-1 text-[11px] text-ink-600">
          {editable
            ? `다 만든 물건 사진을 ${PICKUP_PHOTO_MAX}장까지 올려 주세요. 손님이 내 주문 이력에서 보고, 받은 뒤 [받았어요]를 누르면 시각이 남아요.`
            : `다 되면 사장님이 사진을 올려요.${isStore ? ' 캐비닛에서 찾으신 뒤' : ' 받으신 뒤'} 사진과 맞으면 [받았어요]를 눌러 주세요.`}
        </p>
      ) : (
        <div className="mt-1.5 flex flex-wrap gap-2">
          {photos.map((photo) => (
            <span key={photo.id} className="relative inline-block">
              <img
                src={photo.photoUrl}
                alt="완성 사진"
                data-testid="pickup-photo"
                className={`rounded-lg border border-ink-200 bg-white object-cover ${editable ? 'h-16 w-16' : 'h-28 w-28'}`}
              />
              {editable && onRemove && (
                <button
                  type="button"
                  onClick={() => void run(() => onRemove(photo.id), '사진을 삭제하지 못했어요.')}
                  aria-label="완성 사진 삭제"
                  disabled={busy}
                  className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-ink-900 text-white disabled:opacity-50"
                >
                  <IconClose className="h-3 w-3" />
                </button>
              )}
            </span>
          ))}
        </div>
      )}

      {editable && left > 0 && (
        <>
          <input
            ref={cameraRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            data-testid="pickup-photo-camera"
            onChange={(event) => void handleFiles(event.currentTarget)}
          />
          <input
            ref={albumRef}
            type="file"
            accept="image/*"
            multiple
            className="sr-only"
            data-testid="pickup-photo-input"
            onChange={(event) => void handleFiles(event.currentTarget)}
          />
          <div className="mt-2 flex gap-2">
            {(isTouchDevice()
              ? ([
                  ['pickup-photo-shoot', '사진 찍기', cameraRef],
                  ['pickup-photo-add', '사진 고르기', albumRef],
                ] as const)
              : ([['pickup-photo-add', '내 컴퓨터에서 사진 고르기', albumRef]] as const)
            ).map(([id, label, ref]) => (
              <button
                key={id}
                type="button"
                data-testid={id}
                disabled={busy}
                onClick={() => ref.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-ink-200 bg-white px-3 py-2 text-[12px] font-semibold text-ink-800 disabled:opacity-50"
              >
                <IconPlus className="h-3.5 w-3.5" />
                {busy ? '올리는 중…' : label}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[11px] text-amber-700" data-testid="pickup-photo-guide">
            {PICKUP_PHOTO_GUIDE}
          </p>
        </>
      )}
      {order.pickupPhotoAt && (
        <p className="num mt-1.5 text-[11px] text-ink-600" data-testid="pickup-photo-at">
          사진 올린 시각 · {formatOrderDate(order.pickupPhotoAt)}
        </p>
      )}
      {order.pickupConfirmedAt ? (
        <p className="num mt-1 text-[11px] font-semibold text-mint" data-testid="pickup-confirmed">
          ✓ 손님이 받았어요 · {formatOrderDate(order.pickupConfirmedAt)}
        </p>
      ) : (
        editable &&
        photos.length > 0 && (
          <p className="mt-1 text-[11px] text-ink-400" data-testid="pickup-waiting">
            손님 [받았어요] 기다리는 중
          </p>
        )
      )}
      {!editable && onConfirm && !order.pickupConfirmedAt && canConfirm && (
        <button
          type="button"
          data-testid="pickup-confirm"
          disabled={busy}
          onClick={() => void run(onConfirm, '받았어요를 저장하지 못했어요.')}
          className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-2 text-[12px] font-bold text-white disabled:opacity-50"
        >
          {busy ? '저장 중…' : '받았어요'}
        </button>
      )}
      {error && <p className="mt-1 text-[11px] font-medium text-rose-600">{error}</p>}
      {editable && <p className="mt-1 text-[10px] leading-relaxed text-ink-400">{PHOTO_POLICY}</p>}
    </div>
  );
}
