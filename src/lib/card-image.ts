/**
 * 명함 로고·명함 사진을 시안에 쓸 수 있게 손님 기기 안에서 다듬습니다.
 * 시안 PC는 5MB 이하 PNG·JPG만 받으므로(worker/src/pc-format.ts LOGO_MAX_BYTES), 크거나 다른 형식이면 줄이거나 바꿉니다.
 */
import { AI_PROOF } from '../config/ai-proof';
import { fileSize } from './format';
import { inkBox } from './ink-box';
import type { Enhanced } from './logo-enhance';
import { whiteChoice, type WhiteChoice, type WhitePick } from './logo-white';

export const CARD_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
/** 줄일 때 긴 쪽 픽셀 — 명함 긴 쪽 90mm를 600dpi로 인쇄하고도 남는 크기 */
const MAX_EDGE = 2400;

const extensionOf = (file: File) => file.name.split('.').pop()?.toLowerCase() ?? '';
const isHeic = (file: File) => /hei[cf]/.test(file.type) || ['heic', 'heif'].includes(extensionOf(file));

/** 디자인 파일 — 그림으로 바꿔 쓰고 원본도 같이 보냅니다 (artwork.ts) */
function isArtwork(file: File): boolean {
  return ['pdf', 'ai', 'eps', 'svg'].includes(extensionOf(file)) || /pdf|postscript|svg|illustrator/.test(file.type);
}

export function toBlob(canvas: HTMLCanvasElement, type: string): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, 0.92));
}

export function hasTransparency(context: CanvasRenderingContext2D, width: number, height: number): boolean {
  const { data } = context.getImageData(0, 0, width, height);
  for (let index = 3; index < data.length; index += 4) if (data[index] < 250) return true;
  return false;
}

export type EnhancePick = 'before' | 'after';

/** 시안에 들어가는 그림과, 디자인 파일을 바꿨을 때의 원본 */
export interface CardImage {
  file: File;
  original?: File;
  /** 명함 크기로 인쇄하기에 픽셀이 모자람 */
  blurry?: boolean;
  /** 디자인 파일 속 사진의 실제 긴 쪽 픽셀 (바꾼 그림은 이보다 크게 늘린 것) */
  pixels?: number;
  /** 로고 안쪽에 갇힌 흰색이 있을 때의 두 가지 파일. 손님이 고릅니다 */
  white?: WhiteChoice;
  /** 고른 것. 아직이면 undefined */
  whitePicked?: WhitePick;
  /** 인쇄하기에 작은 로고의 처음 모습. 있으면 보정할지 묻습니다 */
  small?: Pick<CardImage, 'file' | 'white' | 'blurry' | 'pixels'>;
  /** 매장 PC가 보정한 것. 고르기 전에는 쓰지 않습니다 */
  enhanced?: Enhanced & Pick<CardImage, 'white' | 'blurry'>;
  enhancedPicked?: EnhancePick;
}

/** 주문에 같이 보낼 원본 — 디자인 파일이나, 보정하기 전 로고 */
export const sourceOf = ({ original, small, enhancedPicked }: CardImage): File | undefined => original ?? (enhancedPicked === 'after' ? small?.file : undefined);

/** 안쪽 흰색을 비울지 아직 고르지 않은 로고 */
export const whiteMissing = (picture: CardImage | null): boolean => Boolean(picture?.white && !picture.whitePicked);

/** 손님이 올린 로고 — 안쪽에 갇힌 흰색이 있는지도 봅니다 */
export async function prepareLogo(file: File): Promise<CardImage> {
  const picture = await prepareCardImage(file);
  // 흰색을 못 살펴도 로고는 그대로 넣습니다
  const white = await whiteChoice(picture.file, CARD_IMAGE_MAX_BYTES).catch(() => undefined);
  const { file: ready, blurry, pixels } = picture;
  return { ...picture, white, ...(blurry ? { small: { file: ready, white, blurry, pixels } } : {}) };
}

export const needPixels = (AI_PROOF.logoPrintMm / 25.4) * AI_PROOF.logoPrintDpi;

/** 여백을 뺀 그림의 실제 긴 쪽 픽셀 */
function inkPixels(image: HTMLImageElement): number {
  const edge = Math.max(image.naturalWidth, image.naturalHeight);
  const scale = Math.min(1, 800 / edge);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return edge;
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const ink = inkBox(context);
  return ink ? Math.max(ink.width, ink.height) / scale : edge;
}

export async function prepareCardImage(file: File): Promise<CardImage> {
  if (isArtwork(file)) {
    if (file.size > AI_PROOF.attachMaxBytes) throw new Error(`이 파일은 ${fileSize(file.size)}예요. ${fileSize(AI_PROOF.attachMaxBytes)}까지 올릴 수 있어요.`);
    const { artworkToPng } = await import('./artwork');
    const { file: picture, pixels } = await artworkToPng(file, CARD_IMAGE_MAX_BYTES);
    return { file: picture, original: file, pixels, blurry: pixels < needPixels };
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
    const blurry = inkPixels(image) < needPixels;
    if (/^image\/(png|jpeg)$/.test(file.type) && file.size <= CARD_IMAGE_MAX_BYTES) return { file, blurry };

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
        return { file: new File([blob], `${name}.${type === 'image/png' ? 'png' : 'jpg'}`, { type }), blurry };
      }
    }
    throw new Error('그림이 너무 커서 줄이지 못했어요. 더 작은 파일로 골라 주세요.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
