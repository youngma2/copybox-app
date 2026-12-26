import { useEffect, useRef, useState } from 'react';
import { AI_PROOF } from '../config/ai-proof';
import { PROOF_PROGRESS, PROOF_STAGES } from '../config/proof-progress';
import { proofProgressView, type ProofProgress, type ProofProgressView } from '../lib/proof-progress';
import { store } from '../lib/storage';
import type { Order } from '../lib/storage/types';

/** 손님 — 시안을 기다리는 동안 보는 칸. 진행 상태를 읽지 못하면 note 만 보입니다. */
export default function ProofProgressPanel({ order, note }: { order: Order; note: string }) {
  const [row, setRow] = useState<{ data: ProofProgress; at: number } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const finished = row !== null && ['done', 'failed', 'canceled'].includes(row.data.status);

  useEffect(() => {
    let stopped = false;
    let timer = 0;
    async function read() {
      let next: ProofProgress | null = null;
      let failed = false;
      if (!document.hidden) {
        try {
          next = await store.getProofProgress(order.id);
        } catch {
          failed = true; // 잠깐 끊긴 것이면 지난 상태를 그대로 두고 다시 읽습니다.
        }
        if (stopped) return;
        if (next) setRow({ data: next, at: Date.now() });
        if (next && ['done', 'failed', 'canceled'].includes(next.status)) return;
      }
      timer = window.setTimeout(() => void read(), failed ? PROOF_PROGRESS.pollMs * 4 : PROOF_PROGRESS.pollMs);
    }
    void read();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
    // 새 시안을 부탁하거나 사장님이 다시 만들면 주문이 새로 읽혀 처음부터 다시 봅니다.
  }, [order.id, order.proofStatus, order.aiCreditsUsed, order.updatedAt]);

  useEffect(() => {
    if (finished) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [finished]);

  const trade = (order.cardInfo?.industry ?? '').trim();
  const view = row
    ? proofProgressView(
        { ...row.data, ageSec: row.data.ageSec + Math.max(0, Math.floor((now - row.at) / 1000)) },
        trade.length <= 12 ? trade : '',
        new Date(now),
      )
    : null;

  return (
    <div className="mt-2 rounded-2xl bg-white px-4 py-3.5" data-testid={`card-proof-waiting-${order.orderNumber}`}>
      {view && row && <ProofProgressBar key={row.data.jobId} view={view} now={now} />}
      <p className={`text-[12px] leading-relaxed text-ink-600 ${view ? 'mt-2.5' : ''}`}>{note}</p>
    </div>
  );
}

/** 게이지와 문구 */
export function ProofProgressBar({ view, now }: { view: ProofProgressView; now: number }) {
  // 게이지는 뒤로 가지 않습니다 (실패해서 다시 만들어도).
  const top = useRef(0);
  top.current = Math.max(top.current, view.percent ?? 0);
  const percent = Math.round(top.current);
  // 단계가 바뀌면 첫 문구부터
  const key = `${view.kind}-${view.stage}-${view.phrases[0]}`;
  const since = useRef({ key, at: now });
  if (since.current.key !== key) since.current = { key, at: now };
  const phrase = view.phrases[Math.floor((now - since.current.at) / PROOF_PROGRESS.phraseMs) % view.phrases.length];
  const making = view.kind === 'making';
  const stage = making ? (PROOF_STAGES[view.stage] ?? '시작') : view.phrases[0];

  return (
    <div data-testid="proof-progress" data-kind={view.kind}>
      {making && (
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-[12px] font-bold text-brand-700">AI 시안 {AI_PROOF.previewCount}장 만드는 중</p>
          <p className="num shrink-0 text-[20px] font-extrabold leading-none text-brand-600" data-testid="proof-progress-percent">
            {percent}%
          </p>
        </div>
      )}
      <p
        key={phrase}
        data-testid="proof-progress-text"
        className={`break-words text-[16px] font-extrabold leading-snug text-ink-900 motion-safe:animate-fade-up ${making ? 'mt-1.5' : ''}`}
      >
        {phrase}
      </p>
      {making && (
        <>
          <div
            role="progressbar"
            aria-label="시안 만드는 중"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            aria-valuetext={stage}
            className="mt-3 h-3 overflow-hidden rounded-full bg-soft"
          >
            <div className="h-full rounded-full bg-brand-600 transition-[width] duration-1000 ease-linear" style={{ width: `${percent}%` }} />
          </div>
          <ol className="mt-2 grid grid-cols-3 gap-1 text-[12px]">
            {PROOF_STAGES.map((label, index) => (
              <li
                key={label}
                aria-current={index === view.stage ? 'step' : undefined}
                className={`${index === 1 ? 'text-center' : index === 2 ? 'text-right' : ''} ${
                  index === view.stage ? 'font-extrabold text-brand-700' : index < view.stage ? 'font-semibold text-ink-800' : 'text-ink-400'
                }`}
              >
                {label}
              </li>
            ))}
          </ol>
          {/* 남은 시간 줄은 늘 자리를 차지해 화면이 흔들리지 않게 합니다. */}
          <p className="num mt-2 min-h-[18px] text-[12px] font-semibold text-ink-600" data-testid="proof-progress-eta">
            {view.eta}
          </p>
        </>
      )}
      {/* 화면 읽어 주는 기능에는 단계가 바뀔 때만 */}
      <p className="sr-only" role="status">
        {stage}
      </p>
    </div>
  );
}
