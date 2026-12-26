import { Suspense, lazy, useEffect, useState } from 'react';
import type { Review } from '../lib/storage/types';
import type { CancelReason, CardProofLog, CardProofUploadInput, Customer, OrderWithCustomer, StatusHistory } from '../lib/storage/types';
import type { OrderStatus } from '../config/status';
import { hashParam } from '../lib/hash';
import { navigate, useHash } from '../lib/nav';
import AdminOrders from './admin/AdminOrders';
import AdminQuestions from './admin/AdminQuestions';
import AdminCustomers from './admin/AdminCustomers';
import AdminDashboard from './admin/AdminDashboard';
import AdminBackup from './admin/AdminBackup';
import ParcelAccuracy from './admin/ParcelAccuracy';
import { DbBackupAlert, useDbBackupStatus } from './admin/DbBackupStatus';
import { BusyMonthAlert } from './admin/BusyMonth';
import { FileVaultAlert, useFileVaultStatus } from './admin/FileVault';
import { OrderMirrorAlert, useOrderMirrorStatus } from './admin/OrderMirror';
import { AdminReviews } from './Reviews';
import { IconShield } from './Icons';

const AdminTemplates = lazy(() => import('./admin/AdminTemplates'));

interface AdminSectionProps {
  orders: OrderWithCustomer[];
  customers: Customer[];
  history: StatusHistory[];
  reviews: Review[];
  loading: boolean;
  storeMode: 'demo' | 'supabase';
  busyOrderId: string | null;
  onStatusChange: (orderId: string, status: OrderStatus) => void;
  onConfirmPayment: (orderId: string) => void;
  onCancelOrder: (orderId: string, reason: CancelReason) => void;
  onRefuseCancel: (orderId: string, body: string) => void;
  onAddPhoto: (orderId: string, dataUrls: string[]) => Promise<void>;
  onReadyNotice: (orderId: string) => Promise<void>;
  onRemovePhoto: (orderId: string, photoId: string) => Promise<void>;
  proofLogs: CardProofLog[];
  onUploadProof: (orderId: string, input: CardProofUploadInput) => Promise<void>;
  onRequestDesign: (orderId: string, message: string) => Promise<void>;
  onApproveProof: (orderId: string, guideText: string) => Promise<void>;
  onRefresh: () => void;
  onSeed: () => void;
  onSetReviewVisibility: (reviewId: string, visible: boolean) => void;
  onReplyReview: (reviewId: string, reply: string) => void;
  /** 답글을 달거나 [확인함]을 눌러 답할 문의가 없어진 주문 */
  onAnswered: (orderId: string) => void;
  onNotice: (message: string) => void;
}

type AdminTab = 'orders' | 'questions' | 'customers' | 'dashboard' | 'templates' | 'parcel' | 'reviews' | 'backup';

const TABS: { id: AdminTab; label: string; short: string }[] = [
  { id: 'orders', label: '주문 관리', short: '주문' },
  { id: 'questions', label: '문의 게시판', short: '문의' },
  { id: 'customers', label: '고객 DB', short: '고객' },
  { id: 'dashboard', label: '매출 대시보드', short: '매출' },
  { id: 'templates', label: '명함 템플릿', short: '템플릿' },
  { id: 'parcel', label: '택배 예측', short: '택배' },
  { id: 'reviews', label: '리뷰 관리', short: '리뷰' },
  { id: 'backup', label: '백업', short: '백업' },
];

export default function AdminSection({
  orders,
  customers,
  history,
  reviews,
  loading,
  storeMode,
  busyOrderId,
  onStatusChange,
  onConfirmPayment,
  onCancelOrder,
  onRefuseCancel,
  onAddPhoto,
  onReadyNotice,
  onRemovePhoto,
  proofLogs,
  onUploadProof,
  onRequestDesign,
  onApproveProof,
  onRefresh,
  onSeed,
  onSetReviewVisibility,
  onReplyReview,
  onAnswered,
  onNotice,
}: AdminSectionProps) {
  // 새 문의 알림 메일 링크(#/admin?order=주문번호&ask=1) — 문의 게시판에서 그 글을 펼칩니다.
  const hash = useHash();
  const linkedQuestion = hashParam('ask', hash) === null ? null : hashParam('order', hash);
  const [tab, setTab] = useState<AdminTab>(linkedQuestion ? 'questions' : 'orders');
  useEffect(() => {
    if (linkedQuestion) setTab('questions');
  }, [linkedQuestion]);
  const waiting = orders.filter((order) => order.needsReply).length;
  const dbBackup = useDbBackupStatus();
  const orderMirror = useOrderMirrorStatus();
  const fileVault = useFileVaultStatus();

  return (
    <section className="container-page py-10 max-lg:pt-3 sm:py-14">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold tracking-[0.18em] text-brand-600">ADMIN</p>
          <h1 className="mt-2 text-[26px] font-extrabold tracking-tight text-ink-900 sm:text-[32px]">사장님 관리자</h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-ink-600">
            결제가 끝난 주문만 모아 봅니다. 주문·결제·보관 사진·메시지·고객 DB·매출을 한곳에서 관리하세요.
          </p>
        </div>
        <span className="rounded-full border border-ink-200 bg-white px-3 py-1 text-[11px] font-semibold text-ink-400">
          {storeMode === 'demo' ? '시안 · 이 브라우저에 저장된 주문' : 'Supabase · 사장님 계정(RLS)'}
        </span>
      </div>

      <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2.5 text-[11px] leading-relaxed text-amber-800">
        <IconShield className="mt-px h-4 w-4 shrink-0" />
        <p>
          운영 전환 시에는 단순 PIN 대신 <strong className="font-bold">사장님 계정 인증 + 2단계 인증(MFA)</strong>과
          <code className="mx-0.5 rounded bg-white/70 px-1">staff_members</code> 권한 검증을 씁니다.
          {storeMode === 'demo' ? ' 지금은 시안 모드라 이 브라우저에 저장된 주문만 보입니다.' : ' 사장님 계정으로 로그인된 상태입니다.'}
        </p>
      </div>

      <DbBackupAlert loaded={dbBackup} />
      <OrderMirrorAlert loaded={orderMirror} />
      <FileVaultAlert loaded={fileVault} />
      <BusyMonthAlert orders={orders} />

      <div className="mt-4 flex gap-1 overflow-x-auto border-b border-ink-100 pb-px" role="tablist" aria-label="관리자 메뉴">
        {TABS.map((item) => {
          const active = tab === item.id;
          const count =
            item.id === 'orders' ? orders.length : item.id === 'customers' ? customers.length : item.id === 'reviews' ? reviews.length : 0;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`admin-tab-${item.id}`}
              onClick={() => setTab(item.id)}
              className={`shrink-0 rounded-t-lg border-b-2 px-3 py-2.5 text-[12px] font-bold transition ${
                active
                  ? 'border-brand-600 text-brand-700'
                  : 'border-transparent text-ink-500 hover:bg-ink-50 hover:text-ink-800'
              }`}
            >
              <span className="hidden sm:inline">{item.label}</span>
              <span className="sm:hidden">{item.short}</span>
              {count > 0 && <span className="num ml-1 text-[10px] font-semibold text-ink-400">{count}</span>}
              {item.id === 'questions' && waiting > 0 && (
                <span data-testid="admin-tab-needs-reply" className="ml-1.5 rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  답변 대기 {waiting}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="mt-4">
        {tab === 'orders' && (
          <AdminOrders
            orders={orders}
            history={history}
            loading={loading}
            storeMode={storeMode}
            busyOrderId={busyOrderId}
            onStatusChange={onStatusChange}
            onConfirmPayment={onConfirmPayment}
            onCancelOrder={onCancelOrder}
            onRefuseCancel={onRefuseCancel}
            onAddPhoto={onAddPhoto}
            onReadyNotice={onReadyNotice}
            onRemovePhoto={onRemovePhoto}
            proofLogs={proofLogs}
            onUploadProof={onUploadProof}
            onRequestDesign={onRequestDesign}
            onApproveProof={onApproveProof}
            onRefresh={onRefresh}
            onSeed={onSeed}
            onAnswered={onAnswered}
            onNotice={onNotice}
          />
        )}
        {tab === 'questions' && (
          <AdminQuestions
            orders={orders}
            linkedOrder={linkedQuestion}
            onShowOrder={(orderNumber) => {
              navigate(`#/admin?order=${encodeURIComponent(orderNumber)}`);
              setTab('orders');
            }}
            onRefresh={onRefresh}
            onAnswered={onAnswered}
            onNotice={onNotice}
          />
        )}
        {tab === 'customers' && <AdminCustomers customers={customers} orders={orders} onAnswered={onAnswered} onNotice={onNotice} />}
        {tab === 'dashboard' && <AdminDashboard orders={orders} />}
        {tab === 'templates' && (
          <Suspense fallback={null}>
            <AdminTemplates />
          </Suspense>
        )}
        {tab === 'parcel' && <ParcelAccuracy orders={orders} />}
        {tab === 'backup' && (
          <AdminBackup
            orders={orders}
            customers={customers}
            history={history}
            reviews={reviews}
            proofLogs={proofLogs}
            dbBackup={dbBackup}
            orderMirror={orderMirror}
            fileVault={fileVault}
            onNotice={onNotice}
          />
        )}
        {tab === 'reviews' && (
          <AdminReviews
            reviews={reviews}
            customers={customers}
            onVisibility={onSetReviewVisibility}
            onReply={onReplyReview}
          />
        )}
      </div>
    </section>
  );
}
