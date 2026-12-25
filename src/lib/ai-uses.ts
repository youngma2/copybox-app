/**
 * AI 로고를 본 횟수 — 주문마다 정해진 만큼만(영민님 2026-12-25). 시안 3번과는 따로 셉니다.
 * 새로고침해도 처음으로 돌아가지 않게 이 탭에 적어 두고, 주문을 넣으면 지웁니다.
 */
import type { PlateTone } from '../config/logo-prompts';

const KEY = 'copybox.ai-uses';

interface AiUses {
  /** AI 로고를 본 횟수 */
  rounds: number;
  /** 본 그림과 칠한 색 — 다시 볼 수 있게 */
  logos: { id: string; tone: PlateTone }[];
}

/** 저장이 막힌 브라우저에서도 이 화면을 쓰는 동안은 셉니다 */
let memory: AiUses = { rounds: 0, logos: [] };

export function aiUses(): AiUses {
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
    if (saved && typeof saved === 'object') memory = { ...memory, ...saved };
  } catch {
    // 못 읽으면 기억해 둔 것으로
  }
  return memory;
}

export function saveAiUses(uses: AiUses) {
  memory = uses;
  try {
    sessionStorage.setItem(KEY, JSON.stringify(memory));
  } catch {
    // 못 적어도 memory 로 셉니다
  }
}

/** 주문을 넣은 뒤 — 다음 주문은 처음부터 */
export function clearAiUses() {
  saveAiUses({ rounds: 0, logos: [] });
}
