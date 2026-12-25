/**
 * 데모 — 매장 PC 대신 '견본' 글자가 박힌 도형을 돌려줍니다. 진짜 AI 그림으로 보이면 안 되므로 글자를 빼지 마세요.
 * 시험용: localStorage 'copybox.demo.logo-ai' 에 off · failed 를 넣으면 PC가 꺼지거나 실패한 것처럼 됩니다. changed 는 보정한 로고의 모양이 달라진 것처럼 됩니다.
 */
import { autoTone, LOGO_TONES, type LogoPictureOrder } from '../../config/logo-prompts';
import type { LogoEnhanceJob, LogoPictureJob } from './types';

const jobs = new Map<string, { readyAt: number; round: number; colors: string[]; status: 'done' | 'failed' }>();
const SIZE = 1024;

/** 견본 글자가 읽히게 */
const light = (hex: string) => [1, 3, 5].reduce((sum, at) => sum + parseInt(hex.slice(at, at + 2), 16), 0) > 380;

function picture(shape: number, [main, soft]: string[]): string {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, SIZE, SIZE);
  const polygon = (sides: number, r: number, turn = 0) => {
    ctx.beginPath();
    for (let i = 0; i < sides; i += 1) ctx.lineTo(SIZE / 2 + r * Math.cos(turn + (i * 2 * Math.PI) / sides), SIZE / 2 + r * Math.sin(turn + (i * 2 * Math.PI) / sides));
    ctx.closePath();
    ctx.fill();
  };
  const [sides, turn] = [[64, 0], [6, Math.PI / 6], [4, 0], [8, Math.PI / 8], [64, 0], [5, -Math.PI / 2], [6, 0], [4, Math.PI / 4], [3, -Math.PI / 2]][shape % 9];
  ctx.fillStyle = main;
  polygon(sides, 400, turn);
  ctx.fillStyle = soft;
  polygon(sides, 250, turn);
  ctx.fillStyle = light(soft) ? main : '#ffffff';
  ctx.font = '800 170px "Pretendard Variable", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('견본', SIZE / 2, SIZE / 2 + 6);
  return canvas.toDataURL('image/png');
}

export async function requestDemoLogo({ round, tone, mood, trade }: LogoPictureOrder): Promise<LogoPictureJob> {
  const mode = localStorage.getItem('copybox.demo.logo-ai');
  if (mode === 'off') return { id: '', status: 'off', images: [] };
  const id = crypto.randomUUID();
  const colors = LOGO_TONES.find((row) => row.id === (tone === 'auto' ? autoTone(mood, trade) : tone))?.colors ?? [];
  jobs.set(id, { colors, readyAt: Date.now() + 3_000, round, status: mode === 'failed' ? 'failed' : 'done' });
  return { id, status: 'waiting', images: [] };
}

export async function getDemoLogo(id: string): Promise<LogoPictureJob> {
  const job = jobs.get(id);
  if (!job) return { id, status: 'failed', images: [] };
  if (Date.now() < job.readyAt) return { id, status: 'waiting', images: [] };
  const images = job.status === 'done' ? [0, 1, 2].map((index) => picture((job.round - 1) * 3 + index, job.colors)) : [];
  return { id, status: job.status, images, sample: true };
}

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
