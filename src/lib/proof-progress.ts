/** 시안 진행 상태 → 손님 화면에 보일 게이지와 문구 (순수 함수, 시험: scripts/verify-proof-progress.mjs) */
import { PROOF_PROGRESS, PROOF_STEP_BAR, type ProofStep } from '../config/proof-progress';
import type { AiProofJobStatus } from '../config/ai-proof';

export interface ProofProgress {
  jobId: string;
  status: AiProofJobStatus;
  /** 3060이 마지막으로 보낸 단계 (아직 없으면 null) */
  step: ProofStep | null;
  n: number | null;
  total: number | null;
  /** 마지막 소식 때 남은 어림 시간 (모르면 null) */
  etaSec: number | null;
  /** 마지막 소식(없으면 작업을 시작한 때)부터 지난 시간 */
  ageSec: number;
  /** 앞에 기다리는 다른 손님 수 */
  ahead: number;
}

export interface ProofProgressView {
  kind: 'queue' | 'making' | 'done' | 'check';
  /** 번갈아 보여 줄 문구 */
  phrases: string[];
  /** 게이지 (0~95). 만드는 중이 아니면 null */
  percent: number | null;
  /** 지금 단계 (PROOF_STAGES 의 번호, 아직이면 -1) */
  stage: number;
  /** "약 20초 남았어요" — 모르면 null */
  eta: string | null;
}

const PEOPLE = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열'];
const TURN = ['', '첫', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열'];

export const aheadText = (ahead: number): string => `앞에 ${PEOPLE[ahead] ? `${PEOPLE[ahead]} ` : ahead}분 계세요.`;

/** 지금이 3060이 시안을 만드는 시간인지 (한국 시간) */
function proofOpen(now: Date): boolean {
  const hour = (now.getUTCHours() + 9) % 24;
  return hour >= PROOF_PROGRESS.hours.open && hour < PROOF_PROGRESS.hours.close;
}

function percentOf(row: ProofProgress): number {
  const bar = PROOF_STEP_BAR[row.step ?? 'received'];
  const counted = (row.step === 'draw' || row.step === 'finish') && row.total ? row.total : 1;
  const nth = counted > 1 ? Math.min(counted, Math.max(1, row.n ?? 1)) - 1 : 0;
  const width = (bar.to - bar.from) / counted;
  // 다음 칸에 닿지 않게 점점 천천히 차오릅니다.
  const inside = 1 - Math.exp(-Math.max(0, row.ageSec) / bar.pace);
  return Math.min(PROOF_PROGRESS.maxPercent, bar.from + width * (nth + inside * 0.9));
}

function stepPhrases(row: ProofProgress, trade: string): string[] {
  switch (row.step) {
    case 'wait':
      return ['앞 작업을 마무리하고 있어요. 곧 시작할게요.'];
    case 'plan':
      return [trade ? `${trade}에 어울리는 색을 고르고 있어요.` : '명함에 어울리는 색을 고르고 있어요.', '글꼴도 몇 가지 대 보는 중이에요.', '글자 놓을 자리를 정하고 있어요.'];
    case 'draw': {
      const turn = row.n ? `${TURN[row.n] ?? row.n} 번째 ` : '';
      return [`${turn}배경을 그리고 있어요.`, '색과 무늬를 분위기에 맞추고 있어요.'];
    }
    case 'finish':
      return ['글자를 얹고 있어요. 거의 다 됐어요.', '마지막으로 다듬고 있어요.'];
    default:
      return ['잘 받았어요. 바로 시작할게요.'];
  }
}

export function proofProgressView(row: ProofProgress, trade = '', now: Date = new Date()): ProofProgressView {
  const none = { percent: null, stage: -1, eta: null };
  if (row.status === 'done') return { kind: 'done', phrases: ['시안을 다 만들었어요. 이제 매장에서 확인해요.'], ...none };
  if (row.status === 'failed' || row.status === 'canceled') {
    return { kind: 'check', phrases: ['시안을 매장에서 확인하고 있어요. 준비되면 보내 드릴게요.'], ...none };
  }
  if (row.status === 'queued') {
    const { open, close } = PROOF_PROGRESS.hours;
    const text = !proofOpen(now)
      ? `시안은 오전 ${open}시부터 밤 ${close - 12}시까지 만들어요. 오전 ${open}시에 차례대로 시작할게요.`
      : row.ahead > 0
        ? aheadText(row.ahead)
        : '잘 받았어요. 차례가 되면 바로 시작할게요.';
    return { kind: 'queue', phrases: [text], ...none };
  }

  const view = { kind: 'making' as const, percent: percentOf(row), stage: row.step === 'plan' ? 0 : row.step === 'draw' ? 1 : row.step === 'finish' ? 2 : -1 };
  if (row.ageSec > PROOF_PROGRESS.silentSec) {
    return { ...view, phrases: ['확인하고 있어요. 창을 닫아도 시안은 내 주문 이력에 남아요.'], eta: null };
  }
  const left = row.etaSec === null || row.step === 'received' || row.step === 'wait' ? null : row.etaSec - row.ageSec;
  if (left !== null && left <= 0) return { ...view, phrases: ['조금 더 걸리고 있어요. 멈춘 건 아니에요.'], eta: null };
  return {
    ...view,
    phrases: stepPhrases(row, trade),
    eta: left === null ? null : etaText(left),
  };
}

function etaText(left: number): string {
  const sec = Math.ceil(left / PROOF_PROGRESS.etaRound) * PROOF_PROGRESS.etaRound;
  const min = Math.floor(sec / 60);
  return `약 ${[min ? `${min}분` : '', sec % 60 ? `${sec % 60}초` : ''].filter(Boolean).join(' ')} 남았어요`;
}
