import { AI_PROOF } from '../config/ai-proof';
import type { ProofProgress } from './proof-progress';
import type { AiProofJob } from './storage/types';

const DRAW_SEC = 6;
const FINISH_SEC = 3;

/** 데모 — 매장 PC가 보낼 진행 상태를 주문한 때부터 지난 시간으로 흉내 냅니다 (이어진 손님 약 1분, 3060 시험값). */
export function demoProgress(job: AiProofJob, now = Date.now()): ProofProgress {
  const count = AI_PROOF.previewCount;
  const steps: Pick<ProofProgress, 'step' | 'n' | 'total'>[] = [{ step: 'received', n: null, total: null }, { step: 'plan', n: null, total: null }];
  const seconds = [3, 20];
  for (const [step, sec] of [['draw', DRAW_SEC], ['finish', FINISH_SEC]] as const) {
    for (let n = 1; n <= count; n += 1) {
      steps.push({ step, n, total: count });
      seconds.push(sec);
    }
  }
  const total = seconds.reduce((sum, sec) => sum + sec, 0);
  const elapsed = Math.max(0, Math.floor((now - new Date(job.createdAt).getTime()) / 1000));
  let start = 0;
  let index = 0;
  while (index < steps.length - 1 && elapsed >= start + seconds[index]) {
    start += seconds[index];
    index += 1;
  }
  return {
    jobId: job.id,
    status: job.status !== 'queued' ? job.status : elapsed >= total ? 'done' : 'claimed',
    ...steps[index],
    etaSec: steps[index].step === 'received' ? null : total - start,
    ageSec: elapsed - start,
    ahead: 0,
  };
}
