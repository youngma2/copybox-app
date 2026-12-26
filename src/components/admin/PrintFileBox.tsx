import { useEffect, useMemo, useState } from 'react';
import { SIDES_LABEL } from '../../config/pricing';
import { FILES_LOCKED_TEXT } from '../../config/accept';
import { mixedPagesText } from '../../lib/describe';
import { pageListText } from '../../lib/page-list';
import { PageViewer, type PageView } from '../../lib/page-view';
import { bodyFiles, needsPrintFile, requestPrintFile, usePrintJob, type PrintJob } from '../../lib/print-file/queue';
import type { CheckKind } from '../../lib/print-file';
import type { OrderGap } from '../../lib/print-file/order-check';
import { store, type Order } from '../../lib/storage';

const KIND_LABEL: Record<CheckKind, string> = { pages: '쪽수·순서·크기', text: '글자', picture: '그림', color: '색' };

/** 인쇄용 파일이 원본과 무엇이 다른지 */
const MADE_TEXT = {
  gray: '인쇄용 파일은 바꾼 쪽만 흑백으로 만들고 나머지는 원본 그대로예요.',
  merged: '인쇄용 파일은 본문 파일들을 순서대로 합친 거예요.',
  both: '인쇄용 파일은 본문 파일들을 순서대로 합치고, 바꾼 쪽만 흑백으로 만든 거예요.',
};

function save(bytes: Uint8Array, name: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** 안료 잉크 혼합 주문 — 몇 쪽을 어떻게 뽑는지와, 그대로 뽑으면 되는 인쇄용 파일 */
export default function PrintFileBox({ order }: { order: Order }) {
  const job = usePrintJob(order.id);
  const [comparing, setComparing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const needed = needsPrintFile(order);
  const files = bodyFiles(order);
  const open = order.status === 'received' || order.status === 'printing';

  // 접수 전에는 컬러 쪽만 맞춰 보고 파일은 내주지 않습니다 (config/accept.ts).
  const accepted = Boolean(order.acceptedAt);
  const checkable = files.length > 0;
  const stopped = job?.status === 'different' || job?.status === 'gap' || job?.status === 'error';

  // 접수 전·인쇄 중인 주문은 누르기 전에 원본과 주문서를 맞춰 보고, 인쇄용 파일도 미리 만들어 둡니다.
  useEffect(() => {
    if (checkable && open) requestPrintFile(order);
  }, [checkable, open, order]);

  async function saveOriginals() {
    setError(null);
    try {
      for (const file of files) {
        const bytes = await store.readOrderFile(file);
        if (!bytes) throw new Error('원본 파일이 없어요.');
        save(bytes, files.length > 1 ? `${order.orderNumber}_원본${file.sortOrder}_${file.fileName}` : `${order.orderNumber}_원본_${file.fileName}`);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '내려받지 못했어요.');
    }
  }

  const button = 'min-h-11 rounded-xl px-3 text-[13px] font-bold disabled:opacity-60';
  const gray = order.grayPageList ?? [];
  return (
    <div data-testid="print-file" className="rounded-xl border border-brand-200 bg-brand-50/40 px-3 py-3">
      <p data-testid="print-file-summary" className="text-[16px] font-extrabold leading-snug text-ink-900">
        {mixedPagesText(order, 12)} · {SIDES_LABEL[order.sides]} · {order.copies}부
      </p>
      {gray.length > 0 && (
        <p data-testid="print-file-gray" className="mt-1 text-[13px] font-semibold text-ink-800">
          손님이 흑백으로 바꾼 쪽: {pageListText(gray, 20)}쪽
        </p>
      )}
      {files.length > 0 && (
        <>
          <p className="mt-1 text-[12px] leading-relaxed text-ink-700" data-testid="print-file-guide">
            {!needed
              ? job?.status === 'ready' || !open
                ? '바꿀 쪽이 없어요. 원본을 [컬러]로 놓고 그대로 인쇄하세요.'
                : '원본의 컬러 쪽이 주문서와 맞는지 확인한 뒤 인쇄하세요.'
              : `${MADE_TEXT[files.length > 1 ? (gray.length > 0 ? 'both' : 'merged') : 'gray']} [컬러]로 놓고 한 번에 인쇄하세요.`}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {accepted && (needed ? job?.status !== 'gap' : open && job?.status !== 'ready' && job?.status !== 'gap') && (
              <button
                type="button"
                data-testid="print-file-save"
                disabled={job?.status === 'waiting' || job?.status === 'working'}
                onClick={() => (job?.status === 'ready' && job.bytes ? save(job.bytes, `${order.orderNumber}_인쇄용.pdf`) : requestPrintFile(order, true))}
                className={`${button} ${stopped ? 'border border-ink-200 bg-white text-ink-700' : 'bg-brand-600 text-white'}`}
              >
                {buttonText(job, needed)}
              </button>
            )}
            {accepted && <button
              type="button"
              data-testid="print-file-original"
              onClick={() => void saveOriginals()}
              className={`${button} ${!needed || stopped ? 'bg-brand-600 text-white' : 'border border-ink-200 bg-white text-ink-800'}`}
            >
              원본 받기
            </button>}
            {job?.originals && (job.bytes || Boolean(job.gap?.colorPages.length)) && (
              <button type="button" data-testid="print-file-compare" onClick={() => setComparing(!comparing)} className={`${button} border border-ink-200 bg-white text-ink-800`}>
                {job.gap ? (comparing ? '그림 닫기' : '주문서에 없는 컬러 쪽 보기') : comparing ? '비교 닫기' : '원본과 나란히 보기'}
              </button>
            )}
          </div>
          {!accepted && <p data-testid="print-file-locked" className="text-[12px] font-bold text-brand-700">{FILES_LOCKED_TEXT}</p>}
          <JobNote job={job} order={order} needed={needed} />
          {error && <p role="alert" className="mt-2 text-[12px] font-semibold text-rose-600">{error}</p>}
          {comparing && job?.originals && (job.bytes || job.gap) && <Compare job={job} pages={order.pages} gray={gray} />}
        </>
      )}
    </div>
  );
}

function buttonText(job: PrintJob | undefined, needed: boolean): string {
  if (job?.status === 'ready') return '인쇄용 파일 받기';
  if (job?.status === 'waiting') return '차례를 기다리는 중…';
  if (job?.status === 'working') {
    if (!job.progress) return '원본을 읽는 중…';
    const percent = Math.floor((job.progress.done / Math.max(1, job.progress.total)) * 100);
    if (job.progress.step === 'scan') return `원본의 컬러 쪽을 세는 중 ${percent}%`;
    return job.progress.step === 'build' ? `만드는 중 ${percent}%` : `원본과 비교하는 중 ${percent}%`;
  }
  if (!needed) return job ? '다시 확인하기' : '컬러 쪽 확인하기';
  return job ? '다시 만들기' : '인쇄용 파일 만들기';
}

function JobNote({ job, order, needed }: { job: PrintJob | undefined; order: Order; needed: boolean }) {
  const gray = order.grayPageList ?? [];
  if (job?.status === 'gap' && job.gap) return <GapNote gap={job.gap} order={order} needed={needed} />;
  if (!needed) {
    if (job?.status === 'ready') {
      return <p data-testid="print-file-ok" className="mt-2 text-[12px] font-semibold text-mint">✓ 원본의 컬러 쪽을 다시 세어 보니 주문서와 맞아요.</p>;
    }
    if (job?.status !== 'error') return null;
    return (
      <p role="alert" data-testid="print-file-stop" className="mt-2 rounded-lg bg-rose-50 px-2.5 py-2 text-[12px] font-semibold leading-relaxed text-rose-700">
        컬러 쪽을 세지 못했어요. {job.message} 원본을 열어 컬러 {order.colorPages ?? 0}쪽이 맞는지 봐 주세요.
      </p>
    );
  }
  if (job?.status === 'ready') {
    return (
      <p data-testid="print-file-ok" className="mt-2 text-[12px] font-semibold text-mint">
        ✓ 쪽수·글자·그림·색을 프로그램 두 개로 원본과 비교해 모두 맞았어요.
      </p>
    );
  }
  if (job?.status !== 'different' && job?.status !== 'error') return null;
  const pages = [...new Set((job.failures ?? []).flatMap((row) => (row.page === null ? [] : [row.page])))];
  const kinds = [...new Set((job.failures ?? []).map((row) => KIND_LABEL[row.kind]))];
  return (
    <p role="alert" data-testid="print-file-stop" className="mt-2 rounded-lg bg-rose-50 px-2.5 py-2 text-[12px] font-semibold leading-relaxed text-rose-700">
      {job.status === 'different'
        ? `원본과 다른 곳이 있어서(${kinds.join(', ')}) 인쇄용 파일을 드리지 않아요${pages.length ? ` (${pageListText(pages, 12)}쪽)` : ''}.`
        : `인쇄용 파일을 만들지 못했어요. ${job.message}`}{' '}
      [원본 받기]로 받아{gray.length > 0 ? ` 프린터에서 ${pageListText(gray, 30)}쪽만 흑백으로 놓고` : ''} 인쇄해 주세요.
    </p>
  );
}

/** 원본이 주문서보다 많을 때 — 금액이 적게 계산됐을 수 있어 가장 크게 알립니다. */
function GapNote({ gap, order, needed }: { gap: OrderGap; order: Order; needed: boolean }) {
  const { colorPages, foundColor, foundPages } = gap;
  return (
    <div role="alert" data-testid="print-file-gap" className="mt-2 rounded-lg bg-rose-50 px-3 py-2.5 leading-relaxed text-rose-700">
      {colorPages.length > 0 && (
        <p className="text-[16px] font-extrabold">
          주문서보다 컬러 쪽이 많아요 ({order.colorPageList ? '' : '색 있는 쪽: '}{pageListText(colorPages, 12)}쪽)
        </p>
      )}
      {foundPages > order.pages && <p className="text-[16px] font-extrabold">주문서보다 쪽수가 많아요 (원본 {foundPages}쪽, 주문서 {order.pages}쪽)</p>}
      <p className="mt-1 text-[12px] font-semibold">
        {colorPages.length > 0 &&
          `원본에는 색 있는 쪽이 ${foundColor}쪽인데 주문서에는 컬러 ${order.colorPages ?? 0}쪽${order.grayPageList ? `, 흑백으로 바꾼 쪽 ${order.grayPageList.length}쪽` : ''}으로 적혀 있어요. `}
        금액이 적게 계산됐을 수 있으니 인쇄하기 전에 확인해 주세요.{needed && ' 그래서 인쇄용 파일은 드리지 않아요.'}
      </p>
    </div>
  );
}

/** 바뀐 쪽(과 다르다고 나온 쪽)을 원본과 나란히. 주문서보다 컬러가 많은 주문은 그 쪽의 원본만 보여 줍니다. */
function Compare({ job, pages, gray }: { job: PrintJob; pages: number; gray: number[] }) {
  const { bytes, originals, failures = [] } = job;
  const before = useMemo(() => new PageViewer(originals ?? []), [originals]);
  const after = useMemo(() => (bytes ? new PageViewer([{ raw: new File([bytes as BlobPart], '인쇄용.pdf'), pages }]) : null), [bytes, pages]);
  useEffect(() => () => (before.close(), after?.close()), [before, after]);
  const different = failures.flatMap((row) => (row.page === null ? [] : [row.page]));
  const list = job.gap?.colorPages ?? [...new Set([...different, ...gray])].sort((a, b) => a - b);
  const [at, setAt] = useState(0);
  const page = list[at] ?? 1;
  return (
    <div data-testid="print-file-pair" className="mt-3 rounded-xl border border-ink-200 bg-white p-2.5">
      <div className="mb-2 flex items-center justify-between text-[13px] font-bold text-ink-900">
        <button type="button" disabled={at === 0} onClick={() => setAt(at - 1)} className="min-h-10 px-2 text-brand-700 disabled:text-ink-300">이전</button>
        <span>
          {page}쪽 ({at + 1}/{Math.max(1, list.length)}){different.includes(page) && <span className="text-rose-600"> · 다름</span>}
        </span>
        <button type="button" disabled={at >= list.length - 1} onClick={() => setAt(at + 1)} className="min-h-10 px-2 text-brand-700 disabled:text-ink-300">다음</button>
      </div>
      <div className={after ? 'grid grid-cols-2 gap-2' : 'mx-auto max-w-[360px]'}>
        <Half viewer={before} page={page} label="원본" marked={!after} />
        {after && <Half viewer={after} page={page} label="인쇄용" />}
      </div>
    </div>
  );
}

function Half({ viewer, page, label, marked = false }: { viewer: PageViewer; page: number; label: string; marked?: boolean }) {
  const [shown, setShown] = useState<{ page: number; view: PageView | null }>({ page: 0, view: null });
  useEffect(() => {
    let alive = true;
    viewer.view(page).then(
      (view) => alive && setShown({ page, view }),
      () => alive && setShown({ page, view: null }),
    );
    return () => {
      alive = false;
    };
  }, [viewer, page]);
  return (
    <figure className="min-w-0">
      <figcaption className="mb-1 text-center text-[12px] font-bold text-ink-700">{label}</figcaption>
      {shown.page === page && shown.view ? (
        <div className="relative">
          <img src={shown.view.color} alt={`${label} ${page}쪽`} className="block w-full rounded-md border border-ink-200" />
          {marked &&
            shown.view.marks.map((mark, index) => (
              <span
                key={index}
                aria-hidden="true"
                className="absolute rounded border-2 border-rose-500"
                style={{ left: `${mark.left * 100}%`, top: `${mark.top * 100}%`, width: `${mark.width * 100}%`, height: `${mark.height * 100}%` }}
              />
            ))}
        </div>
      ) : (
        <p className="grid h-40 place-items-center rounded-md border border-ink-200 text-[12px] text-ink-500">{shown.page === page ? '그리지 못했어요' : '그리는 중…'}</p>
      )}
    </figure>
  );
}
