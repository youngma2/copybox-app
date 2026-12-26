import { useState } from 'react';
import { DbBackupCard, type useDbBackupStatus } from './DbBackupStatus';
import { FileVaultCard, type useFileVaultStatus } from './FileVault';
import { OrderMirrorCard, type useOrderMirrorStatus } from './OrderMirror';
import { fileSize, isoDate, won } from '../../lib/format';
import { describeOrderOptions, formatDateLabel } from '../../lib/describe';
import { formatOrderDate } from '../../lib/order';
import { orderFileLabel, sortOrderFiles } from '../../lib/order-files';
import { ORDER_STATUS_LABEL, PAYMENT_STATUS_LABEL } from '../../config/status';
import { pickupText } from '../../config/delivery';
import { store, type BackupFile, type CardProofLog, type Customer, type OrderWithCustomer, type Review, type StatusHistory } from '../../lib/storage';

interface AdminBackupProps {
  orders: OrderWithCustomer[];
  customers: Customer[];
  history: StatusHistory[];
  reviews: Review[];
  proofLogs: CardProofLog[];
  dbBackup: ReturnType<typeof useDbBackupStatus>;
  orderMirror: ReturnType<typeof useOrderMirrorStatus>;
  fileVault: ReturnType<typeof useFileVaultStatus>;
  onNotice: (message: string) => void;
}

/** 브라우저에서 파일로 저장합니다. */
function saveText(name: string, text: string, type: string) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** 주문 내역 CSV — 엑셀에서 한글이 깨지지 않도록 BOM 을 붙입니다. 취소 주문도 이력으로 남깁니다. */
function ordersCsv(orders: OrderWithCustomer[]): string {
  const header = [
    '주문번호', '주문일시', '상태', '결제', '상품·옵션', '수령', '주소', '요청사항',
    '손님', '연락처', '이메일', '인쇄비', '표지', '제본비', '할인', '택배비', '포장비', '총액', '매출 반영 금액', '첨부파일', '파일 파기 예정', '파일 보관 동의', '보관(파기 예외) 파일',
  ];
  const rows = orders.map((order) => [
    order.orderNumber,
    formatOrderDate(order.createdAt),
    ORDER_STATUS_LABEL[order.status],
    PAYMENT_STATUS_LABEL[order.paymentStatus],
    describeOrderOptions(order),
    pickupText(order),
    order.address ?? '',
    order.customerRequest ?? '',
    order.customer?.name ?? '',
    order.customer?.phone ?? '',
    order.customer?.email ?? '',
    order.printCost,
    order.coverCost,
    order.bindingUnitPrice * order.copies,
    order.discount,
    order.shippingFee,
    order.packagingFee,
    order.totalPrice,
    order.status === 'canceled' ? 0 : order.totalPrice,
    sortOrderFiles(order.files)
      .map((file) => `${orderFileLabel(file, order.files.filter((row) => row.role === 'cover').length, order.product)}: ${file.fileName}`)
      .join(' / '),
    order.pdfPurgeAt ? formatDateLabel(order.pdfPurgeAt) : '',
    order.fileRetentionConsent ? '동의' : '',
    order.files.filter((file) => file.retain).map((file) => file.fileName).join(' / '),
  ]);
  return '﻿' + [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
}

const wait = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

export default function AdminBackup({ orders, customers, history, reviews, proofLogs, dbBackup, orderMirror, fileVault, onNotice }: AdminBackupProps) {
  const today = new Date();
  const [from, setFrom] = useState(isoDate(new Date(today.getFullYear(), today.getMonth(), 1)));
  const [to, setTo] = useState(isoDate(today));
  const [files, setFiles] = useState<BackupFile[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const stamp = isoDate(today);

  function exportJson() {
    const payload = {
      exportedAt: new Date().toISOString(),
      mode: store.mode,
      note: '카피박스 주문 내역 전체 백업 (주문·손님·상태 이력·리뷰·명함 시안 기록). 파일 원본은 [파일 백업]에서 따로 받습니다.',
      orders,
      customers,
      statusHistory: history,
      reviews,
      cardProofLogs: proofLogs,
    };
    saveText(`copybox-backup-${stamp}.json`, JSON.stringify(payload, null, 2), 'application/json');
    onNotice(`주문 ${orders.length}건·손님 ${customers.length}명을 JSON 으로 저장했어요.`);
  }

  function exportCsv() {
    saveText(`copybox-orders-${stamp}.csv`, ordersCsv(orders), 'text/csv;charset=utf-8');
    onNotice(`주문 ${orders.length}건을 CSV(엑셀용)로 저장했어요.`);
  }

  async function loadFiles() {
    setBusy(true);
    try {
      // 끝 날짜는 그날 하루를 포함하도록 다음 날 0시 전까지로 잡습니다.
      const end = new Date(`${to}T00:00:00`);
      end.setDate(end.getDate() + 1);
      const rows = await store.listBackupFiles({
        from: new Date(`${from}T00:00:00`).toISOString(),
        to: end.toISOString(),
      });
      setFiles(rows);
    } catch (error) {
      onNotice(error instanceof Error ? error.message : '파일 목록을 불러오지 못했어요.');
    } finally {
      setBusy(false);
    }
  }

  async function downloadAll() {
    if (!files?.length) return;
    setBusy(true);
    try {
      for (let index = 0; index < files.length; index += 1) {
        setProgress(`${index + 1} / ${files.length}`);
        const link = document.createElement('a');
        link.href = files[index].url;
        link.download = files[index].downloadName;
        document.body.appendChild(link);
        link.click();
        link.remove();
        // 브라우저가 여러 파일 내려받기를 막지 않도록 간격을 둡니다.
        await wait(1500);
      }
      onNotice(`파일 ${files.length}개 내려받기를 시작했어요. 브라우저가 묻는다면 '여러 파일 다운로드 허용'을 눌러 주세요.`);
    } finally {
      setProgress(null);
      setBusy(false);
    }
  }

  const totalBytes = (files ?? []).reduce((sum, file) => sum + (file.fileSize ?? 0), 0);

  return (
    <div className="space-y-4" data-testid="admin-backup">
      <DbBackupCard loaded={dbBackup} />
      <OrderMirrorCard loaded={orderMirror} onNotice={onNotice} />
      <FileVaultCard loaded={fileVault} />

      <section className="card p-4">
        <h2 className="text-[15px] font-extrabold text-ink-900">주문 내역 백업</h2>
        <p className="mt-1 text-[11px] leading-relaxed text-ink-500">
          지금 관리자 화면에 불러온 주문 {orders.length}건·손님 {customers.length}명을 내 컴퓨터에 저장합니다.
          취소된 주문도 이력으로 들어가고, CSV 의 ‘매출 반영 금액’에서는 0원으로 표시됩니다.
          여기서 받은 파일로는 DB를 되살릴 수 없어요. 되살리기는 위의 DB 전체 백업으로 합니다.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={exportCsv} className="btn-primary !py-2 !text-[12px]" data-testid="backup-csv">
            CSV 받기 (엑셀)
          </button>
          <button type="button" onClick={exportJson} className="btn-ghost !py-2 !text-[12px]" data-testid="backup-json">
            전체 JSON 받기 (보관용)
          </button>
        </div>
      </section>

      <section className="card p-4">
        <h2 className="text-[15px] font-extrabold text-ink-900">손님 파일 직접 받기</h2>
        {!store.filesEnabled ? (
          <p className="mt-1 text-[11px] leading-relaxed text-ink-500">
            파일 보관함(Cloudflare R2)이 연결되면 기간을 골라 손님 파일을 한 번에 받을 수 있어요. 지금은 파일 이름·크기만 기록됩니다.
          </p>
        ) : (
          <>
            <p className="mt-1 text-[11px] leading-relaxed text-ink-500">
              아직 파일 보관함(R2)에 있는 파일을 주문일 기준으로 골라 ‘주문번호_파일명’으로 받습니다. 3060·NAS로 옮긴 파일과 아직 [접수]하지 않은 주문의 파일은 나오지 않아요. 내려받기 주소는 1시간 동안 쓸 수 있어요.
            </p>
            <p className="mt-1 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[10.5px] leading-relaxed text-amber-800">
              손님에게 ‘출고·배송 완료 4개월 뒤 원본 파기’로 안내하고 있어요. 받은 사본도 각 파일의 파기 예정일에 함께 지워 주세요. 단, [보관] 표시된 파일은 손님 동의로 마지막 주문 3년 뒤까지 보관합니다.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} className="field !w-auto !py-1.5 !text-[11px]" />
              <span className="text-[11px] text-ink-400">~</span>
              <input type="date" value={to} onChange={(event) => setTo(event.target.value)} className="field !w-auto !py-1.5 !text-[11px]" />
              <button type="button" disabled={busy} onClick={() => void loadFiles()} className="btn-ghost !py-1.5 !text-[11px]" data-testid="backup-load-files">
                목록 불러오기
              </button>
              {files && files.length > 0 && (
                <button type="button" disabled={busy} onClick={() => void downloadAll()} className="btn-primary !py-1.5 !text-[11px]" data-testid="backup-download-all">
                  {progress ? `받는 중 ${progress}` : `전부 받기 (${files.length}개 · ${fileSize(totalBytes)})`}
                </button>
              )}
            </div>
            {files && (
              <ul className="mt-3 divide-y divide-ink-100 text-[11px]">
                {files.length === 0 && <li className="py-2 text-ink-400">이 기간에 파일 보관함에 남은 파일이 없어요. 끝난 주문의 파일은 3060·NAS에 있어요.</li>}
                {files.map((file) => (
                  <li key={file.id} className="flex flex-wrap items-center justify-between gap-1 py-2">
                    <span className="min-w-0 break-all">
                      <span className="num font-bold text-ink-800">{file.orderNumber}</span> · {file.customerName} · {file.fileName}
                      {file.fileSize ? ` · ${fileSize(file.fileSize)}` : ''}
                      <span className="block text-[10px] text-ink-400">
                        {file.retain
                          ? '보관(파기 예외) — 손님 동의로 재주문용 보관'
                          : file.purgeAt
                            ? `${formatDateLabel(file.purgeAt)} 파기 예정`
                            : '출고·배송 완료 4개월 뒤 파기'}
                      </span>
                    </span>
                    <a href={file.url} download={file.downloadName} className="rounded-md border border-ink-200 px-2 py-1 font-bold text-brand-700 hover:bg-ink-50">
                      받기
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </section>

      <p className="text-[10px] text-ink-400">합계 참고: 매출 반영 {won(orders.reduce((sum, order) => sum + (order.status === 'canceled' ? 0 : order.totalPrice), 0))}</p>
    </div>
  );
}
