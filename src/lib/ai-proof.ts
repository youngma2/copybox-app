/**
 * AI 시안 — 화면·데모 공용 도우미
 *
 * PC와 주고받는 작업 형식은 docs/ai-proof-pc-api.md 에 적혀 있고,
 * 운영에서는 Worker(worker/src/pc.ts)가 같은 모양을 만듭니다.
 */

import { AI_PROOF, EXTRA_CONTACT_LABEL } from '../config/ai-proof';
import { cardSizeOption } from '../config/business-card';
import type { AiProofJob, CardProofLog, Order } from './storage/types';

export function isAiOrder(order: Pick<Order, 'product' | 'cardInfo'>): boolean {
  return order.product === 'card' && order.cardInfo?.proofSource === 'ai';
}

export function aiCreditsLeft(order: Pick<Order, 'aiCreditsUsed'>): number {
  return Math.max(0, AI_PROOF.credits - order.aiCreditsUsed);
}

/** 최신 버전의 AI 시안 여러 장 (1번, 2번 …) */
export function latestVariants(logs: CardProofLog[]): CardProofLog[] {
  const proofs = logs.filter((log) => log.kind === 'proof');
  const version = proofs.reduce((max, log) => Math.max(max, log.version ?? 0), 0);
  return proofs
    .filter((log) => (log.version ?? 0) === version)
    .sort((a, b) => (a.variant ?? 0) - (b.variant ?? 0));
}

/** 고른 용지와 안 맞아 손님이 다시 골라야 하면 그 기록(version·variant = 못 쓰는 시안). 다시 받거나 확정하면 null */
export function paperRepick(order: Pick<Order, 'proofStatus'>, logs: CardProofLog[]): CardProofLog | null {
  if (order.proofStatus !== 'requested') return null;
  const last = logs.filter((log) => ['repick', 'revision', 'confirm', 'approve'].includes(log.kind)).pop();
  return last?.kind === 'repick' ? last : null;
}

/** 용지와 안 맞아 확정이 풀린 시안인지 — 다시 고르지 못하게 */
export function isPaperMismatch(logs: CardProofLog[], proof: CardProofLog): boolean {
  return logs.some((log) => log.kind === 'repick' && log.version === proof.version && (log.variant ?? 1) === (proof.variant ?? 1));
}

/** 진행 중인(대기·작업 중) PC 작업 */
export function pendingJob(jobs: AiProofJob[]): AiProofJob | null {
  return [...jobs].reverse().find((job) => job.status === 'queued' || job.status === 'claimed') ?? null;
}

export function pcOnline(lastSeenAt: string | null, now = Date.now()): boolean {
  if (!lastSeenAt) return false;
  return now - new Date(lastSeenAt).getTime() < AI_PROOF.pcOfflineAfterMinutes * 60 * 1000;
}

function escapeXml(value: string): string {
  return value.replace(/[<>&'"]/g, (char) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[char] ?? char);
}

const DEMO_PALETTES: [string, string, string][] = [
  ['#e8f0ff', '#7aa2f7', '#1e3a8a'],
  ['#fff4e6', '#f6ad55', '#7c2d12'],
  ['#ecfdf5', '#6ee7b7', '#065f46'],
  ['#f5f3ff', '#c4b5fd', '#4c1d95'],
];

/**
 * 데모 — 가짜 PC가 만드는 흐린 시안 그림 (실제 PC 결과가 아닌 화면 확인용).
 * 실제로는 매장 PC가 배경·글자를 얹은 시안을 낮은 해상도로 보냅니다(워터마크 없음).
 */
export function buildDemoPreviewSvg(order: Pick<Order, 'cardInfo' | 'cardSize'>, version: number, variant: number, clean = false): string {
  const size = cardSizeOption(order.cardSize);
  const width = 520;
  const height = Math.round((width * size.heightMm) / size.widthMm);
  const [bg, accent, ink] = DEMO_PALETTES[(variant - 1 + version - 1) % DEMO_PALETTES.length];
  const info = order.cardInfo;
  const name = escapeXml(info?.name || '이름');
  const sub = escapeXml([info?.title, info?.company].filter(Boolean).join(' · ') || '직함 · 회사');
  const lines = [info?.phone, info?.email, ...(info?.extraContacts ?? []).map((row) => `${EXTRA_CONTACT_LABEL[row.kind]} ${row.value}`)]
    .filter(Boolean)
    .slice(0, 4)
    .map((line, index) => `<text x='40' y='${height - 70 + index * 18}' font-family='sans-serif' font-size='13' fill='${ink}'>${escapeXml(String(line))}</text>`)
    .join('');
  const shape =
    variant % 2 === 0
      ? `<circle cx='${width - 60}' cy='50' r='120' fill='${accent}' opacity='0.55'/>`
      : `<rect x='${width - 170}' y='0' width='170' height='${height}' fill='${accent}' opacity='0.5'/>`;
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${width}' height='${height}' viewBox='0 0 ${width} ${height}'><defs><filter id='b'><feGaussianBlur stdDeviation='1.2'/></filter></defs><g${clean ? '' : " filter='url(#b)'"}><rect width='${width}' height='${height}' fill='${bg}'/>${shape}<text x='40' y='78' font-family='sans-serif' font-size='30' font-weight='700' fill='${ink}'>${name}</text><text x='40' y='106' font-family='sans-serif' font-size='14' fill='${ink}' opacity='0.8'>${sub}</text>${lines}</g>${clean ? '' : `<text x='${width - 12}' y='${height - 10}' text-anchor='end' font-family='sans-serif' font-size='10' fill='${ink}' opacity='0.5'>데모 시안 v${version}-${variant}</text>`}</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
