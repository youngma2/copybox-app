/**
 * 데모 — 매장 PC 대신 AI 없이 만든 '견본' 보정을 돌려줍니다. 화면에는 견본이라고 적습니다.
 * 시험용: localStorage 'copybox.demo.logo-ai' 에 off · failed 를 넣으면 PC가 꺼지거나 실패한 것처럼, changed 는 보정한 로고의 모양이 달라진 것처럼 됩니다.
 */
import type { LogoEnhanceJob } from './types';

const enhances = new Map<string, { readyAt: number; image: string; status: 'done' | 'failed' }>();

/** 견본 보정 — AI 없이 4배로 늘리고 가장자리만 세웁니다. mode 'changed' 는 모양이 바뀐 답을 흉내 냅니다(시험용). */
async function enlarged(logo: Blob, mode: string | null): Promise<string> {
  const picture = await createImageBitmap(logo);
  const canvas = document.createElement('canvas');
  const scale = Math.min(4, 2400 / Math.max(picture.width, picture.height));
  canvas.width = Math.round(picture.width * scale);
  canvas.height = Math.round(picture.height * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return '';
  ctx.imageSmoothingQuality = 'high';
  if (mode === 'changed') {
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(picture, 0, 0, canvas.width, canvas.height);
  if (mode === 'changed') return canvas.toDataURL('image/png');
  const sharp = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const source = new Uint8ClampedArray(sharp.data);
  const [w, reach] = [canvas.width, Math.max(1, Math.round(scale))];
  for (let y = reach; y < canvas.height - reach; y += 1) {
    for (let x = reach; x < w - reach; x += 1) {
      const at = (y * w + x) * 4;
      for (let channel = at; channel < at + 4; channel += 1) {
        const around = [source[channel - reach * 4], source[channel + reach * 4], source[channel - reach * w * 4], source[channel + reach * w * 4]];
        const next = source[channel] * 5 - around.reduce((sum, value) => sum + value, 0);
        // 둘레의 가장 밝은·어두운 값을 넘지 않게 해 테두리에 헛띠가 안 생기게
        sharp.data[channel] = Math.min(Math.max(...around, source[channel]), Math.max(Math.min(...around, source[channel]), next));
      }
    }
  }
  ctx.putImageData(sharp, 0, 0);
  return canvas.toDataURL('image/png');
}

export async function requestDemoEnhance(logo: Blob): Promise<LogoEnhanceJob> {
  const mode = localStorage.getItem('copybox.demo.logo-ai');
  if (mode === 'off') return { id: '', status: 'off' };
  const id = crypto.randomUUID();
  enhances.set(id, { readyAt: Date.now() + 2_500, image: await enlarged(logo, mode), status: mode === 'failed' ? 'failed' : 'done' });
  return { id, status: 'waiting' };
}

export async function getDemoEnhance(id: string): Promise<LogoEnhanceJob> {
  const job = enhances.get(id);
  if (!job) return { id, status: 'failed' };
  if (Date.now() < job.readyAt) return { id, status: 'waiting' };
  return { id, status: job.status, image: job.status === 'done' ? job.image : undefined, sample: true };
}
