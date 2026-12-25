/**
 * QR로 보내기 전에 휴대폰 안에서 파일을 맞춥니다.
 *  - 받는 형식이고 크기도 맞으면 원본 그대로 보냅니다.
 *  - 큰 사진과 PC에서 못 여는 사진(HEIC)만 줄이거나 JPG·PNG로 바꿉니다. 투명한 그림은 PNG로 투명을 지킵니다.
 */
import { hasTransparency, toBlob } from './card-image';
import { fileSize } from './format';
import { extensionOf, TYPES } from './qr-drop';

/** 줄일 때 긴 쪽 — 명함 긴 쪽 90mm는 300dpi로 약 1063px */
const START_EDGE = 3000;
const MIN_EDGE = 1200;
const PHOTOS = ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif', 'gif', 'bmp', 'avif'];

/** 이름에 형식이 없거나 다른 사진(안드로이드 일부 앱)은 형식 정보로 채웁니다. */
function withExtension(file: File): File {
  if (TYPES[extensionOf(file.name)] || PHOTOS.includes(extensionOf(file.name))) return file;
  const ext = Object.keys(TYPES).find((key) => TYPES[key] === file.type);
  return ext ? new File([file], `${file.name || 'file'}.${ext}`, { type: file.type }) : file;
}

export async function preparePhoneFile(picked: File, { exts, maxBytes }: { exts: string[]; maxBytes: number }): Promise<File> {
  const file = withExtension(picked);
  const ext = extensionOf(file.name);
  const allowed = exts.includes(ext);
  if (file.size === 0) throw new Error('빈 파일이에요. 다른 파일을 골라 주세요.');
  if (allowed && file.size <= maxBytes) return file;
  if (!PHOTOS.includes(ext)) {
    const labels = [...new Set(exts.map((row) => ({ jpeg: 'jpg', tiff: 'tif', heif: 'heic' })[row] ?? row))].map((row) => row.toUpperCase());
    throw new Error(
      allowed
        ? `이 파일은 ${fileSize(file.size)}예요. ${fileSize(maxBytes)}까지 보낼 수 있어요. 크기를 줄여 다시 저장하거나 PC에서 직접 넣어 주세요.`
        : `여기에는 넣을 수 없는 파일이에요. ${labels.join('·')} 파일로 보내 주세요.`,
    );
  }

  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    // 사진 방향은 브라우저가 맞춰 그립니다.
    await image.decode().catch(() => {
      throw new Error(['heic', 'heif'].includes(ext) ? '이 휴대폰에서는 HEIC 사진을 바꿀 수 없어요. JPG로 바꿔 보내 주세요.' : '사진을 열지 못했어요. JPG로 바꿔 보내 주세요.');
    });
    const longest = Math.max(image.naturalWidth, image.naturalHeight);
    for (let edge = Math.min(START_EDGE, longest); ; edge = Math.max(MIN_EDGE, edge * 0.8)) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round((image.naturalWidth * edge) / longest));
      canvas.height = Math.max(1, Math.round((image.naturalHeight * edge) / longest));
      const context = canvas.getContext('2d');
      if (!context) break;
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const type = ext !== 'jpg' && ext !== 'jpeg' && hasTransparency(context, canvas.width, canvas.height) ? 'png' : 'jpg';
      const blob = await toBlob(canvas, TYPES[type]);
      if (blob && blob.size <= maxBytes && exts.includes(type)) {
        return new File([blob], `${file.name.replace(/\.[^.]*$/, '')}.${type}`, { type: TYPES[type] });
      }
      if (edge <= MIN_EDGE) break;
    }
    throw new Error('사진이 너무 커서 줄이지 못했어요. 더 작은 사진을 골라 주세요.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
