/** 3060 → 시안 진행 상태 (POST /pc/jobs/progress). 형식: docs/ai-proof-pc-api.md 3-1 */
import { isProofStep, type ProofStep } from '../../src/config/proof-progress';
import { HttpError } from './http-error';

export interface PcProgress {
  p_job_id: string;
  p_order_number: string;
  p_seq: number;
  p_step: ProofStep;
  p_n: number | null;
  p_total: number | null;
  p_eta: number | null;
}

const count = (value: unknown, min: number, max: number): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : null;

/** 정해진 칸만 읽고 나머지는 버립니다. */
export function parseProgress(body: Record<string, unknown>): PcProgress {
  const jobId = typeof body.job_id === 'string' ? body.job_id : '';
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(jobId)) throw new HttpError(400, '작업 번호(job_id)가 필요해요.');
  const orderNumber = typeof body.order_number === 'string' ? body.order_number.slice(0, 40) : '';
  if (!orderNumber) throw new HttpError(400, '주문번호(order_number)가 필요해요.');
  if (!Number.isSafeInteger(body.seq) || (body.seq as number) < 0) throw new HttpError(400, 'seq는 0 이상의 정수예요.');
  if (!isProofStep(body.step)) throw new HttpError(400, "step은 'received'·'wait'·'plan'·'draw'·'finish' 중 하나예요.");
  const counted = body.step === 'draw' || body.step === 'finish';
  return {
    p_job_id: jobId,
    p_order_number: orderNumber,
    p_seq: body.seq as number,
    p_step: body.step,
    p_n: counted ? count(body.n, 0, 99) : null,
    p_total: counted ? count(body.total, 1, 99) : null,
    p_eta: count(body.eta_sec, 0, 3600),
  };
}
