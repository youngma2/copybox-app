/**
 * AI 시안(로컬 AI PC 연동) 설정 — 설정·규칙층
 *
 * 흐름 (work-log 03_3060_로컬AI/시안_프로세스.md 2번 · 06_카피박스/2026-12-10_시안주문연동_계획.md):
 *   ① 고객이 명함 주문에서 [AI 시안 받기]를 고르고 글자·분위기·로고를 넣음
 *   ② 매장 PC(로컬 AI)가 1~2분마다 카피박스에 새 작업을 물어 가져감 (PC 쪽 포트는 열지 않음)
 *   ③ PC가 흐린 시안 여러 장을 올림 → '사장님 확인 중'(고객 비공개)
 *   ④ 사장님 [확인 · 고객에게 보내기] → 고객이 한 장 고르고 [확정]
 *   ⑤ 3060이 고른 시안에 진짜 정보를 넣어 확정 파일 2개(시안용 · 인쇄소 접수용 아웃라인 PDF)를 3060 안에만 만듦
 *      → 카피박스엔 확정 그림(워터마크) 한 장만 올림. 영민님이 3060에서 [접수함]을 누르면 상태만 옴 (12-18 결정)
 *   시안 그림은 R2에, DB엔 주소만 (schema_batch9.sql). 형식: worker/src/pc-format.ts · docs/ai-proof-pc-api.md
 *
 * 값을 바꿀 때는 이 파일만 고치면 됩니다.
 */

/** 명함 시안을 누가 만드는지 — 기존(시안 제작처) / AI(매장 PC) */
export type CardProofSource = 'designer' | 'ai';

export const AI_PROOF = {
  /** [AI 시안 받기] 선택지를 보일지 (끄면 기존 방식만) */
  enabled: true,
  /** 예전 '시안 제작처(디자이너)' 방식을 고객 선택지에 보일지.
   *  영민님 결정(12-10): 고객은 [직접 만들기]와 [자동 시안] 둘 중 하나를 고름 → 디자이너 방식은 숨김(코드는 남겨 둠). */
  offerDesigner: false,
  /** 기본 선택 */
  defaultSource: 'ai' as CardProofSource,
  /** 주문 하나당 시안 횟수(크레딧) — 직접이든 자동이든 한 번 받을 때마다 1회 (영민님 결정 12-10: 3회).
   *  AI 시안 주문은 기존 '수정 2회' 대신 이 횟수를 씁니다. 사장님 [다시 만들기]는 차감하지 않습니다. */
  credits: 3,
  /** AI 시안 추가 금액 (원) — 명함 금액에 시안 제작이 포함돼 있어 사람 시안과 같게 0원.
   *  바꾸면 DB 금액 검증(copybox_validate_new_order)도 같이 고쳐야 합니다. */
  extraPrice: 0,
  /** 고객 안내 — 시안 준비 시간은 따로 약속하지 않음 (사람 시안과 같게 '준비되면 알려 드림') */
  readyLabel: '준비되면 알려 드려요',
  /** PC가 한 번에 만드는 시안 장수 */
  previewCount: 4,
  /** 흐린 시안 긴 변 픽셀 — 화면 크기는 같게, 해상도만 낮춤 (워터마크 없음) */
  previewMaxPx: 640,
  /** 흐린 시안 한 장 최대 크기 (data URL 바이트) */
  previewMaxBytes: 400 * 1024,
  /** PC가 이 시간 넘게 연락이 없으면 관리자 화면에 '연결 끊김' 표시 (분) */
  pcOfflineAfterMinutes: 10,
  /** 가져간 작업이 이 시간 안에 안 끝나면 다시 내줌 (분) — DB 함수와 같은 값 */
  claimTimeoutMinutes: 15,
  /** 로고·기존 명함 사진 한 개 최대 크기 */
  attachMaxBytes: 30 * 1024 * 1024,
} as const;

export const CARD_PROOF_SOURCE_LABEL: Record<CardProofSource, string> = {
  designer: '디자이너 시안',
  ai: '매장 시안 만들기',
};

/** 고객 안내 — 시안 횟수 */
export const AI_CREDIT_NOTICE = `시안은 주문 하나에 총 ${AI_PROOF.credits}번 받을 수 있어요. [직접 만들기]든 [자동 시안]이든 한 번 받을 때마다 1번씩 씁니다.`;

/** 시안 한 번 받을 때 고르는 방법 — 직접 만들기(manual) / 자동 시안(auto) */
export type AiProofMode = 'manual' | 'auto';

export const AI_PROOF_MODE_LABEL: Record<AiProofMode, string> = {
  manual: '직접 만들기',
  auto: '자동 시안',
};

export const AI_PROOF_MODE_HINT: Record<AiProofMode, string> = {
  manual: '배경 색·무늬·배치를 내가 정해서 적어요. 받은 시안에서 글자 위치도 직접 옮길 수 있어요.',
  auto: '분위기만 고르면 AI가 배경과 배치를 알아서 여러 장 만들어요.',
};

export function isAiProofMode(value: unknown): value is AiProofMode {
  return value === 'manual' || value === 'auto';
}

/** 여러 줄로 넣을 수 있는 연락처 종류 ([+ 추가]) */
export type ExtraContactKind = 'phone' | 'mobile' | 'fax' | 'email';

export const EXTRA_CONTACT_LABEL: Record<ExtraContactKind, string> = {
  phone: '전화',
  mobile: '휴대폰',
  fax: '팩스',
  email: '이메일',
};

export const EXTRA_CONTACT_MAX = 6;

export interface ExtraContact {
  kind: ExtraContactKind;
  value: string;
}

export function isExtraContactKind(value: unknown): value is ExtraContactKind {
  return value === 'phone' || value === 'mobile' || value === 'fax' || value === 'email';
}

/** 저장된 값이 이상해도 화면이 깨지지 않게 정리합니다. */
export function cleanExtraContacts(value: unknown): ExtraContact[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((row): row is ExtraContact => Boolean(row) && isExtraContactKind((row as ExtraContact).kind))
    .map((row) => ({ kind: row.kind, value: String(row.value ?? '').trim().slice(0, 80) }))
    .filter((row) => row.value)
    .slice(0, EXTRA_CONTACT_MAX);
}

/**
 * 시안·인쇄 파일 공용 기준 — 로컬 AI(3060) 시안 공장과 늘 같이 맞춥니다 (성원애드피아 접수 기준).
 * 원본: work-log 03_3060_로컬AI/성원애드피아_작업가이드.md · 기획 총괄 '💬 소통' 12-10
 */
export const PROOF_PRINT_SPEC = {
  /** 재단 여유 — 사방 1mm (작업 사이즈 = 재단 + 2mm) */
  bleedMm: 1,
  icc: 'Japan Color 2001 Coated',
  maxInkPercent: 240,
  minDpi: 300,
  blackText: 'K100',
  overprint: false,
} as const;

/** 확정하면 3060이 늘 함께 만드는 파일 2개 — 12-18부터 3060 안에만 둠(카피박스엔 안 올림). 예전 주문 기록 표시용 */
export const PROOF_OUTPUT_FILES = [
  { role: 'print', label: '인쇄용', suffix: '_인쇄용.pdf', note: '인쇄소 접수용 · 글자 전부 아웃라인' },
  { role: 'design', label: '시안용', suffix: '_시안용.pdf', note: '글꼴 살아 있음 · 다시 고칠 때' },
] as const;

export type ProofOutputRole = (typeof PROOF_OUTPUT_FILES)[number]['role'];

export function isOwnerOnlyFileRole(role: string): role is ProofOutputRole {
  return role === 'print' || role === 'design';
}

/** PC 작업 종류 */
export type AiProofJobKind = 'make_previews' | 'make_print_pdf';
/** PC 작업 상태 */
export type AiProofJobStatus = 'queued' | 'claimed' | 'done' | 'failed' | 'canceled';

export const AI_JOB_KIND_LABEL: Record<AiProofJobKind, string> = {
  make_previews: '시안 만들기',
  make_print_pdf: '확정 (3060 안에 시안용·인쇄소 접수용 PDF)',
};

export const AI_JOB_STATUS_LABEL: Record<AiProofJobStatus, string> = {
  queued: '대기',
  claimed: 'PC 작업 중',
  done: '완료',
  failed: '실패',
  canceled: '취소',
};
