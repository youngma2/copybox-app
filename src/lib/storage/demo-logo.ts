/**
 * 데모 — 매장 PC 대신 '견본' 글자가 박힌 도형을 돌려줍니다. 진짜 AI 그림으로 보이면 안 되므로 글자를 빼지 마세요.
 * 시험용: localStorage 'copybox.demo.logo-ai' 에 off · failed 를 넣으면 PC가 꺼지거나 실패한 것처럼 됩니다.
 */
import type { LogoPictureJob, LogoPictureRequest } from './types';

const jobs = new Map<string, { readyAt: number; round: number; status: 'done' | 'failed' }>();
const SIZE = 1024;
const COLORS = [
  ['#8A4B1F', '#F1C98B'],
  ['#0F1B45', '#D9992B'],
  ['#0B4F5C', '#A9DDF5'],
];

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
  ctx.fillStyle = main;
  ctx.font = '800 170px "Pretendard Variable", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('견본', SIZE / 2, SIZE / 2 + 6);
  return canvas.toDataURL('image/png');
}

export async function requestDemoLogo({ round }: LogoPictureRequest): Promise<LogoPictureJob> {
  const mode = localStorage.getItem('copybox.demo.logo-ai');
  if (mode === 'off') return { id: '', status: 'off', images: [] };
  const id = crypto.randomUUID();
  jobs.set(id, { readyAt: Date.now() + 3_000, round, status: mode === 'failed' ? 'failed' : 'done' });
  return { id, status: 'waiting', images: [] };
}

export async function getDemoLogo(id: string): Promise<LogoPictureJob> {
  const job = jobs.get(id);
  if (!job) return { id, status: 'failed', images: [] };
  if (Date.now() < job.readyAt) return { id, status: 'waiting', images: [] };
  const images = job.status === 'done' ? COLORS.map((color, index) => picture((job.round - 1) * 3 + index, color)) : [];
  return { id, status: job.status, images, sample: true };
}
