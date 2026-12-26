/**
 * 인쇄용 파일 미리 만들기 — 관리 화면을 열어 두면 주문마다 하나씩 차례로 만들어 둡니다.
 * 손님 파일이므로 브라우저 저장소에는 남기지 않고 이 화면의 메모리에만 둡니다(새로 고치면 다시 만듦).
 */
import { useSyncExternalStore } from 'react';
import { store, type Order } from '../storage';
import { makePrintFile, type CheckFailure, type PrintFileProgress } from './index';
import { findOrderGap, scanOriginals, type OrderGap } from './order-check';

export interface PrintJob {
  /** gap 은 원본이 주문서보다 많은 주문 — 인쇄용 파일을 만들지 않습니다. bytes 없는 ready 는 확인만 한 주문입니다. */
  status: 'waiting' | 'working' | 'ready' | 'different' | 'gap' | 'error';
  progress?: PrintFileProgress;
  /** 만든 파일 — different 는 어디가 다른지 보여 주는 데만 씁니다 */
  bytes?: Uint8Array;
  originals?: { raw: File; pages: number }[];
  failures?: CheckFailure[];
  gap?: OrderGap;
  message?: string;
}

/** 미리 만들어 두는 크기의 한도 — 넘으면 [만들기]를 눌러야 만듭니다. */
const KEEP_BYTES = 400 * 1024 * 1024;

const jobs = new Map<string, PrintJob>();
const listeners = new Set<() => void>();
let line: Promise<void> = Promise.resolve();

function set(orderId: string, job: PrintJob) {
  jobs.set(orderId, job);
  listeners.forEach((listener) => listener());
}

export function usePrintJob(orderId: string): PrintJob | undefined {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => jobs.get(orderId),
  );
}

export function bodyFiles(order: Order) {
  return order.files.filter((file) => file.role === 'body').sort((a, b) => a.sortOrder - b.sortOrder);
}

/** 원본을 그대로 뽑으면 안 되는 주문 — 흑백으로 바꿀 쪽이 있거나 본문 PDF가 여러 개 */
export function needsPrintFile(order: Order): boolean {
  const files = bodyFiles(order);
  return Boolean(order.colorPageList) && files.length > 0 && (Boolean(order.grayPageList) || files.length > 1);
}

const heldBytes = () =>
  [...jobs.values()].reduce((sum, job) => sum + (job.bytes?.length ?? 0) + (job.originals ?? []).reduce((all, file) => all + file.raw.size, 0), 0);

/** 만들기를 줄 세웁니다. force 가 아니면 이미 만들었거나 메모리가 많이 찼을 때 건너뜁니다. */
export function requestPrintFile(order: Order, force = false): void {
  const now = jobs.get(order.id)?.status;
  if (now === 'waiting' || now === 'working' || (now && !force)) return;
  if (!force && heldBytes() > KEEP_BYTES) return;
  // 직접 눌렀는데 메모리가 찼으면 먼저 만든 것부터 비웁니다. 비운 주문은 다시 만들 수 있습니다.
  for (const [id, job] of jobs) {
    if (heldBytes() <= KEEP_BYTES) break;
    if (id !== order.id && job.status !== 'waiting' && job.status !== 'working') jobs.delete(id);
  }
  set(order.id, { status: 'waiting' });
  line = line.then(() => run(order));
}

async function run(order: Order): Promise<void> {
  try {
    set(order.id, { status: 'working' });
    const files: Uint8Array[] = [];
    const raws: File[] = [];
    for (const file of bodyFiles(order)) {
      if (!/\.pdf$/i.test(file.fileName)) throw new Error('PDF가 아닌 파일이 있어요.');
      const bytes = await store.readOrderFile(file, !order.acceptedAt);
      if (!bytes) throw new Error('원본 파일이 없어요.');
      files.push(bytes);
      raws.push(new File([bytes as BlobPart], file.fileName, { type: 'application/pdf' }));
    }
    const { colored, pageCounts, pages } = await scanOriginals(raws, (done, total) =>
      set(order.id, { status: 'working', progress: { step: 'scan', done, total } }),
    );
    const originals = raws.map((raw, index) => ({ raw, pages: pageCounts[index] }));
    const gap = findOrderGap(order, colored, pages);
    if (gap) {
      set(order.id, { status: 'gap', gap, originals });
      return;
    }
    if (!needsPrintFile(order)) {
      set(order.id, { status: 'ready' });
      return;
    }
    const { ok, bytes, failures } = await makePrintFile(files, order.grayPageList ?? [], (progress) =>
      set(order.id, { status: 'working', progress }),
    );
    set(order.id, { status: ok ? 'ready' : 'different', bytes, originals, failures });
  } catch (error) {
    set(order.id, { status: 'error', message: error instanceof Error ? error.message : '파일을 만들지 못했어요.' });
  }
}
