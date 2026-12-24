/**
 * 명함 로고·명함 사진을 시안에 쓸 수 있게 손님 기기 안에서 다듬습니다.
 * 시안 PC는 5MB 이하 PNG·JPG만 받으므로(worker/src/pc-format.ts LOGO_MAX_BYTES), 크거나 다른 형식이면 줄이거나 바꿉니다.
 */
import { AI_PROOF } from '../config/ai-proof';
import { fileSize } from './format';

export const CARD_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
/** 줄일 때 긴 쪽 픽셀 — 명함 긴 쪽 90mm를 600dpi로 인쇄하고도 남는 크기 */
const MAX_EDGE = 2400;

const extensionOf = (file: File) => file.name.split('.').pop()?.toLowerCase() ?? '';
const isHeic = (file: File) => /hei[cf]/.test(file.type) || ['heic', 'heif'].includes(extensionOf(file));

/** 매장에서 직접 확인하는 원본 디자인 파일 — 손대지 않습니다 */
function isArtwork(file: File): boolean {
  return ['pdf', 'ai', 'eps', 'svg'].includes(extensionOf(file)) || /pdf|postscript|svg|illustrator/.test(file.type);
}

function toBlob(canvas: HTMLCanvasElement, type: string): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, 0.92));
}

function hasTransparency(context: CanvasRenderingContext2D, width: number, height: number): boolean {
  const { data } = context.getImageData(0, 0, width, height);
  for (let index = 3; index < data.length; index += 4) if (data[index] < 250) return true;
  return false;
}

export async function prepareCardImage(file: File): Promise<File> {
  if (isArtwork(file)) {
    if (file.size > AI_PROOF.attachMaxBytes) throw new Error(`이 파일은 ${fileSize(file.size)}예요. ${fileSize(AI_PROOF.attachMaxBytes)}까지 올릴 수 있어요.`);
    return file;
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode().catch(() => {
      throw new Error(
        isHeic(file)
          ? '아이폰 사진 형식(HEIC)이라 여기서 열 수 없어요. JPG로 저장해서 다시 골라 주세요.'
          : '이 파일은 그림으로 열 수 없어요. JPG나 PNG로 저장해서 다시 골라 주세요.',
      );
    });
    if (/^image\/(png|jpeg)$/.test(file.type) && file.size <= CARD_IMAGE_MAX_BYTES) return file;

    let edge = Math.min(MAX_EDGE, Math.max(image.naturalWidth, image.naturalHeight));
    // 사진처럼 복잡한 투명 PNG는 한 번에 5MB 아래로 안 내려갈 수 있어 조금씩 더 줄입니다.
    for (let attempt = 0; attempt < 5; attempt += 1, edge *= 0.75) {
      const scale = edge / Math.max(image.naturalWidth, image.naturalHeight);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext('2d');
      if (!context) break;
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const type = hasTransparency(context, canvas.width, canvas.height) ? 'image/png' : 'image/jpeg';
      const blob = await toBlob(canvas, type);
      if (blob && blob.size <= CARD_IMAGE_MAX_BYTES) {
        const name = file.name.replace(/\.[^.]*$/, '') || 'image';
        return new File([blob], `${name}.${type === 'image/png' ? 'png' : 'jpg'}`, { type });
      }
    }
    throw new Error('그림이 너무 커서 줄이지 못했어요. 더 작은 파일로 골라 주세요.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
