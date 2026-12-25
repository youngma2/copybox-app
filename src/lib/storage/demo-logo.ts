/**
 * 데모 — 매장 PC 대신 AI 없이 만든 '견본' 보정을 돌려줍니다. 화면에는 견본이라고 적습니다.
 * 시험용: localStorage 'copybox.demo.logo-ai' 에 off · failed 를 넣으면 PC가 꺼지거나 실패한 것처럼, changed 는 보정한 로고의 모양이 달라진 것처럼 됩니다.
 * 글줄 목록(JSON)을 넣으면 매장 PC가 그 글줄을 찾은 것처럼 됩니다. broken 인 글줄은 AI가 글자를 바꿔 그린 것처럼 뒤집습니다.
 */
import type { LogoEnhanceJob, LogoTextLine } from './types';

type DemoLine = LogoTextLine & { broken?: boolean };

const enhances = new Map<string, { readyAt: number; status: 'done' | 'failed' } & Pick<LogoEnhanceJob, 'image' | 'clean' | 'lines'>>();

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

/** 글줄 자리를 둘레 색으로 덮거나(clean) 좌우를 뒤집습니다(broken) */
async function changedAt(image: string, lines: DemoLine[], how: 'clean' | 'broken'): Promise<string> {
  const picture = await createImageBitmap(await (await fetch(image)).blob());
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [picture.width, picture.height];
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return image;
  ctx.drawImage(picture, 0, 0);
  for (const line of lines) {
    const pad = Math.round(line.h * canvas.height * 0.3);
    const [x, y] = [Math.max(0, Math.round(line.x * canvas.width) - pad), Math.max(0, Math.round(line.y * canvas.height) - pad)];
    const [w, h] = [Math.round(line.w * canvas.width) + pad * 2, Math.round(line.h * canvas.height) + pad * 2];
    if (how === 'clean') {
      const [red, green, blue, alpha] = ctx.getImageData(x, y, 1, 1).data;
      ctx.clearRect(x, y, w, h);
      ctx.fillStyle = `rgba(${red}, ${green}, ${blue}, ${alpha / 255})`;
      ctx.fillRect(x, y, w, h);
    } else if (line.broken) {
      ctx.save();
      ctx.clearRect(x, y, w, h);
      ctx.translate(x * 2 + w, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(picture, x, y, w, h, x, y, w, h);
      ctx.restore();
    }
  }
  return canvas.toDataURL('image/png');
}

/** 견본 — 로고 아래쪽의 낮고 긴 줄을 작은 글로 봅니다. 읽지는 못하므로 손님이 눌러 입력합니다 */
async function guessLines(logo: Blob): Promise<DemoLine[]> {
  const picture = await createImageBitmap(logo);
  const canvas = document.createElement('canvas');
  const { width, height } = picture;
  [canvas.width, canvas.height] = [width, height];
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [];
  ctx.drawImage(picture, 0, 0);
  const { data } = ctx.getImageData(0, 0, width, height);
  const inked = (x: number, y: number) => [0, 1, 2, 3].some((channel) => Math.abs(data[(y * width + x) * 4 + channel] - data[channel]) > 60);
  const rows = Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => x).filter((x) => inked(x, y)));
  let bottom = height - 1;
  while (bottom > 0 && !rows[bottom].length) bottom -= 1;
  let top = bottom;
  while (top > 0 && rows[top - 1].length) top -= 1;
  const across = rows.slice(top, bottom + 1).flat();
  const [left, right] = across.reduce(([low, high], x) => [Math.min(low, x), Math.max(high, x)], [width, 0]);
  const [w, h] = [right - left + 1, bottom - top + 1];
  if (top === 0 || h < 5 || h > height * 0.25 || w < h * 3) return [];
  // 글씨 색은 바탕과 가장 다른 점의 색
  let [color, far] = ['#000000', -1];
  for (let y = top; y <= bottom; y += 1) {
    for (const x of rows[y]) {
      const at = (y * width + x) * 4;
      const gap = [0, 1, 2, 3].reduce((sum, channel) => sum + Math.abs(data[at + channel] - data[channel]), 0);
      if (gap > far) [far, color] = [gap, `#${[0, 1, 2].map((channel) => data[at + channel].toString(16).padStart(2, '0')).join('')}`];
    }
  }
  return [{ x: left / width, y: top / height, w: w / width, h: h / height, color, text: '', clear: false, canType: true }];
}

export async function requestDemoEnhance(logo: Blob): Promise<LogoEnhanceJob> {
  const mode = localStorage.getItem('copybox.demo.logo-ai');
  if (mode === 'off') return { id: '', status: 'off' };
  const id = crypto.randomUUID();
  const image = await enlarged(logo, mode);
  const given: DemoLine[] | null = mode?.startsWith('[') ? JSON.parse(mode) : null;
  const lines = mode === 'changed' ? [] : (given ?? (await guessLines(logo)));
  enhances.set(id, {
    readyAt: Date.now() + 2_500,
    status: mode === 'failed' ? 'failed' : 'done',
    image: await changedAt(image, lines, 'broken'),
    clean: await changedAt(image, lines, 'clean'),
    lines,
  });
  return { id, status: 'waiting' };
}

export async function getDemoEnhance(id: string): Promise<LogoEnhanceJob> {
  const job = enhances.get(id);
  if (!job) return { id, status: 'failed' };
  if (Date.now() < job.readyAt) return { id, status: 'waiting' };
  if (job.status === 'failed') return { id, status: 'failed' };
  return { id, status: 'done', image: job.image, clean: job.clean, lines: job.lines, sample: true };
}
