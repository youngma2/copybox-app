/**
 * 시안을 기다리는 동안 보여 주는 진행 상태 — 단계·문구·시간 (설정층)
 *
 * 3060이 보내는 형식: work-log 03_3060_로컬AI/카피박스_작업형식.md '진행 상태'
 * 문구 규칙(영민님 12-25): 사실일 때만 말하고, 앞에 손님이 있으면 사람 수만 말합니다. 사람이 직접 그리는 것처럼 말하지 않습니다.
 */

/** 3060이 보내는 단계 — DB schema_batch43.sql 과 같은 값 */
export const PROOF_STEPS = ['received', 'wait', 'plan', 'draw', 'finish'] as const;
export type ProofStep = (typeof PROOF_STEPS)[number];

export function isProofStep(value: unknown): value is ProofStep {
  return PROOF_STEPS.includes(value as ProofStep);
}

export const PROOF_PROGRESS = {
  /** 상태를 다시 읽는 간격 */
  pollMs: 4000,
  /** 같은 단계에서 문구를 바꾸는 간격 */
  phraseMs: 7000,
  /** 시안이 오기 전에는 여기서 멈춤 (%) */
  maxPercent: 95,
  /** 이 시간 넘게 새 소식이 없으면 안내를 바꿈 (초) */
  silentSec: 90,
  /** 남은 시간은 이 단위로 올려서 보여 줌 (초) */
  etaRound: 5,
  /** 3060이 시안을 만드는 시간(한국 시간, 시). 3060 설정의 영업시간과 같은 값 */
  hours: { open: 9, close: 21 },
} as const;

/** 단계마다 게이지가 차 있는 구간 (%) 과 그 안에서 차오르는 빠르기(초). 그리기·마무리는 장수로 나눕니다. */
export const PROOF_STEP_BAR: Record<ProofStep, { from: number; to: number; pace: number }> = {
  received: { from: 3, to: 8, pace: 5 },
  wait: { from: 3, to: 8, pace: 20 },
  plan: { from: 8, to: 35, pace: 25 },
  draw: { from: 35, to: 82, pace: 6 },
  finish: { from: 82, to: PROOF_PROGRESS.maxPercent, pace: 4 },
};

/** 손님에게 보이는 단계 이름 */
export const PROOF_STAGES = ['색·배치 고르기', '배경 그리기', '글자 얹기'] as const;
