import { goodsLeadLabel, goodsNote, isGoods, proofProductName } from '../config/goods';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  CARD_PROOF,
  CARD_PROOF_STATUS_LABEL,
  CARD_PROOF_STATUS_TONE,
  revisionCounterLabel,
  canRequestRevision,
  CARD_FILE_USE,
  cardFileUseLabel,
  CARD_PHOTO_BASE_LABEL,
  cardSheetLabel,
} from '../config/business-card';
import type { CardProofLog, CardProofUploadInput, Order, OrderWithCustomer } from '../lib/storage/types';
import { store } from '../lib/storage';
import { COLOR_NOTE } from '../config/store';
import RetainToggle from './admin/RetainToggle';
import { formatOrderDate } from '../lib/order';
import { copyText } from '../lib/clipboard';
import { proofFileToDataUrl } from '../lib/image';
import { useOrderLink } from '../lib/order-link';
import {
  buildCardProofGuideText,
  buildCardProofMail,
  buildCardProofRequestSpec,
  latestProof,
  mailtoHref,
  proofVersionLabel,
  proofVersions,
  revisionLogs,
} from '../lib/card-proof';
import { IconFile, IconShield } from './Icons';
import ProofProgressPanel from './ProofProgress';
import {
  AI_CREDIT_NOTICE,
  AI_JOB_KIND_LABEL,
  AI_JOB_STATUS_LABEL,
  AI_PROOF,
  AI_PROOF_MODE_HINT,
  AI_PROOF_MODE_LABEL,
  EXTRA_CONTACT_LABEL,
  PROOF_PRINT_SPEC,
  type AiProofMode,
} from '../config/ai-proof';
import { FILES_LOCKED_TEXT, filesLocked } from '../config/accept';
import { aiCreditsLeft, isAiOrder, isPaperMismatch, latestVariants, paperRepick, pcOnline, pendingJob } from '../lib/ai-proof';
import { confirmedProof, proofShortLabel } from '../lib/reorder';
import type { AiProofJob, PcStatus } from '../lib/storage/types';

function ProofBadge({ order }: { order: Pick<Order, 'proofStatus'> }) {
  return (
    <span
      data-testid={`card-proof-badge-${order.proofStatus}`}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold ${CARD_PROOF_STATUS_TONE[order.proofStatus]}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
      {CARD_PROOF_STATUS_LABEL[order.proofStatus]}
    </span>
  );
}

function isImageProof(log: CardProofLog | null): boolean {
  if (!log?.proofUrl) return false;
  if (log.proofFileType === 'pdf') return false;
  return log.proofFileType === 'image' || /^data:image\//.test(log.proofUrl) || /\.(png|jpe?g|webp|gif|svg)$/i.test(log.proofUrl);
}

function ProofPreview({ log, testId }: { log: CardProofLog | null; testId?: string }) {
  if (!log || !log.proofUrl) {
    return (
      <p className="rounded-lg border border-dashed border-ink-200 bg-white px-3 py-4 text-center text-[11px] text-ink-400">
        아직 사장님이 올린 시안이 없습니다.
      </p>
    );
  }
  if (isImageProof(log)) {
    return (
      <a
        href={log.proofUrl}
        target="_blank"
        rel="noreferrer"
        className="block overflow-hidden rounded-xl border border-ink-100 bg-white"
        title="새 창에서 크게 보기"
      >
        <img
          src={log.proofUrl}
          alt={`시안 ${log.version ? `v${log.version}` : ''}`}
          data-testid={testId}
          className="mx-auto h-auto max-h-[220px] w-auto max-w-full object-contain"
        />
      </a>
    );
  }
  return (
    <a
      href={log.proofUrl}
      download={log.proofFileName ?? 'copybox-card-proof.pdf'}
      data-testid={testId}
      className="flex items-center gap-2 rounded-lg border border-ink-200 bg-white px-3 py-2.5 text-[12px] font-semibold text-brand-700"
    >
      <IconFile className="h-4 w-4 shrink-0" />
      <span className="min-w-0 break-all">{log.proofFileName ?? '시안 PDF 열기'}</span>
    </a>
  );
}

function ProofTimeline({ logs }: { logs: CardProofLog[] }) {
  if (logs.length === 0) return null;
  return (
    <ol className="mt-2 space-y-1.5" data-testid="card-proof-timeline">
      {logs.map((log) => (
        <li key={log.id} className="flex flex-wrap items-start justify-between gap-x-2 gap-y-0.5 text-[10px] leading-relaxed text-ink-500">
          <span className="min-w-0 break-words">
            <span className="font-bold text-ink-700">
              {log.kind === 'note'
                ? '주문 메모'
                : log.kind === 'request'
                  ? '시안 제작 요청'
                  : log.kind === 'proof'
                    ? `시안 v${log.version ?? '?'} 등록`
                    : log.kind === 'approve'
                      ? `시안 v${log.version ?? '?'} 확인 · 고객 링크 발송`
                      : log.kind === 'revision'
                        ? '수정 요청'
                        : log.kind === 'final'
                          ? '확정 시안 준비 끝'
                          : log.kind === 'repick'
                            ? '시안 다시 고르기'
                            : '시안 확정'}
            </span>
            {log.body ? <span className="ml-1 whitespace-pre-line">{log.body}</span> : null}
            {log.proofFileName ? <span className="ml-1 text-ink-400">({log.proofFileName})</span> : null}
          </span>
          <span className="num shrink-0 text-ink-400">{formatOrderDate(log.createdAt)}</span>
        </li>
      ))}
    </ol>
  );
}

/* ------------------------------------------------------------------ */
/* 고객 — 내 주문 이력의 시안 확인 카드                                  */
/* ------------------------------------------------------------------ */

export function CardProofCustomer({
  order,
  logs,
  busy,
  onRequestRevision,
  onConfirm,
  onRequestAiRound,
}: {
  order: Order;
  logs: CardProofLog[];
  busy: boolean;
  onRequestRevision: (orderId: string, body: string) => Promise<void>;
  onConfirm: (orderId: string, variant?: number | null) => Promise<void>;
  onRequestAiRound?: (orderId: string, mode: AiProofMode, note: string) => Promise<void>;
}) {
  if (isAiOrder(order) && onRequestAiRound) {
    return <AiProofCustomer order={order} logs={logs} busy={busy} onConfirm={onConfirm} onRequestAiRound={onRequestAiRound} />;
  }
  return <UploadedProofCustomer order={order} logs={logs} busy={busy} onRequestRevision={onRequestRevision} onConfirm={onConfirm} />;
}

/** 사장님이 [확인]해 보낸 회차만 — 확인 전 시안은 고객에게 보이지 않습니다 (운영은 DB가 한 번 더 막음). */
function customerVisibleLogs(logs: CardProofLog[]): CardProofLog[] {
  const approved = new Set(logs.filter((log) => log.kind === 'approve').map((log) => log.version ?? 0));
  return logs.filter((log) => log.kind !== 'proof' || approved.has(log.version ?? 0));
}

/** 고객에게 보낸 시안 회차 — 1차, 2차, 3차 … (버전 순) */
function proofRounds(visible: CardProofLog[]): { round: number; version: number; logs: CardProofLog[] }[] {
  const versions = [...new Set(visible.filter((log) => log.kind === 'proof').map((log) => log.version ?? 0))].sort((a, b) => a - b);
  return versions.map((version, index) => ({
    round: index + 1,
    version,
    logs: visible
      .filter((log) => log.kind === 'proof' && (log.version ?? 0) === version)
      .sort((a, b) => (a.variant ?? 0) - (b.variant ?? 0)),
  }));
}

function ModePicker({ value, onChange, testId }: { value: AiProofMode; onChange: (mode: AiProofMode) => void; testId: string }) {
  return (
    <div className="grid grid-cols-2 gap-1.5" role="radiogroup">
      {(['auto', 'manual'] as AiProofMode[]).map((mode) => (
        <button
          key={mode}
          type="button"
          role="radio"
          aria-checked={value === mode}
          data-testid={`${testId}-${mode}`}
          onClick={() => onChange(mode)}
          className={`rounded-lg border px-2.5 py-2 text-left transition ${
            value === mode ? 'border-brand-500 bg-brand-50 ring-1 ring-brand-500' : 'border-ink-200 bg-white hover:border-ink-300'
          }`}
        >
          <span className="block text-[12px] font-bold text-ink-900">{AI_PROOF_MODE_LABEL[mode]}</span>
          <span className="mt-0.5 block text-[10px] leading-snug text-ink-500">{AI_PROOF_MODE_HINT[mode]}</span>
        </button>
      ))}
    </div>
  );
}

/** 고객 — AI 시안 (주문당 총 3회) */
function AiProofCustomer({
  order,
  logs,
  busy,
  onConfirm,
  onRequestAiRound,
}: {
  order: Order;
  logs: CardProofLog[];
  busy: boolean;
  onConfirm: (orderId: string, variant?: number | null, version?: number | null) => Promise<void>;
  onRequestAiRound: (orderId: string, mode: AiProofMode, note: string) => Promise<void>;
}) {
  const visible = customerVisibleLogs(logs);
  const confirmed = order.proofStatus === 'confirmed';
  const rounds = proofRounds(visible);
  const canPick = order.proofStatus === 'requested';
  const [roundNo, setRoundNo] = useState<number | null>(null);
  const shownRound = rounds.find((row) => row.round === roundNo) ?? rounds[rounds.length - 1] ?? null;
  const variants = shownRound?.logs ?? [];
  const [pick, setPick] = useState<{ version: number; variant: number } | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [mode, setMode] = useState<AiProofMode>(order.cardInfo?.aiMode ?? 'auto');
  const [note, setNote] = useState('');
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const left = aiCreditsLeft(order);
  const repick = paperRepick(order, logs);
  const pickedLog =
    (pick && visible.find((log) => log.kind === 'proof' && log.version === pick.version && (log.variant ?? 1) === pick.variant)) ||
    (rounds.length === 1 && variants.length === 1 && !isPaperMismatch(logs, variants[0]) ? variants[0] : null);
  const pickedRound = pickedLog ? rounds.find((row) => row.version === pickedLog.version)?.round : null;
  const latestRound = rounds[rounds.length - 1]?.round ?? 0;
  const confirmedLog = [...logs].reverse().find((log) => log.kind === 'confirm') ?? null;
  // 3060이 고른 시안에 내 정보를 넣어 확정한 그림 (있으면 이것을 보여 줌)
  const finalLog = [...logs].reverse().find((log) => log.kind === 'final' && log.proofUrl) ?? null;

  async function run(action: () => Promise<void>) {
    setError(null);
    setWorking(true);
    try {
      await action();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '처리하지 못했어요.');
    } finally {
      setWorking(false);
    }
  }

  return (
    <div data-testid={`card-proof-${order.orderNumber}`} className="min-w-0 rounded-xl border border-brand-200 bg-brand-50/40 px-3 py-3">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <p className="text-[12px] font-extrabold text-ink-900">명함 시안 고르기</p>
        <div className="flex flex-wrap items-center gap-1.5">
          <ProofBadge order={order} />
          <span
            data-testid={`ai-credits-${order.orderNumber}`}
            className="rounded-full bg-white px-2 py-1 text-[10px] font-bold text-ink-600 ring-1 ring-ink-200"
          >
            시안 {order.aiCreditsUsed}/{AI_PROOF.credits}회 사용
          </span>
        </div>
      </div>

      {confirmed ? (
        <div className="mt-2">
          {(finalLog ?? confirmedLog)?.proofUrl && (
            <img
              src={(finalLog ?? confirmedLog)!.proofUrl!}
              alt={finalLog ? '내 정보를 넣은 확정 시안' : '확정한 시안'}
              data-testid={finalLog ? 'card-proof-final' : undefined}
              className="mx-auto max-h-[220px] w-auto max-w-full rounded-xl border border-ink-100 bg-white object-contain"
            />
          )}
          {finalLog?.backUrl && (
            <img src={finalLog.backUrl} alt="확정 시안 뒷면" className="mx-auto mt-1.5 max-h-[220px] w-auto max-w-full rounded-xl border border-ink-100 bg-white object-contain" />
          )}
          <p className="mt-2 rounded-lg bg-mint/10 px-2.5 py-2 text-[11px] leading-relaxed text-mint" data-testid="card-proof-confirmed">
            <strong className="font-bold">시안 확정 완료</strong> · {order.proofConfirmedAt ? formatOrderDate(order.proofConfirmedAt) : '-'}
            {confirmedLog?.variant
              ? ` (${rounds.find((row) => row.version === confirmedLog.version)?.round ?? '-'}차 ${confirmedLog.variant}번)`
              : ''}
            <br />
            매장에서 인쇄용 파일을 만들어 인쇄합니다. {CARD_PROOF.leadLabel}.
          </p>
        </div>
      ) : !canPick && rounds.length === 0 ? (
        <ProofProgressPanel order={order} note="사장님이 확인한 뒤 보내 드리면 메일로 알려 드릴게요. 창을 닫아도 괜찮아요." />
      ) : (
        <>
          {repick && (
            <div role="status" data-testid={`card-proof-repick-${order.orderNumber}`} className="mt-2 rounded-2xl bg-white px-4 py-3.5 text-[12px] leading-relaxed text-ink-700">
              <p className="text-[16px] font-extrabold leading-snug text-ink-900">시안을 다시 골라 주세요.</p>
              <p className="mt-1.5">
                색이 넓게 들어간 시안이라 {cardSheetLabel(order.cardPaper)}만의 질감과 색감을 살리기 어려워요. 다른 시안을 고르거나 새로 받아 주세요.
              </p>
              <p className="mt-1 font-bold text-brand-700">시안 횟수 1회를 돌려 드렸어요.</p>
              <p className="mt-1">용지를 바꾸고 싶으시면 [이 주문 문의하기]로 알려 주세요.</p>
            </div>
          )}
          {!canPick && (
            <ProofProgressPanel
              order={order}
              note={`${latestRound + 1}차 시안은 사장님이 확인한 뒤 보내 드리면 메일로 알려 드릴게요. 지난 시안은 아래에서 다시 볼 수 있어요.`}
            />
          )}
          {rounds.length > 1 && (
            <div className="mt-2 flex flex-wrap gap-1.5" role="tablist" data-testid={`ai-rounds-${order.orderNumber}`}>
              {rounds.map((row) => (
                <button
                  key={row.version}
                  type="button"
                  role="tab"
                  aria-selected={shownRound?.round === row.round}
                  data-testid={`ai-round-tab-${row.round}`}
                  onClick={() => setRoundNo(row.round)}
                  className={`rounded-full px-3 py-1 text-[11px] font-bold ${
                    shownRound?.round === row.round ? 'bg-ink-900 text-white' : 'border border-ink-200 bg-white text-ink-700'
                  }`}
                >
                  {row.round}차 시안{row.round === latestRound ? ' (최신)' : ''}
                </button>
              ))}
            </div>
          )}
          <p className="mt-2 text-[11px] text-ink-600">
            {rounds.length > 1 ? `${shownRound?.round}차 시안이에요. ` : ''}
            {canPick ? '마음에 드는 시안을 한 장 눌러 고른 뒤 확정해 주세요. 지난 회차에서 골라도 돼요. ' : ''}그림은 미리 보기용이라 흐리게 보여요.
          </p>
          <div className="mt-2 grid grid-cols-2 gap-2" data-testid={`ai-variants-${order.orderNumber}`}>
            {variants.map((log) => {
              const no = log.variant ?? 1;
              const selected = pickedLog?.id === log.id;
              const mismatch = isPaperMismatch(logs, log);
              return (
                <button
                  key={log.id}
                  type="button"
                  data-testid={`ai-variant-${no}`}
                  aria-pressed={selected}
                  disabled={!canPick || mismatch}
                  onClick={() => setPick({ version: log.version ?? 0, variant: no })}
                  className={`overflow-hidden rounded-xl border bg-white text-left transition ${
                    selected ? 'border-brand-600 ring-2 ring-brand-500' : 'border-ink-100 hover:border-ink-300'
                  }`}
                >
                  {log.proofUrl && <img src={log.proofUrl} alt={`시안 ${no}번`} className={`h-auto w-full object-contain ${mismatch ? 'opacity-40' : ''}`} />}
                  <span className="block px-2 py-1 text-[10px] font-bold text-ink-700">
                    {shownRound?.round}차 {no}번{selected ? ' · 고름' : mismatch ? ' · 이 용지엔 안 맞아요' : ''}
                  </span>
                </button>
              );
            })}
          </div>

          {canPick && (<>
          <div className="mt-2.5 rounded-lg border border-rose-200 bg-rose-50/80 px-2.5 py-2 text-[10.5px] leading-relaxed text-rose-800">
            {CARD_PROOF.confirmWarning}
            <span className="mt-1 block">{COLOR_NOTE}</span>
          </div>
          {confirmOpen && pickedLog ? (
            <div className="mt-2 rounded-lg border border-ink-300 bg-white px-2.5 py-2.5" data-testid="card-proof-confirm-panel">
              <p className="text-[11px] font-bold text-ink-900">{pickedRound}차 {pickedLog.variant ?? 1}번 시안으로 확정할까요?</p>
              <p className="mt-1 text-[10px] leading-relaxed text-ink-600">확정하시면 시안은 더 고칠 수 없어요. 취소는 매장에서 접수하기 전까지 할 수 있어요.</p>
              <div className="mt-2 flex gap-1.5">
                <button
                  type="button"
                  data-testid={`card-proof-confirm-yes-${order.orderNumber}`}
                  disabled={working || busy}
                  onClick={() => void run(() => onConfirm(order.id, pickedLog.variant ?? null, pickedLog.version).then(() => setConfirmOpen(false)))}
                  className="rounded-lg bg-ink-900 px-3 py-1.5 text-[11px] font-bold text-white disabled:opacity-50"
                >
                  {working ? '확정 중…' : '이 시안으로 확정'}
                </button>
                <button type="button" onClick={() => setConfirmOpen(false)} className="rounded-lg border border-ink-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-ink-600">
                  취소
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              data-testid={`card-proof-confirm-${order.orderNumber}`}
              disabled={busy || working || !pickedLog}
              onClick={() => setConfirmOpen(true)}
              className="mt-2 w-full rounded-xl bg-ink-900 px-3 py-2.5 text-[12px] font-bold text-white transition hover:bg-ink-800 disabled:opacity-40"
            >
              {pickedLog ? `${pickedRound}차 ${pickedLog.variant ?? 1}번 시안으로 확정(OK)` : '시안을 한 장 골라 주세요'}
            </button>
          )}

          <div className="mt-3 rounded-lg bg-white px-2.5 py-2.5 ring-1 ring-ink-100" data-testid={`ai-round-${order.orderNumber}`}>
            <p className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-bold text-ink-800">
              <span>마음에 드는 게 없으면 다시 받기</span>
              <span className={left === 0 ? 'text-rose-600' : 'text-ink-400'}>남은 횟수 {left}회</span>
            </p>
            <p className="mt-0.5 text-[10px] leading-relaxed text-ink-500">{AI_CREDIT_NOTICE}</p>
            <div className="mt-2">
              <ModePicker value={mode} onChange={setMode} testId="ai-round-mode" />
            </div>
            <textarea
              rows={2}
              value={note}
              data-testid={`ai-round-note-${order.orderNumber}`}
              disabled={left === 0 || working || busy}
              onChange={(event) => setNote(event.target.value)}
              placeholder={mode === 'manual' ? '예) 남색, 글자는 가운데 정렬, 세로 명함' : '(선택) 예) 조금 더 밝은 분위기로'}
              className="field mt-2 resize-none !py-2 !text-[11.5px] disabled:bg-ink-50"
            />
            <button
              type="button"
              data-testid={`ai-round-send-${order.orderNumber}`}
              disabled={left === 0 || working || busy || (mode === 'manual' && !note.trim())}
              onClick={() => void run(() => onRequestAiRound(order.id, mode, note.trim()).then(() => setNote('')))}
              className="mt-1.5 w-full rounded-lg border border-ink-300 bg-white px-3 py-1.5 text-[11px] font-bold text-ink-800 transition hover:bg-ink-50 disabled:opacity-40"
            >
              {left === 0 ? '남은 횟수가 없어요' : `${latestRound + 1}차 시안 받기 (1회 사용)`}
            </button>
          </div>
          </>)}
        </>
      )}

      {error && (
        <p role="alert" className="mt-1.5 rounded-lg bg-white px-2.5 py-1.5 text-[10.5px] font-semibold text-rose-600">
          {error}
        </p>
      )}
      <details className="mt-2">
        <summary className="cursor-pointer text-[10px] font-semibold text-ink-500">시안 기록 {visible.length}건 보기</summary>
        <ProofTimeline logs={visible.filter((log) => log.kind !== 'proof')} />
      </details>
    </div>
  );
}

/** 고객 — 매장이 올린 시안 (예전 주문 기록용, 수정 2회) */
function UploadedProofCustomer({
  order,
  logs,
  busy,
  onRequestRevision,
  onConfirm,
}: {
  order: Order;
  logs: CardProofLog[];
  busy: boolean;
  onRequestRevision: (orderId: string, body: string) => Promise<void>;
  onConfirm: (orderId: string, variant?: number | null) => Promise<void>;
}) {
  const [draft, setDraft] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const proof = latestProof(logs);
  const revisions = revisionLogs(logs);
  const confirmed = order.proofStatus === 'confirmed';
  const reachedLimit = !canRequestRevision(order.proofRevisionCount);
  // 사장님 [확인] 전에는 시안 파일과 확정 버튼을 고객에게 보여 주지 않습니다.
  const activated =
    order.proofStatus === 'requested' || order.proofStatus === 'revision_requested' || order.proofStatus === 'confirmed';
  const visibleProof = activated ? proof : null;

  async function sendRevision() {
    setError(null);
    if (!draft.trim()) {
      setError('수정하실 내용을 적어 주세요.');
      return;
    }
    setWorking(true);
    try {
      await onRequestRevision(order.id, draft.trim());
      setDraft('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '수정 요청을 보내지 못했어요.');
    } finally {
      setWorking(false);
    }
  }

  async function confirm() {
    setError(null);
    setWorking(true);
    try {
      await onConfirm(order.id);
      setConfirmOpen(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '시안을 확정하지 못했어요.');
    } finally {
      setWorking(false);
    }
  }

  return (
    <div
      data-testid={`card-proof-${order.orderNumber}`}
      className="min-w-0 rounded-xl border border-amber-200 bg-amber-50/40 px-3 py-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <p className="flex items-center gap-1.5 text-[12px] font-extrabold text-ink-900">
          {proofProductName(order.product)} 시안 확인
        </p>
        <div className="flex flex-wrap items-center gap-1.5">
          <ProofBadge order={order} />
          <span
            data-testid={`card-proof-revision-count-${order.orderNumber}`}
            className="rounded-full bg-white px-2 py-1 text-[10px] font-bold text-ink-600 ring-1 ring-ink-200"
          >
            수정 {revisionCounterLabel(order.proofRevisionCount)}
          </span>
        </div>
      </div>

      <div className="mt-2">
        <ProofPreview log={visibleProof} testId={`card-proof-preview-${order.orderNumber}`} />
        {visibleProof ? (
          <p className="mt-1 text-[10px] text-ink-400">{proofVersionLabel(visibleProof)}</p>
        ) : (
          <p className="mt-1 text-[10px] leading-relaxed text-ink-500" data-testid={`card-proof-waiting-${order.orderNumber}`}>
            {order.proofStatus === 'design_requested'
              ? '시안을 준비하고 있습니다. 매장에서 확인한 뒤 보내 드립니다.'
              : order.proofStatus === 'pending_review'
                ? '매장에서 시안을 마지막으로 확인하고 있습니다. 확인이 끝나면 알려 드릴게요.'
                : '시안을 준비하고 있습니다. 시안 확인 요청이 오면 여기에서 미리보기로 확인하실 수 있어요.'}
          </p>
        )}
      </div>

      {confirmed ? (
        <p className="mt-2 rounded-lg bg-mint/10 px-2.5 py-2 text-[11px] leading-relaxed text-mint" data-testid="card-proof-confirmed">
          <strong className="font-bold">시안 확정 완료</strong> · {order.proofConfirmedAt ? formatOrderDate(order.proofConfirmedAt) : '-'} (v
          {order.proofConfirmedVersion ?? '-'})
          <br />
          확정하신 시안으로 매장에서 접수해 만들어요. {isGoods(order.product) ? goodsLeadLabel(order.product) : CARD_PROOF.leadLabel}.
        </p>
      ) : (
        <>
          {revisions.length > 0 && (
            <div className="mt-2 rounded-lg bg-white px-2.5 py-2" data-testid={`card-proof-revisions-${order.orderNumber}`}>
              <p className="text-[10px] font-bold text-ink-700">보낸 수정 요청</p>
              <ul className="mt-1 space-y-1">
                {revisions.map((log, index) => (
                  <li key={log.id} className="text-[10px] leading-relaxed text-ink-600">
                    <span className="font-semibold text-ink-800">{index + 1}차</span> · {log.body}
                    <span className="ml-1 text-ink-400">{formatOrderDate(log.createdAt)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="mt-2.5">
            <label htmlFor={`revision-${order.id}`} className="mb-1 flex flex-wrap items-center justify-between gap-1 text-[11px] font-bold text-ink-800">
              <span>수정 요청</span>
              <span className={`text-[10px] font-semibold ${reachedLimit ? 'text-rose-600' : 'text-ink-400'}`}>
                {revisionCounterLabel(order.proofRevisionCount)} 사용
              </span>
            </label>
            <textarea
              id={`revision-${order.id}`}
              data-testid={`card-proof-revision-input-${order.orderNumber}`}
              rows={2}
              value={draft}
              disabled={reachedLimit || busy || working || !visibleProof}
              onChange={(event) => setDraft(event.target.value)}
              placeholder={
                reachedLimit
                  ? '수정 가능 횟수(2회)를 모두 사용했어요.'
                  : !activated
                    ? '시안 확인 요청이 오면 수정 요청을 보낼 수 있어요.'
                    : '예) 연락처를 010-1234-5678로 바꿔 주세요. 회사 로고를 조금 키워 주세요.'
              }
              className="field resize-none !py-2 !text-[11.5px] disabled:bg-ink-50"
            />
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
              <p className="min-w-0 text-[10px] font-semibold text-amber-800">{CARD_PROOF.revisionNotice}</p>
              <button
                type="button"
                data-testid={`card-proof-revision-send-${order.orderNumber}`}
                disabled={reachedLimit || busy || working || !visibleProof}
                onClick={() => void sendRevision()}
                className="shrink-0 rounded-lg border border-ink-300 bg-white px-3 py-1.5 text-[11px] font-bold text-ink-800 transition hover:bg-ink-50 disabled:opacity-40"
              >
                {working ? '보내는 중…' : '수정 요청 보내기'}
              </button>
            </div>
            {reachedLimit && (
              <p className="mt-1 text-[10px] font-semibold text-rose-600" data-testid={`card-proof-revision-blocked-${order.orderNumber}`}>
                2회 초과 수정은 불가합니다. 지금 시안으로 확정하시거나 새 주문으로 진행해 주세요.
              </p>
            )}
          </div>

          <div className="mt-2.5 rounded-lg border border-rose-200 bg-rose-50/80 px-2.5 py-2 text-[10.5px] leading-relaxed text-rose-800">
            {CARD_PROOF.confirmWarning}
            <span className="mt-1 block">{COLOR_NOTE}</span>
          </div>

          {confirmOpen ? (
            <div className="mt-2 rounded-lg border border-ink-300 bg-white px-2.5 py-2.5" data-testid="card-proof-confirm-panel">
              <p className="text-[11px] font-bold text-ink-900">시안을 확정할까요?</p>
              <p className="mt-1 text-[10px] leading-relaxed text-ink-600">
                확정 시각과 확정한 시안(v{proof?.version ?? '-'})이 그대로 보관됩니다. 확정하시면 시안은 더 고칠 수 없고, 취소는 매장에서
                접수하기 전까지 할 수 있어요.
              </p>
              <div className="mt-2 flex gap-1.5">
                <button
                  type="button"
                  data-testid={`card-proof-confirm-yes-${order.orderNumber}`}
                  disabled={working || busy}
                  onClick={() => void confirm()}
                  className="rounded-lg bg-ink-900 px-3 py-1.5 text-[11px] font-bold text-white disabled:opacity-50"
                >
                  {working ? '확정 중…' : '이 시안으로 확정'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmOpen(false)}
                  className="rounded-lg border border-ink-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-ink-600"
                >
                  취소
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              data-testid={`card-proof-confirm-${order.orderNumber}`}
              disabled={busy || working || !visibleProof || order.proofStatus === 'not_requested'}
              onClick={() => setConfirmOpen(true)}
              className="mt-2 w-full rounded-xl bg-ink-900 px-3 py-2.5 text-[12px] font-bold text-white transition hover:bg-ink-800 disabled:opacity-40"
            >
              시안 확정(OK) — 이 시안으로 인쇄
            </button>
          )}
        </>
      )}

      {error && (
        <p role="alert" className="mt-1.5 rounded-lg bg-white px-2.5 py-1.5 text-[10.5px] font-semibold text-rose-600">
          {error}
        </p>
      )}

      <details className="mt-2">
        <summary className="cursor-pointer text-[10px] font-semibold text-ink-500">
          시안·수정 이력 {logs.length}건 보기
        </summary>
        <ProofTimeline logs={logs} />
      </details>
      <p className="mt-1.5 flex items-start gap-1 text-[9.5px] leading-relaxed text-ink-400">
        <IconShield className="mt-px h-3 w-3 shrink-0" />
        확정 시각과 시안은 덮어쓰지 않고 그대로 보관됩니다. (분쟁 대비 기록)
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 사장님 — 주문 상세의 시안 관리                                         */
/* ------------------------------------------------------------------ */

/** 명함 재주문 — 손님이 고른 '지난번 확정 시안'(원래 주문번호와 보관된 시안, 보관이 풀렸으면 null) */
export interface LastProofReuse {
  orderNumber: string;
  proof: CardProofLog | null;
}

/** 사장님 화면 — '지난번 확정 시안과 같게' 요청 안내 (시안 방식과 상관없이 같은 모양). children 은 시안이 남아 있을 때만 보입니다. */
function LastProofRequest({ reuse, children }: { reuse: LastProofReuse; children: ReactNode }) {
  return (
    <div data-testid="admin-last-proof" className="mt-2 rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-2 text-[11px] leading-relaxed text-brand-900">
      <p className="font-bold">
        손님 요청: 지난번 확정 시안과 같게 (원 주문 <span className="num">{reuse.orderNumber}</span>
        {reuse.proof ? `, ${proofShortLabel(reuse.proof)}` : ''})
      </p>
      {reuse.proof ? (
        children
      ) : (
        <p className="text-[10px] text-rose-700">원래 주문의 시안 보관이 풀려 불러올 수 없어요. 새로 시안을 만들어 주세요.</p>
      )}
    </div>
  );
}

export function CardProofAdmin({
  reuse,
  order,
  logs,
  onUpload,
  onRequestDesign,
  onApprove,
  onNotice,
  onRefresh,
}: {
  order: OrderWithCustomer;
  logs: CardProofLog[];
  onRefresh: () => void;
  reuse?: LastProofReuse | null;
  onUpload: (orderId: string, input: CardProofUploadInput) => Promise<void>;
  onRequestDesign: (orderId: string, message: string) => Promise<void>;
  onApprove: (orderId: string, guideText: string) => Promise<void>;
  onNotice: (message: string) => void;
}) {
  if (isAiOrder(order)) {
    return <AiProofAdmin reuse={reuse} order={order} logs={logs} onApprove={onApprove} onNotice={onNotice} onRefresh={onRefresh} />;
  }
  return (
    <UploadedProofAdmin
      reuse={reuse}
      order={order}
      logs={logs}
      onUpload={onUpload}
      onRequestDesign={onRequestDesign}
      onApprove={onApprove}
      onNotice={onNotice}
      onRefresh={onRefresh}
    />
  );
}

/** 사장님 — 손님이 올린 파일·명함 사진으로 무엇을 바라는지 */
function CustomerFileNote({ order }: { order: OrderWithCustomer }) {
  if (isGoods(order.product)) {
    return (
      <div data-testid={`admin-goods-text-${order.orderNumber}`} className="mt-2 break-words rounded-lg bg-sun/20 px-2.5 py-2 text-[12px] leading-relaxed text-ink-900">
        <strong>{proofProductName(order.product)}에 넣을 내용</strong>
        {goodsNote(order.product, order.goodsText).map((line) => (
          <p key={line} className="whitespace-pre-line">
            {line}
          </p>
        ))}
        <p className="mt-1 font-semibold">만들지 않는 업종이 아닌지 먼저 확인해 주세요.</p>
      </div>
    );
  }
  const { fileUse, photoBase, design } = order.cardInfo ?? {};
  if (!fileUse && !photoBase) return null;
  return (
    <div data-testid={`admin-card-file-${order.orderNumber}`} className="mt-2 rounded-lg bg-sun/20 px-2.5 py-2 text-[12px] leading-relaxed text-ink-900">
      {fileUse && (
        <p>
          <strong>{design ? `손님이 ${cardFileUseLabel({ fileUse, design })}` : `올린 명함 파일 · ${CARD_FILE_USE[fileUse].label}`}</strong>
          <br />
          {design ? '[명함 파일] PDF가 인쇄용(재단 여유 1mm, CMYK, 글자 외곽선)이에요. 확인하고 그 파일을 시안으로 올려 주세요.' : fileUse === 'print' ? '파일을 확인하고 시안으로 올려 주세요.' : '시안이 올린 파일의 디자인 그대로인지, 바꿀 정보만 바뀌었는지 비교해 주세요.'}
        </p>
      )}
      {photoBase && (
        <p>
          <strong>명함 사진 바탕</strong> · {CARD_PHOTO_BASE_LABEL[photoBase]}
        </p>
      )}
    </div>
  );
}

/** 사장님 — AI 시안 (매장 PC가 만든 흐린 시안 확인 → 고객에게 보내기 → 확정 파일: 인쇄용·시안용) */
function AiProofAdmin({
  reuse,
  order,
  logs,
  onApprove,
  onNotice,
  onRefresh,
}: {
  reuse?: LastProofReuse | null;
  order: OrderWithCustomer;
  logs: CardProofLog[];
  onApprove: (orderId: string, guideText: string) => Promise<void>;
  onNotice: (message: string) => void;
  onRefresh: () => void;
}) {
  const link = useOrderLink(order.id);
  const [jobs, setJobs] = useState<AiProofJob[]>([]);
  const [pc, setPc] = useState<PcStatus>({ lastSeenAt: null, agent: null });
  const [note, setNote] = useState('');
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const info = order.cardInfo;
  const variants = latestVariants(logs);
  const confirmed = order.proofStatus === 'confirmed';
  const reviewing = order.proofStatus === 'pending_review';
  const pending = pendingJob(jobs);
  const repick = paperRepick(order, logs);
  const chosen = confirmed ? confirmedProof(order, logs) : null;
  const finalLog = [...logs].reverse().find((log) => log.kind === 'final') ?? null;
  const pcReady = Boolean(order.pcReadyAt || finalLog);
  const attachments = order.files.filter((file) => file.role === 'logo' || file.role === 'sample' || file.role === 'back');
  const online = pcOnline(pc.lastSeenAt);
  // 그 뒤에 같은 작업을 새로 맡겼으면 지난 실패는 보이지 않습니다.
  const lastFailed = [...jobs].reverse().find((job, index, rows) => (job.status === 'failed' || (job.error && job.status === 'queued')) && !rows.slice(0, index).some((next) => next.kind === job.kind));

  const load = useCallback(async () => {
    try {
      const [jobRows, status] = await Promise.all([store.listAiProofJobs(order.id), store.getPcStatus()]);
      setJobs(jobRows);
      setPc(status);
    } catch {
      /* 화면은 그대로 */
    }
  }, [order.id]);

  useEffect(() => {
    void load();
  }, [load, logs.length, order.proofStatus, order.files.length]);

  async function run(action: () => Promise<void>) {
    setError(null);
    setWorking(true);
    try {
      await action();
      await load();
      onRefresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '처리하지 못했어요.');
    } finally {
      setWorking(false);
    }
  }

  // 용지와 안 맞아 다시 골라야 한다는 알림도 누를 때만 보냅니다.
  async function notifyCustomer() {
    const sent = await store.notifyProofReady(order.id);
    if (sent) onNotice(`${sent.channel === 'alimtalk' ? '알림톡' : '메일'}로 알렸어요.`);
    else onNotice((await copyText(buildCardProofGuideText(order, logs, link))) ? '안내 문구를 복사해 두었으니 문자·카톡으로 보내 주세요.' : '안내 문구 복사는 실패했어요.');
  }

  // [확인 · 고객에게 보내기] — 고객에게 공개하고, 그다음 알림(메일 → 나중에 알림톡)을 보냅니다. 누를 때만 보냄.
  async function sendToCustomer() {
    await run(async () => {
      const guide = buildCardProofGuideText(order, logs, link);
      await onApprove(order.id, guide);
      let sent: { channel: string } | null = null;
      try {
        sent = await store.notifyProofReady(order.id);
      } catch (caught) {
        onNotice(`고객에게 공개했어요. 알림은 보내지 못했어요: ${caught instanceof Error ? caught.message : ''} — 안내 문구를 복사해 문자로 보내 주세요.`);
        return;
      }
      if (sent) {
        onNotice(`고객에게 공개하고 ${sent.channel === 'alimtalk' ? '알림톡' : '메일'}로 알렸어요. 고객은 링크를 누르면 시안 화면으로 바로 들어가요.`);
      } else {
        const ok = await copyText(guide);
        onNotice(ok ? '고객에게 공개했어요. (데모·메일 미설정) 안내 문구를 복사해 두었으니 문자·카톡으로 보내 주세요.' : '고객에게 공개했어요. 안내 문구 복사는 실패했어요.');
      }
    });
  }

  return (
    <div data-testid={`admin-card-proof-${order.orderNumber}`} className="min-w-0 rounded-xl border border-brand-200 bg-brand-50/40 px-3 py-3">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <p className="text-[12px] font-extrabold text-ink-900">
          AI 시안 관리 · {AI_PROOF_MODE_LABEL[info?.aiMode ?? 'auto']}
        </p>
        <div className="flex flex-wrap items-center gap-1.5">
          <ProofBadge order={order} />
          <span className="rounded-full bg-white px-2 py-1 text-[10px] font-bold text-ink-600 ring-1 ring-ink-200">
            고객 시안 {order.aiCreditsUsed}/{AI_PROOF.credits}회
          </span>
          <span
            data-testid="admin-pc-status"
            className={`rounded-full px-2 py-1 text-[10px] font-bold ring-1 ${online ? 'bg-mint/10 text-mint ring-mint/30' : 'bg-ink-50 text-ink-500 ring-ink-200'}`}
            title={pc.agent ?? undefined}
          >
            PC {online ? '연결됨' : pc.lastSeenAt ? `끊김 · 마지막 ${formatOrderDate(pc.lastSeenAt)}` : '연결 기록 없음'}
          </span>
        </div>
      </div>

      {reuse && (
        <LastProofRequest reuse={reuse}>
          <p className="text-[10px] text-brand-800">
            바뀐 부분이 있으면 요청 사항에 적혀 있어요. 이 요청은 아직 3060에 자동으로 가지 않아 새 시안이 만들어져요. 고객에게 보내기 전에 지난 시안과 같은지 꼭 비교해 주세요.
          </p>
          {reuse.proof && (
            <div className="mt-1.5 max-w-[240px]">
              <ProofPreview log={reuse.proof} testId="admin-last-proof-image" />
            </div>
          )}
        </LastProofRequest>
      )}

      <CustomerFileNote order={order} />

      {(info?.manualRequest || (info?.extraContacts?.length ?? 0) > 0 || attachments.length > 0) && (
        <div className="mt-2 rounded-lg bg-white px-2.5 py-2 text-[10.5px] leading-relaxed text-ink-600 ring-1 ring-ink-100">
          {info?.manualRequest && <p><strong className="text-ink-800">손님이 직접 정한 내용</strong> · {info.manualRequest}</p>}
          {(info?.extraContacts ?? []).length > 0 && (
            <p><strong className="text-ink-800">추가 연락처</strong> · {(info?.extraContacts ?? []).map((row) => `${EXTRA_CONTACT_LABEL[row.kind]} ${row.value}`).join(' · ')}</p>
          )}
          {attachments.length > 0 && <p><strong className="text-ink-800">첨부</strong> · {attachments.map((file) => file.fileName).join(', ')}</p>}
        </div>
      )}

      {pending && (
        <p data-testid="admin-ai-pending" className="mt-2 rounded-lg bg-white px-2.5 py-2 text-[10.5px] text-ink-700 ring-1 ring-ink-100">
          PC {AI_JOB_KIND_LABEL[pending.kind]} {AI_JOB_STATUS_LABEL[pending.status]}
          {pending.mode ? ` (${AI_PROOF_MODE_LABEL[pending.mode]})` : ''}
          {pending.note ? ` · ${pending.note}` : ''}
          {!online && ' — PC가 켜지면 자동으로 가져가요.'}
        </p>
      )}
      {repick && (
        <div data-testid="admin-proof-repick" className="mt-1.5 rounded-lg bg-sun/20 px-2.5 py-2 text-[12px] leading-relaxed text-ink-900">
          <p><strong>손님이 시안을 다시 골라야 해요.</strong> 고른 시안이 용지({cardSheetLabel(order.cardPaper)})와 안 맞아 확정을 풀고 시안 횟수 1회를 돌려줬어요.</p>
          <button
            type="button"
            data-testid="admin-notify-repick"
            disabled={working}
            onClick={() => void run(notifyCustomer)}
            className="mt-1.5 rounded-full bg-sun px-3.5 py-1.5 text-[12px] font-bold text-ink-900 disabled:opacity-40"
          >
            손님께 알리기
          </button>
        </div>
      )}
      {lastFailed?.error && (
        <p className="mt-1.5 rounded-lg bg-rose-50 px-2.5 py-1.5 text-[10.5px] font-semibold text-rose-700">
          PC 오류{lastFailed.status === 'failed' ? (lastFailed.attempts >= 3 ? '(3회 실패, 멈춤)' : '(멈춤)') : '(다시 시도 중)'}: {lastFailed.error}
        </p>
      )}

      {variants.length > 0 && !confirmed && (
        <div className="mt-2">
          <p className="text-[10.5px] font-semibold text-ink-700">
            {(() => {
              const sent = new Set(logs.filter((log) => log.kind === 'approve').map((log) => log.version ?? 0)).size;
              return reviewing ? `${sent + 1}차 시안` : `${sent}차 시안`;
            })()}{' '}
            {variants.length}장 {reviewing ? '· 고객 비공개 (확인 대기)' : '· 고객에게 공개됨'}
          </p>
          <div className="mt-1 grid grid-cols-2 gap-1.5 sm:grid-cols-4" data-testid="admin-ai-variants">
            {variants.map((log) => (
              <a key={log.id} href={log.proofUrl ?? '#'} target="_blank" rel="noreferrer" className="overflow-hidden rounded-lg border border-ink-100 bg-white">
                {log.proofUrl && <img src={log.proofUrl} alt={`시안 ${log.variant ?? 1}번`} className="h-auto w-full object-contain" />}
                <span className="block px-1.5 py-0.5 text-[10px] font-bold text-ink-600">{log.variant ?? 1}번</span>
              </a>
            ))}
          </div>
        </div>
      )}

      {confirmed && (
        <div className="mt-2 rounded-lg bg-mint/10 px-2.5 py-2 text-[10.5px] leading-relaxed text-mint">
          <p className="font-semibold">
            고객 확정 · {order.proofConfirmedAt ? formatOrderDate(order.proofConfirmedAt) : '-'}
            {(() => {
              const log = [...logs].reverse().find((row) => row.kind === 'confirm');
              return log?.variant ? ` (v${log.version} · ${log.variant}번)` : '';
            })()}
            {chosen && (chosen.proofUrl || chosen.retain) && (
              <RetainToggle
                retained={chosen.retain}
                consent={order.fileRetentionConsent}
                testId={`proof-retain-${order.orderNumber}`}
                onNotice={onNotice}
                onChange={async (retain) => {
                  await store.setProofRetain(chosen.id, retain);
                  onRefresh();
                }}
              />
            )}
          </p>
          <div className="mt-1.5 space-y-1.5" data-testid="admin-print-files">
            {!order.acceptedAt ? (
              <p data-testid="admin-print-waiting" className="font-semibold text-brand-700">
                위의 [접수]를 누르면 3060이 인쇄 파일(시안용·인쇄소용)을 만들어요.
              </p>
            ) : !pcReady ? (
              <p className="text-ink-600">3060이 고른 시안에 고객 정보를 넣어 확정 파일 2개(시안용·인쇄소용)를 만드는 중이에요.</p>
            ) : (
              <>
                {finalLog?.proofUrl && (
                  <img src={finalLog.proofUrl} alt="3060 확정 그림" data-testid="admin-final-image" className="max-h-[160px] w-auto max-w-full rounded-lg border border-ink-100 bg-white object-contain" />
                )}
                <p className="text-ink-700" data-testid="admin-pc-ready">
                  확정 파일 2개(시안용·인쇄소용)는 <strong>3060 '손님 주문'</strong>에서 받아요. 카피박스에는 올리지 않아요.
                  {order.pcReadyAt ? ` · 만든 시각 ${formatOrderDate(order.pcReadyAt)}` : ''}
                </p>
              </>
            )}
            {order.acceptedAt && (
              <p data-testid="admin-pc-received" className={`font-semibold ${order.pcReceivedAt ? 'text-mint' : 'text-ink-500'}`}>
                {order.pcReceivedAt ? `인쇄소에 넣음 · ${formatOrderDate(order.pcReceivedAt)} (3060에서 누름)` : '인쇄소에 넣기 전 — 3060에서 [접수함]을 누르면 여기에 표시돼요.'}
              </p>
            )}
            <p className="text-[10px] text-ink-500">
              공용 기준: 재단 여유 사방 {PROOF_PRINT_SPEC.bleedMm}mm · CMYK {PROOF_PRINT_SPEC.icc} · 검정 글자 {PROOF_PRINT_SPEC.blackText} · 잉크 {PROOF_PRINT_SPEC.maxInkPercent}% 이하 · {PROOF_PRINT_SPEC.minDpi}dpi 이상
            </p>
          </div>
        </div>
      )}

      {!confirmed && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid={`admin-approve-proof-${order.orderNumber}`}
            disabled={!reviewing || variants.length === 0 || working}
            onClick={() => void sendToCustomer()}
            className="rounded-lg bg-mint px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-mint/90 disabled:opacity-40"
          >
            확인 · 고객에게 보내기
          </button>
          <input
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="(선택) 다시 만들 때 PC에 줄 메모"
            className="field min-w-[160px] flex-1 !py-1.5 !text-[11px]"
          />
          <button
            type="button"
            data-testid={`admin-ai-redo-${order.orderNumber}`}
            disabled={working || Boolean(pending)}
            onClick={() => void run(async () => {
              await store.requestAiProofRedo(order.id, note.trim());
              setNote('');
              onNotice('PC에 다시 만들기를 요청했어요. 고객 시안 횟수는 줄지 않아요.');
            })}
            className="rounded-lg border border-ink-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-ink-700 transition hover:bg-ink-50 disabled:opacity-40"
          >
            다시 만들기 요청
          </button>
        </div>
      )}
      {store.runDemoPc && (
        <button
          type="button"
          data-testid="admin-demo-pc"
          disabled={working || !pending}
          onClick={() => void run(async () => {
            const count = await store.runDemoPc!();
            onNotice(count ? `데모 가짜 PC가 작업 ${count}건을 처리했어요.` : '처리할 작업이 없어요.');
          })}
          className="mt-2 rounded-lg border border-dashed border-ink-300 px-2.5 py-1.5 text-[10.5px] font-semibold text-ink-600 disabled:opacity-40"
        >
          (데모) 가짜 PC로 작업 처리하기
        </button>
      )}

      {error && (
        <p role="alert" className="mt-1.5 rounded-lg bg-white px-2.5 py-1.5 text-[10.5px] font-semibold text-rose-600">
          {error}
        </p>
      )}
      <details className="mt-2">
        <summary className="cursor-pointer text-[10px] font-semibold text-ink-500">시안 타임라인 {logs.length}건 · PC 작업 {jobs.length}건</summary>
        <ProofTimeline logs={logs.filter((log) => log.kind !== 'proof')} />
        <ol className="mt-1.5 space-y-1 text-[10px] text-ink-500">
          {jobs.map((job) => (
            <li key={job.id}>
              {formatOrderDate(job.createdAt)} · {AI_JOB_KIND_LABEL[job.kind]} {job.mode ? `(${AI_PROOF_MODE_LABEL[job.mode]})` : ''} · {AI_JOB_STATUS_LABEL[job.status]}
              {job.charged ? ' · 고객 1회' : ''}
              {job.error ? ` · ${job.error}` : ''}
            </li>
          ))}
        </ol>
      </details>
    </div>
  );
}

/** 사장님 — 시안 파일 직접 올리기 (예전 주문 기록용) */
function UploadedProofAdmin({
  reuse,
  order,
  logs,
  onUpload,
  onRequestDesign,
  onApprove,
  onNotice,
  onRefresh,
}: {
  order: OrderWithCustomer;
  logs: CardProofLog[];
  onRefresh: () => void;
  reuse?: LastProofReuse | null;
  onUpload: (orderId: string, input: CardProofUploadInput) => Promise<void>;
  onRequestDesign: (orderId: string, message: string) => Promise<void>;
  onApprove: (orderId: string, guideText: string) => Promise<void>;
  onNotice: (message: string) => void;
}) {
  const [uploading, setUploading] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const link = useOrderLink(order.id);
  const proof = latestProof(logs);
  const proofs = proofVersions(logs);
  const revisions = revisionLogs(logs);
  const confirmed = order.proofStatus === 'confirmed';
  const requested = order.proofStatus === 'requested' || order.proofStatus === 'revision_requested' || confirmed;
  const canApprove = Boolean(proof) && !requested;
  // 확정한 PDF 시안은 그대로 인쇄 파일이라 접수 전에는 내주지 않습니다. 그림 시안은 보기만 하는 것이라 그대로 둡니다.
  const locked = filesLocked(order) && proof !== null && !isImageProof(proof);
  const stepNo = confirmed ? 3 : requested ? 3 : proof ? 2 : order.proofStatus === 'design_requested' ? 1 : 0;

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const { fileUrl, fileType } = await proofFileToDataUrl(file);
      await onUpload(order.id, { fileName: file.name, fileType, fileUrl });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '시안을 올리지 못했어요.');
    } finally {
      setUploading(false);
    }
  }

  // 지난 시안을 이번 주문의 시안으로 다시 등록 — 이후 [확인·고객 링크]와 손님 OK는 평소와 같습니다.
  async function reuseLastProof() {
    const last = reuse?.proof;
    if (!last?.proofUrl) return;
    setError(null);
    setUploading(true);
    try {
      await onUpload(order.id, {
        fileName: last.proofFileName ?? `지난 시안 v${last.version ?? ''}`,
        fileType: last.proofFileType === 'pdf' ? 'pdf' : 'image',
        fileUrl: last.proofUrl,
      });
      onNotice(`${reuse?.orderNumber} 의 시안을 이번 주문 시안으로 올렸어요. 바뀐 내용(요청 사항)을 반영했는지 확인한 뒤 [확인 · 고객 링크]를 눌러 주세요.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '지난 시안을 올리지 못했어요.');
    } finally {
      setUploading(false);
    }
  }

  async function requestDesign() {
    setError(null);
    setWorking(true);
    try {
      const spec = buildCardProofRequestSpec(order, logs);
      const ok = await copyText(spec);
      await onRequestDesign(order.id, spec);
      onNotice(
        ok
          ? '시안 요청서를 복사하고 상태를 [시안 제작 요청]으로 바꿨어요. 3060에서 시안을 만들 때 붙여 넣으세요.'
          : '상태는 [시안 제작 요청]으로 바꿨어요. 요청서 복사는 브라우저 권한 때문에 실패했으니 다시 눌러 주세요.',
      );
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '시안 요청을 기록하지 못했어요.');
    } finally {
      setWorking(false);
    }
  }

  async function approve() {
    if (!proof) return;
    setError(null);
    setWorking(true);
    try {
      const guide = buildCardProofGuideText(order, logs, link);
      const ok = await copyText(guide);
      await onApprove(order.id, guide);
      // 고객 알림(메일 → 나중에 알림톡) — 사장님이 누른 지금만 보냅니다.
      const sent = await store.notifyProofReady(order.id).catch(() => null);
      if (sent) {
        onNotice(`시안 v${proof.version ?? 1}을 고객에게 공개하고 ${sent.channel === 'alimtalk' ? '알림톡' : '메일'}로 알렸어요.`);
        return;
      }
      onNotice(
        ok
          ? `시안 v${proof.version ?? 1}을 확인 처리하고 고객 시안 확인 링크를 열었어요. 안내 문구를 복사해 두었습니다.`
          : '고객 시안 확인 링크를 열었어요. 안내 문구 복사는 브라우저 권한 때문에 실패했으니 다시 눌러 주세요.',
      );
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '시안을 확인 처리하지 못했어요.');
    } finally {
      setWorking(false);
    }
  }

  async function copyGuide() {
    const ok = await copyText(buildCardProofGuideText(order, logs, link));
    onNotice(ok ? '시안 확인 안내 문구를 복사했어요. 문자·카톡에 붙여 넣으세요.' : '복사하지 못했어요. 브라우저 권한을 확인해 주세요.');
  }

  async function copySpec() {
    const ok = await copyText(buildCardProofRequestSpec(order, logs));
    onNotice(ok ? '시안 요청서를 복사했어요. 3060에서 시안을 만들 때 붙여 넣으세요.' : '복사하지 못했어요. 브라우저 권한을 확인해 주세요.');
  }

  const mail = buildCardProofMail(order, logs, link);

  function openMail() {
    window.location.href = mailtoHref(mail);
    if (!mail.to) {
      onNotice('고객 이메일이 없어 받는 사람을 직접 입력해야 합니다. 메일 창이 열리지 않으면 안내 문구 복사를 이용해 주세요.');
    } else {
      onNotice('메일 작성 창만 열었습니다. 시안을 직접 확인한 뒤 보내 주세요. (자동 발송 없음)');
    }
  }

  return (
    <div
      data-testid={`admin-card-proof-${order.orderNumber}`}
      className="min-w-0 rounded-xl border border-amber-200 bg-amber-50/40 px-3 py-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <p className="text-[12px] font-extrabold text-ink-900">{proofProductName(order.product)} 시안 관리</p>
        <div className="flex flex-wrap items-center gap-1.5">
          <ProofBadge order={order} />
          <span className="rounded-full bg-white px-2 py-1 text-[10px] font-bold text-ink-600 ring-1 ring-ink-200">
            수정 {revisionCounterLabel(order.proofRevisionCount)}
          </span>
        </div>
      </div>
      <CustomerFileNote order={order} />

      {reuse && (
        <LastProofRequest reuse={reuse}>
          <p className="text-[10px] text-brand-800">바뀐 부분이 있으면 요청 사항에 적혀 있어요. 그대로면 아래 버튼으로 바로 시안을 올리세요.</p>
          {!proof && (
            <button
              type="button"
              disabled={uploading}
              onClick={() => void reuseLastProof()}
              data-testid={`admin-reuse-proof-${order.orderNumber}`}
              className="mt-1.5 rounded-lg bg-brand-600 px-2.5 py-1.5 text-[11px] font-bold text-white disabled:opacity-60"
            >
              {uploading ? '올리는 중…' : '지난 시안을 이번 시안으로 올리기'}
            </button>
          )}
        </LastProofRequest>
      )}

      <ol className="mt-2 space-y-1 rounded-lg bg-white px-2.5 py-2 text-[10px] leading-relaxed text-ink-600 ring-1 ring-ink-100">
        {[
          '① 시안 제작 요청 — 고객 정보·분위기를 모아 3060에서 시안을 만들 때 쓸 요청서를 만듭니다.',
          '② 시안 등록 — 만든 시안 파일을 올립니다. (고객에게는 아직 비공개)',
          '③ 확인 · 고객 링크 발송 — 사장님이 [확인]을 눌러야 고객에게 시안 확인 링크가 열립니다.',
        ].map((line, index) => (
          <li key={line} className={index + 1 === stepNo ? 'font-bold text-ink-900' : undefined}>
            {line}
          </li>
        ))}
      </ol>

      {confirmed ? (
        <p className="mt-2 rounded-lg bg-mint/10 px-2.5 py-2 text-[10.5px] font-semibold text-mint">
          고객 확정 완료 · {order.proofConfirmedAt ? formatOrderDate(order.proofConfirmedAt) : '-'} (v
          {order.proofConfirmedVersion ?? '-'}) · {order.acceptedAt ? '인쇄 가능' : '[접수]를 누르면 파일을 받을 수 있어요'}
        </p>
      ) : requested ? (
        <p className="mt-2 rounded-lg bg-white px-2.5 py-2 text-[10.5px] leading-relaxed text-amber-900 ring-1 ring-amber-200">
          고객 시안 확인 링크가 열려 있습니다. 고객이 <strong className="font-bold">[시안 확정(OK)]</strong>를 누르면 접수할
          수 있어요.
        </p>
      ) : (
        <p className="mt-2 rounded-lg bg-white px-2.5 py-2 text-[10.5px] leading-relaxed text-amber-900 ring-1 ring-amber-200">
          시안을 등록해도 고객에게는 보이지 않습니다. <strong className="font-bold">[확인 · 고객 링크 발송]</strong>을 눌러야
          고객 시안 확인 링크가 열립니다.
        </p>
      )}

      <div className="mt-2">
        {locked ? <p className="rounded-lg bg-white px-3 py-2.5 text-[12px] font-bold text-brand-700">{FILES_LOCKED_TEXT}</p> : <ProofPreview log={proof} />}
        {proof && <p className="mt-1 text-[10px] text-ink-500">{proofVersionLabel(proof)}</p>}
      </div>

      {proofs.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5" data-testid="admin-proof-versions">
          {proofs.map((log) => (
            <span key={log.id} className="inline-flex items-center">
              {locked && !isImageProof(log) ? (
                <span className="px-2 py-1 text-[10px] font-semibold text-ink-500">v{log.version ?? '?'}</span>
              ) : (
                <a
                  href={log.proofUrl ?? '#'}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-lg border border-ink-200 bg-white px-2 py-1 text-[10px] font-semibold text-ink-700"
                >
                  v{log.version ?? '?'}
                </a>
              )}
              <RetainToggle
                retained={log.retain}
                consent={order.fileRetentionConsent}
                testId={`proof-retain-v${log.version ?? '0'}`}
                onNotice={onNotice}
                onChange={async (retain) => {
                  await store.setProofRetain(log.id, retain);
                  onRefresh();
                }}
              />
            </span>
          ))}
        </div>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          data-testid={`admin-request-design-${order.orderNumber}`}
          disabled={confirmed || working}
          onClick={() => void requestDesign()}
          className="rounded-lg border border-sun/70 bg-sun/30 px-2.5 py-1.5 text-[11px] font-bold text-ink-900 transition hover:bg-sun/40 disabled:opacity-40"
        >
          시안 제작 요청
        </button>
        <label
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-bold transition ${
            confirmed || uploading ? 'cursor-not-allowed bg-ink-100 text-ink-400' : 'bg-ink-900 text-white hover:bg-ink-800'
          }`}
        >
          <IconFile className="h-3.5 w-3.5" />
          {uploading ? '올리는 중…' : `시안 등록 (v${proofs.length + 1})`}
          <input
            type="file"
            accept="image/*,application/pdf"
            data-testid={`admin-proof-upload-${order.orderNumber}`}
            disabled={confirmed || uploading}
            onChange={(event) => {
              const file = event.target.files?.[0];
              void handleFile(file);
              event.target.value = '';
            }}
            className="sr-only"
          />
        </label>
        <button
          type="button"
          data-testid={`admin-approve-proof-${order.orderNumber}`}
          disabled={!canApprove || working}
          title={canApprove ? '시안을 확인하고 고객 시안 확인 링크를 엽니다.' : '등록된 시안이 있거나 이미 링크를 연 상태입니다.'}
          onClick={() => void approve()}
          className="rounded-lg bg-mint px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-mint/90 disabled:opacity-40"
        >
          확인 · 고객 링크 발송
        </button>
        <button
          type="button"
          data-testid={`admin-proof-guide-copy-${order.orderNumber}`}
          disabled={!proof}
          onClick={() => void copyGuide()}
          className="rounded-lg border border-ink-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-ink-700 transition hover:bg-ink-50 disabled:opacity-40"
        >
          안내 문구 복사
        </button>
        <button
          type="button"
          data-testid={`admin-proof-mail-${order.orderNumber}`}
          data-mailto={mailtoHref(mail)}
          disabled={!proof}
          onClick={openMail}
          className="rounded-lg border border-brand-300 bg-brand-50 px-2.5 py-1.5 text-[11px] font-bold text-brand-700 transition hover:bg-brand-100 disabled:opacity-40"
        >
          고객 메일 쓰기
        </button>
        <button
          type="button"
          data-testid={`admin-request-spec-${order.orderNumber}`}
          onClick={() => void copySpec()}
          className="rounded-lg border border-ink-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-ink-700 transition hover:bg-ink-50"
        >
          시안 요청서 복사
        </button>
      </div>
      <p className="mt-1.5 text-[9.5px] leading-relaxed text-ink-400">
        메일은 작성 창만 열립니다(자동 발송 없음). 고객 이메일: {order.customer?.email || '없음 · 메일 창에서 직접 입력'}
      </p>

      {revisions.length > 0 && (
        <div className="mt-2 rounded-lg bg-white px-2.5 py-2" data-testid={`admin-proof-revisions-${order.orderNumber}`}>
          <p className="text-[10px] font-bold text-ink-700">고객 수정 요청 원문 ({revisionCounterLabel(order.proofRevisionCount)})</p>
          <ul className="mt-1 space-y-1">
            {revisions.map((log, index) => (
              <li key={log.id} className="text-[10px] leading-relaxed text-ink-600">
                <span className="font-semibold text-ink-800">{index + 1}차</span> · {log.body}
                <span className="ml-1 text-ink-400">{formatOrderDate(log.createdAt)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-1.5 rounded-lg bg-white px-2.5 py-1.5 text-[10.5px] font-semibold text-rose-600">
          {error}
        </p>
      )}

      <details className="mt-2" open={logs.length > 0}>
        <summary className="cursor-pointer text-[10px] font-semibold text-ink-500">
          시안 타임라인 {logs.length}건 (덮어쓰지 않고 누적)
        </summary>
        <ProofTimeline logs={logs} />
      </details>
    </div>
  );
}
