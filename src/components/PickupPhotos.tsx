import { useRef, useState } from 'react';
import { fileToDataUrl } from '../lib/image';
import { PHOTO_POLICY, PICKUP_PHOTO_GUIDE } from '../config/store';
import { formatOrderDate } from '../lib/order';
import type { PickupPhoto } from '../lib/storage/types';
import { IconClose, IconPlus } from './Icons';

interface PickupPhotosProps {
  photos: PickupPhoto[];
  editable: boolean;
  onAdd?: (dataUrl: string) => Promise<void>;
  onRemove?: (photoId: string) => Promise<void>;
  /** 손님이 [받았어요]를 누른 시각 */
  confirmedAt?: string | null;
  /** 손님 화면 — [받았어요] */
  onConfirm?: () => Promise<void>;
}

/**
 * 방문 수령 사진 — 사장님이 건네드린 물건 사진을 최대 2장 올리고(업로드/삭제),
 * 손님은 내 주문 이력에서 사진을 보고 [받았어요]를 누릅니다(누른 시각이 주문에 남음).
 */
export default function PickupPhotos({ photos, editable, onAdd, onRemove, confirmedAt, onConfirm }: PickupPhotosProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const full = photos.length >= 2;

  async function handleFile(file: File | null) {
    if (!file || !onAdd) return;
    setError(null);
    setBusy(true);
    try {
      const dataUrl = await fileToDataUrl(file);
      await onAdd(dataUrl);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '사진을 올리지 못했어요.');
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function confirm() {
    if (!onConfirm) return;
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '받았어요를 저장하지 못했어요.');
    } finally {
      setBusy(false);
    }
  }

  async function remove(photoId: string) {
    if (!onRemove) return;
    setBusy(true);
    setError(null);
    try {
      await onRemove(photoId);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '사진을 삭제하지 못했어요.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-lg bg-ink-50/70 px-3 py-2" data-testid="pickup-photos">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-semibold text-ink-400">방문 수령 사진</p>
        <span className="num text-[10px] text-ink-400">{photos.length}/2</span>
      </div>

      {photos.length === 0 ? (
        <p className="mt-1 text-[11px] text-ink-500">
          {editable
            ? '손님께 건네드릴 때 그 물건 사진을 최대 2장까지 올려 주세요. 손님이 사진을 보고 [받았어요]를 누르면 시각이 남아요.'
            : '매장에서 물건을 건네드릴 때 사장님이 사진을 올려요. 사진을 보고 받은 물건이 맞으면 [받았어요]를 눌러 주세요.'}
        </p>
      ) : (
        <div className="mt-1.5 flex flex-wrap gap-2">
          {photos.map((photo) => (
            <span key={photo.id} className="relative inline-block">
              <img
                src={photo.photoUrl}
                alt="방문 수령 사진"
                data-testid="pickup-photo"
                className="h-16 w-16 rounded-lg border border-ink-200 bg-white object-cover"
              />
              {editable && onRemove && (
                <button
                  type="button"
                  onClick={() => void remove(photo.id)}
                  aria-label="방문 수령 사진 삭제"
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

      {editable && !full && (
        <>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="sr-only"
            data-testid="pickup-photo-input"
            onChange={(event) => void handleFile(event.target.files?.[0] ?? null)}
          />
          <button
            type="button"
            data-testid="pickup-photo-add"
            disabled={busy}
            onClick={() => fileRef.current?.click()}
            className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-ink-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-ink-700 disabled:opacity-50"
          >
            <IconPlus className="h-3.5 w-3.5" />
            {busy ? '올리는 중…' : '사진 올리기'}
          </button>
        </>
      )}
      {confirmedAt ? (
        <p className="num mt-1.5 text-[11px] font-semibold text-mint" data-testid="pickup-confirmed">
          ✓ 손님이 받았어요 · {formatOrderDate(confirmedAt)}
        </p>
      ) : (
        editable &&
        photos.length > 0 && <p className="mt-1.5 text-[10px] text-ink-400" data-testid="pickup-waiting">손님 [받았어요] 기다리는 중</p>
      )}
      {!editable && onConfirm && !confirmedAt && photos.length > 0 && (
        <button
          type="button"
          data-testid="pickup-confirm"
          disabled={busy}
          onClick={() => void confirm()}
          className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-[12px] font-bold text-white disabled:opacity-50"
        >
          {busy ? '저장 중…' : '받았어요'}
        </button>
      )}
      {editable && !full && <p className="mt-1 text-[10px] font-medium text-amber-700" data-testid="pickup-photo-guide">{PICKUP_PHOTO_GUIDE}</p>}
      {editable && full && <p className="mt-1.5 text-[10px] text-ink-400">2장이 모두 올라갔어요. 바꾸려면 기존 사진을 삭제해 주세요.</p>}
      {error && <p className="mt-1 text-[10px] font-medium text-rose-600">{error}</p>}
      {editable && <p className="mt-1 text-[9px] leading-relaxed text-ink-400">{PHOTO_POLICY}</p>}
    </div>
  );
}
