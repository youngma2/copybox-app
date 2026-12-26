import { useCallback, useEffect, useRef, useState } from 'react';
import type { AiProofMode } from './config/ai-proof';
import { clearAiUses } from './lib/ai-uses';
import { resetCounted } from './lib/logo-rank';
import { reusableProof } from './lib/reorder';
import BottomNav from './components/BottomNav';
import GuideView from './components/GuideView';
import Header from './components/Header';
import PriceView from './components/PriceView';
import PrivacyPolicy from './components/PrivacyPolicy';
import SiteFooter from './components/SiteFooter';
import TermsView from './components/TermsView';
import LoginModal from './components/LoginModal';
import HistorySection from './components/HistorySection';
import OrderLookup from './components/OrderLookup';
import QuestionBoard from './components/QuestionBoard';
import AdminSection from './components/AdminSection';
import StaffLogin from './components/StaffLogin';
import NoticePopup from './components/NoticePopup';
import { PROVIDER_LABEL, type LoginProvider } from './lib/auth';
import { clearAddresses } from './lib/address-book';
import { rememberLastLogin } from './lib/last-login';
import { phoneDigits, type OrderFormValues } from './lib/order';
import type { ProductKind } from './config/pricing';
import { hashParam, hashPath, withParam } from './lib/hash';
import { navigate, useHash } from './lib/nav';
import { saveGuestOrder, savedGuestOrder } from './lib/order-link';
import { openPaymentWindow, paymentReturn, settleReturn, type PaymentReturn } from './lib/payment';
import { guideTabFromHash, hashForLegalTab, hashForView, isProductView, priceItemFromHash, termsTabFromHash, viewFromHash, type View } from './lib/routing';
import { PRODUCT_MODULES, productMeta, productModule } from './products/registry';
import type { ProductOrderDraft, ReorderSignal } from './products/types';
import {
  STORE_MODE_LABEL,
  store,
  storeMode,
  type Customer,
  type GuestOrder,
  type Order,
  type OrderStatus,
  type OrderWithCustomer,
  type Review,
  type StatusHistory,
} from './lib/storage';
import { ORDER_STATUS_LABEL } from './config/status';
import { CANCEL_DONE_TEXT } from './lib/cancel';
import type { CancelReason, CardProofLog, CardProofUploadInput } from './lib/storage/types';

const askHash = (orderNumber: string) => withParam('#/ask', 'order', orderNumber);

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : '잠시 후 다시 시도해 주세요.';
}

export default function App() {
  const hash = useHash();
  const view = viewFromHash(hash);
  /** 마지막으로 본 상품 — 가격표·안내를 보고 와도 올린 파일과 적던 내용이 남도록 화면을 숨겨만 둡니다. */
  const [openProduct, setOpenProduct] = useState<ProductKind | null>(() => (isProductView(view) ? view : null));
  if (isProductView(view) && view !== openProduct) setOpenProduct(view);
  /** 그 상품에서 보던 단계 주소 (#/a4?step=2) */
  const orderHash = useRef('');
  /** 로그아웃하면 값이 바뀌어 적던 주문서를 새로 그립니다. */
  const [orderSession, setOrderSession] = useState(0);
  const [receipts, setReceipts] = useState<Partial<Record<ProductKind, Order>>>({});
  const [reorder, setReorder] = useState<ReorderSignal | null>(null);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [toast, setToast] = useState<{ id: number; message: string } | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  /** 비회원 조회로 연 주문 하나 (#/order) */
  const [guest, setGuest] = useState<GuestOrder | null>(null);
  const [guestLoading, setGuestLoading] = useState(true);
  const [guestNotice, setGuestNotice] = useState<string | null>(null);
  const [myReviews, setMyReviews] = useState<Review[]>([]);
  const [publicReviews, setPublicReviews] = useState<Review[]>([]);
  const [allOrders, setAllOrders] = useState<OrderWithCustomer[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [statusHistory, setStatusHistory] = useState<StatusHistory[]>([]);
  const [adminReviews, setAdminReviews] = useState<Review[]>([]);
  const [proofLogs, setProofLogs] = useState<CardProofLog[]>([]);
  const [busyProofOrderId, setBusyProofOrderId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  /** 결제창에서 돌아온 결과 — 내 주문 화면 위에 보여 줍니다. */
  const [payResult, setPayResult] = useState<PaymentReturn | null>(paymentReturn);
  const [payingOrderId, setPayingOrderId] = useState<string | null>(null);
  /** 관리자 화면 접근 — 운영 모드에서는 사장님 계정으로 로그인해야 열립니다. */
  /** 손님 파일 업로드 진행률 (0~1) — 올리는 중에만 값이 있습니다. */
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [staffState, setStaffState] = useState<'checking' | 'yes' | 'no'>('checking');

  const showToast = useCallback((message: string) => {
    setToast({ id: Date.now(), message });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const refreshHistory = useCallback(
    async (customerId: string) => {
      setLoading(true);
      try {
        const [rows, reviews, logs] = await Promise.all([
          store.listOrdersByCustomer(customerId),
          store.listReviewsForCustomer(customerId),
          store.listCardProofLogs({ customerId }),
        ]);
        setOrders(rows);
        setMyReviews(reviews);
        setProofLogs(logs);
      } catch (error) {
        showToast(errorMessage(error));
      } finally {
        setLoading(false);
      }
    },
    [showToast],
  );

  // 결제창에서 돌아온 결제를 서버에서 승인받습니다. (개발 모드에서 두 번 돌아도 한 번만)
  const settling = useRef(false);
  useEffect(() => {
    const paid = paymentReturn();
    if (!paid || settling.current) return;
    settling.current = true;
    void settleReturn(paid, setPayResult);
  }, []);
  const approval = payResult?.result === 'success' ? payResult.approval : undefined;
  const customerId = customer?.id;
  useEffect(() => {
    if (!approval || approval === 'checking') return;
    if (customerId) void refreshHistory(customerId);
    // 주문 조회로 연 주문에서 결제했을 때
    const saved = savedGuestOrder();
    if (saved) void store.getGuestOrder(saved).then((order) => order && setGuest(order), () => undefined);
  }, [approval, customerId, refreshHistory]);

  const refreshPublicReviews = useCallback(async () => {
    try {
      setPublicReviews(await store.listReviews());
    } catch {
      /* 후기는 없어도 화면이 뜨도록 둡니다. */
    }
  }, []);

  const refreshAdmin = useCallback(async () => {
    setLoading(true);
    try {
      const [all, customerRows, historyRows, reviewRows, logs] = await Promise.all([
        store.listAllOrders(),
        store.listCustomers(),
        store.listStatusHistory(),
        store.listReviews(),
        store.listCardProofLogs(),
      ]);
      setAllOrders(all);
      setCustomers(customerRows);
      setStatusHistory(historyRows);
      setAdminReviews(reviewRows);
      setProofLogs(logs);
    } catch (error) {
      showToast(errorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const session = await store.getSessionCustomer();
        if (!alive) return;
        if (session) {
          setCustomer(session);
          const rows = await store.listOrdersByCustomer(session.id);
          const reviews = await store.listReviewsForCustomer(session.id);
          const logs = await store.listCardProofLogs({ customerId: session.id });
          if (alive) {
            setOrders(rows);
            setMyReviews(reviews);
            setProofLogs(logs);
          }
        }
        await refreshPublicReviews();
      } catch (error) {
        showToast(errorMessage(error));
      }
    })();
    return () => {
      alive = false;
    };
  }, [showToast, refreshPublicReviews]);

  // 새로고침하거나 결제창을 다녀와도 조회하던 주문을 이어서 보여 줍니다.
  useEffect(() => {
    if (hashPath() === 'o') return undefined; // 링크를 여는 중
    let alive = true;
    (async () => {
      const saved = savedGuestOrder();
      const found = saved ? await store.getGuestOrder(saved).catch(() => null) : null;
      if (!alive) return;
      setGuest(found);
      setGuestLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, []);

  // 메일·문자로 보낸 주문 링크. 열쇠는 읽자마자 주소에서 지워 화면을 본 다른 사람이 가져가지 못하게 합니다.
  useEffect(() => {
    const key = hashPath(hash) === 'o' ? hashParam('k', hash) ?? '' : null;
    if (key === null) return;
    const asking = hashParam('ask', hash) !== null;
    navigate(asking ? '#/order?ask=1' : '#/order');
    showGuest(null);
    setGuestLoading(true);
    void (async () => {
      try {
        const found = await store.openOrderLink(key);
        const own = await store.getSessionCustomer();
        if (own?.id === found.order.customerId) {
          // 주문한 브라우저에서는 파일·다시 주문까지 있는 내 주문으로 갑니다.
          const number = found.order.orderNumber;
          navigate(asking ? askHash(number) : withParam('#/history', 'order', number));
        } else {
          showGuest(found);
        }
      } catch (error) {
        setGuestNotice(errorMessage(error));
      } finally {
        setGuestLoading(false);
      }
    })();
  }, [hash]);

  useEffect(() => {
    if (isProductView(viewFromHash(hash))) orderHash.current = withParam(withParam(hash, 'login', null), 'pay', null);
  }, [hash]);

  /** 메뉴를 눌러 옮길 때만 맨 위로 올립니다. 뒤로가기는 브라우저가 보던 자리로 돌려놓습니다. */
  const scrollTop = useRef(false);

  useEffect(() => {
    if (!scrollTop.current) return;
    scrollTop.current = false;
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [hash]);

  function openHash(next: string) {
    if (next === hash) {
      window.scrollTo({ top: 0, behavior: 'instant' });
      return;
    }
    scrollTop.current = true;
    navigate(next);
  }

  /** 로그인 창도 주소에 남겨 뒤로가기로 닫힙니다. */
  const loginOpen = hashParam('login', hash) !== null;
  const openLogin = () => navigate(withParam(hash, 'login', '1'));
  const closeLogin = () => navigate(withParam(hash, 'login', null));

  function handleNavigate(next: View) {
    openHash(hashForView(next));
  }

  /** 아래 메뉴 [주문] — 다른 화면에서는 보던 단계로, 주문 화면에서는 첫 단계로 갑니다. */
  function handleOrderTab() {
    if (isProductView(view)) handleNavigate(view);
    else openHash(orderHash.current || hashForView(PRODUCT_MODULES[0].meta.id));
  }

  /** 다음 사람에게 앞사람의 주문서·파일·주문 확인서가 보이지 않게 비웁니다. */
  function resetOrderPages() {
    clearAiUses();
    resetCounted();
    setReceipts({});
    setOrderSession((current) => current + 1);
    orderHash.current = '';
    if (isProductView(view)) handleNavigate(view);
  }

  // 탭이 바뀌면(해시 이동 포함) 그 화면의 데이터를 새로 읽습니다.
  useEffect(() => {
    if (view === 'admin') {
      let alive = true;
      setStaffState('checking');
      void store.isStaff().then((staff) => {
        if (!alive) return;
        setStaffState(staff ? 'yes' : 'no');
        if (staff) void refreshAdmin();
      });
      return () => {
        alive = false;
      };
    }
    if ((view === 'history' || view === 'ask') && customer) void refreshHistory(customer.id);
    return undefined;
  }, [view, customer, refreshAdmin, refreshHistory]);

  async function handleStaffLogin(email: string, password: string) {
    await store.signInStaff(email, password);
    // 이 기기에 남아 있던 손님 세션은 사장님 로그인으로 바뀝니다.
    setCustomer(null);
    setOrders([]);
    setMyReviews([]);
    resetOrderPages();
    setStaffState('yes');
    await refreshAdmin();
    showToast('사장님 계정으로 로그인했어요.');
  }

  async function handleLogin(provider: LoginProvider) {
    await finishLogin(await store.signInDemo(provider), provider);
  }

  /** 간편 로그인을 마친 뒤 할 일 — 실제 카카오·네이버·구글 로그인을 연결해도 로그인이 끝난 자리에서 이 함수를 부릅니다. */
  async function finishLogin(signedIn: Customer, provider: LoginProvider) {
    rememberLastLogin(provider);
    setCustomer(signedIn);
    closeLogin();
    await refreshHistory(signedIn.id);
    showToast(`${PROVIDER_LABEL[provider]}로 로그인했어요. ${signedIn.name ? `${signedIn.name}님, ` : ''}반가워요!`);
  }

  function showGuest(next: GuestOrder | null) {
    setGuest(next);
    setGuestNotice(null);
    saveGuestOrder(next?.order.id ?? null);
  }

  /** 비회원 주문 조회 — 주문번호 + 연락처 */
  async function handleLookup(orderNumber: string, phone: string) {
    showGuest(await store.lookupOrder({ orderNumber, phone }));
    openHash('#/order');
  }

  async function handleCloseGuest() {
    showGuest(null);
    setPayResult(null);
    await store.closeGuestOrders().catch((error) => showToast(errorMessage(error)));
  }

  /** 조회한 주문에서 무엇을 하고 나면 그 주문만 새로 읽습니다. */
  async function refreshGuest() {
    if (!guest) return;
    const next = await store.getGuestOrder(guest.order.id).catch(() => guest);
    showGuest(next);
    if (!next) showToast('조회한 지 하루가 지나 닫았어요. 다시 조회해 주세요.');
  }

  async function handleLogout() {
    await store.signOut();
    clearAddresses();
    setCustomer(null);
    setOrders([]);
    setMyReviews([]);
    showGuest(null);
    resetOrderPages();
    showToast('로그아웃되었습니다. 비회원으로도 견적을 낼 수 있어요.');
  }

  async function handleOrder(values: OrderFormValues, draft: ProductOrderDraft) {
    // 조회·로그인된 손님과 주문서의 성함·연락처가 다르면 다른 손님의 새 주문으로 봅니다
    // (매장 공용 PC 등에서 앞사람 이름으로 주문이 들어가는 것을 막습니다).
    // 간편 로그인한 손님은 계정이 본인을 가리키므로, 고쳐 적은 값을 그 계정에 저장합니다.
    const member = customer !== null && customer.provider !== 'guest' ? customer : null;
    const matches =
      customer !== null &&
      customer.name.trim() === values.name.trim() &&
      customer.phone === phoneDigits(values.phone);
    const sameCustomer = member !== null || matches;
    let owner = sameCustomer ? customer : null;
    if (member && (!matches || (values.email.trim() && values.email.trim() !== member.email))) {
      owner = await store.saveLoginProfile(member, values);
      setCustomer(owner);
    }
    if (!owner) {
      owner = await store.ensureCustomer({
        name: values.name,
        phone: values.phone,
        email: values.email,
        provider: 'guest',
      });
      await store.startSession(owner.id);
      setCustomer(owner);
    }
    if (owner.email !== values.email.trim()) {
      owner = await store.ensureCustomer({
        name: owner.name,
        phone: owner.phone,
        email: values.email,
        provider: owner.provider,
      });
      setCustomer(owner);
    }
    const order = await store.createOrder({
      customerId: owner.id,
      quote: draft.quote,
      customerRequest: values.notes,
      pickup: draft.quote.pickup,
      address: values.address,
      files: draft.files,
      paymentMethod: values.paymentMethod,
      refundConsentAt: values.refundAgree ? new Date().toISOString() : '',
      copyrightConfirmedAt: draft.copyrightConfirmed ? new Date().toISOString() : '',
      fileRetentionConsent: values.retainConsent,
      infoRetentionConsent: values.infoConsent,
      // 주문서의 성함·연락처가 바뀌어 다른 손님의 주문이 되면 지난 시안 연결은 하지 않습니다.
      reorderOf: sameCustomer ? draft.reorderOf ?? null : null,
      onUploadProgress: (ratio) => setUploadProgress(ratio),
    }).finally(() => setUploadProgress(null));
    setReceipts((current) => ({ ...current, [order.product]: order }));
    // 주문 확인서에서 뒤로가기를 누르면 끝난 주문 단계를 다시 거치지 않고 나갑니다.
    navigate(hashForView(order.product));
    await refreshHistory(owner.id);
    await refreshPublicReviews();
    showToast(
      order.uploadWarning ?? `주문을 저장했어요 (${order.orderNumber}). 결제창을 여는 중이에요.`,
    );
    void handlePay(order);
  }

  /** 토스 결제창 열기 — 주문 직후 자동으로, 또는 주문 확인서·내 주문의 [결제하기]로 */
  async function handlePay(order: Order) {
    setPayingOrderId(order.id);
    setPayResult(null);
    try {
      if ((await openPaymentWindow(order)) === 'canceled') {
        showToast('결제창을 닫았어요. 주문은 저장돼 있으니 [결제하기]로 다시 결제할 수 있어요.');
      }
    } catch (error) {
      console.error(error);
      showToast('결제창을 열지 못했어요. 주문은 저장돼 있으니 잠시 뒤 [결제하기]를 다시 눌러 주세요.');
    } finally {
      setPayingOrderId(null);
    }
  }

  function handleClearReceipt(product: ProductKind) {
    setReceipts((current) => ({ ...current, [product]: undefined }));
  }

  function handleReorder(order: Order) {
    setReceipts((current) => ({ ...current, [order.product]: undefined }));
    const proof = reusableProof(order, proofLogs);
    setReorder({ order, token: Date.now(), proof });
    handleNavigate(order.product);
    showToast(
      proof
        ? `${order.orderNumber} 옵션과 매장에 보관된 시안을 불러왔어요.`
        : `${order.orderNumber} 옵션을 그대로 불러왔어요. 파일만 다시 올려 주세요.`,
    );
  }

  async function handleStatusChange(orderId: string, status: OrderStatus) {
    setBusyOrderId(orderId);
    try {
      await store.updateOrderStatus(orderId, status);
      await refreshAdmin();
      if (customer) await refreshHistory(customer.id);
      showToast(status === 'printing' ? '접수했어요. 이제 인쇄 파일을 받을 수 있어요.' : `주문 상태를 '${ORDER_STATUS_LABEL[status]}'로 바꿨어요.`);
    } catch (error) {
      showToast(errorMessage(error));
    } finally {
      setBusyOrderId(null);
    }
  }

  /** 취소 — 실제 취소와 환불은 store.cancelOrder 가 합니다. 손님 화면은 실패하면 확인 칸을 열어 둡니다. */
  async function handleCancelOrder(orderId: string, reason: CancelReason) {
    setBusyOrderId(orderId);
    try {
      const refund = await store.cancelOrder(orderId, reason);
      setReceipts((current) => Object.fromEntries(Object.entries(current).filter(([, order]) => order?.id !== orderId)));
      showToast(CANCEL_DONE_TEXT[refund]);
    } catch (error) {
      showToast(errorMessage(error));
      throw error;
    } finally {
      setBusyOrderId(null);
      if (customer) await refreshHistory(customer.id);
      await refreshAdmin();
    }
  }

  async function handleRequestCancel(orderId: string, body: string) {
    try {
      await store.requestCancel(orderId, body);
      showToast('취소 요청을 보냈어요. 매장에서 보고 답해 드려요.');
    } catch (error) {
      showToast(errorMessage(error));
      throw error;
    } finally {
      if (customer) await refreshHistory(customer.id);
      await refreshAdmin();
    }
  }

  async function handleRefuseCancel(orderId: string, body: string) {
    setBusyOrderId(orderId);
    try {
      await store.refuseCancel(orderId, body);
      showToast('취소 요청을 거절했어요. 손님의 주문 화면에 보여요.');
    } catch (error) {
      showToast(errorMessage(error));
    } finally {
      setBusyOrderId(null);
      await refreshAdmin();
    }
  }

  async function handleConfirmPayment(orderId: string) {
    setBusyOrderId(orderId);
    try {
      await store.confirmPayment(orderId);
      await refreshAdmin();
      if (customer) await refreshHistory(customer.id);
      showToast('결제 확인 완료로 표시했어요. 확인 시각이 주문 이력에 저장됩니다.');
    } catch (error) {
      showToast(errorMessage(error));
    } finally {
      setBusyOrderId(null);
    }
  }

  async function handleReadyNotice(orderId: string) {
    try {
      await store.markReadyNotice(orderId);
      await refreshAdmin();
      if (customer) await refreshHistory(customer.id);
    } catch (error) {
      showToast(errorMessage(error));
    }
  }

  async function handleAddPhoto(orderId: string, dataUrls: string[]) {
    try {
      for (const dataUrl of dataUrls) await store.addPickupPhoto(orderId, dataUrl);
      await refreshAdmin();
      if (customer) await refreshHistory(customer.id);
      showToast('완성 사진을 올렸어요. 손님 내 주문 이력에서 바로 보여요.');
    } catch (error) {
      showToast(errorMessage(error));
      throw error;
    }
  }

  async function handleConfirmPickup(orderId: string) {
    try {
      await store.confirmPickup(orderId);
      if (customer) await refreshHistory(customer.id);
      await refreshAdmin();
      showToast('받으신 것으로 기록했어요. 이용해 주셔서 고마워요.');
    } catch (error) {
      showToast(errorMessage(error));
      throw error;
    }
  }

  async function handleRemovePhoto(orderId: string, photoId: string) {
    try {
      await store.removePickupPhoto(orderId, photoId);
      await refreshAdmin();
      if (customer) await refreshHistory(customer.id);
    } catch (error) {
      showToast(errorMessage(error));
      throw error;
    }
  }

  async function handleSaveReview(order: Order, input: { rating: number; body: string; photoUrl: string | null }) {
    if (!customer) throw new Error('로그인이 필요합니다.');
    await store.saveReview({
      orderId: order.id,
      customerId: customer.id,
      rating: input.rating,
      body: input.body,
      photoUrl: input.photoUrl,
    });
    await refreshHistory(customer.id);
    await refreshPublicReviews();
    showToast('후기를 남겨 주셔서 감사합니다!');
  }

  async function handleReviewVisibility(reviewId: string, visible: boolean) {
    try {
      await store.setReviewVisibility(reviewId, visible);
      await refreshAdmin();
      await refreshPublicReviews();
      showToast(visible ? '리뷰를 다시 공개했어요.' : '리뷰를 숨겼어요.');
    } catch (error) {
      showToast(errorMessage(error));
    }
  }

  async function handleReviewReply(reviewId: string, reply: string) {
    try {
      await store.replyReview(reviewId, reply);
      await refreshAdmin();
      await refreshPublicReviews();
      showToast('사장님 답글을 저장했어요.');
    } catch (error) {
      showToast(errorMessage(error));
    }
  }

  async function handleDeleteAccount() {
    if (!customer) return;
    await store.deleteMyData(customer.id);
    clearAddresses();
    setCustomer(null);
    setOrders([]);
    setMyReviews([]);
    resetOrderPages();
    showToast('탈퇴 처리했어요. 주문 정보와 파일은 지우고, 법으로 남기는 거래 기록만 따로 보관합니다.');
  }

  async function handleUploadProof(orderId: string, input: CardProofUploadInput) {
    setBusyProofOrderId(orderId);
    try {
      await store.uploadCardProof(orderId, input);
      await refreshAdmin();
      if (customer) await refreshHistory(customer.id);
      showToast('시안을 올렸어요. 고객에게 [안내 문구 복사]나 [고객 메일 쓰기]로 확인을 요청하세요.');
    } catch (error) {
      showToast(errorMessage(error));
      throw error;
    } finally {
      setBusyProofOrderId(null);
    }
  }

  async function handleRequestDesign(orderId: string, message: string) {
    setBusyProofOrderId(orderId);
    try {
      await store.requestCardDesign(orderId, message);
      await refreshAdmin();
      if (customer) await refreshHistory(customer.id);
    } catch (error) {
      showToast(errorMessage(error));
      throw error;
    } finally {
      setBusyProofOrderId(null);
    }
  }

  async function handleApproveProof(orderId: string, guideText: string) {
    setBusyProofOrderId(orderId);
    try {
      await store.approveCardProof(orderId);
      await refreshAdmin();
      if (customer) await refreshHistory(customer.id);
      void guideText;
    } catch (error) {
      showToast(errorMessage(error));
      throw error;
    } finally {
      setBusyProofOrderId(null);
    }
  }

  async function handleRequestRevision(orderId: string, body: string) {
    setBusyProofOrderId(orderId);
    try {
      await store.requestCardRevision(orderId, body);
      if (customer) await refreshHistory(customer.id);
      await refreshAdmin();
      showToast('수정 요청을 보냈어요. 사장님이 새 시안을 올려 드립니다.');
    } catch (error) {
      showToast(errorMessage(error));
      throw error;
    } finally {
      setBusyProofOrderId(null);
    }
  }

  async function handleRequestAiRound(orderId: string, mode: AiProofMode, note: string) {
    setBusyProofOrderId(orderId);
    try {
      await store.requestAiProofRound(orderId, mode, note);
      if (customer) await refreshHistory(customer.id);
      await refreshAdmin();
      showToast('새 시안을 요청했어요. 사장님이 확인한 뒤 보내 드려요.');
    } catch (error) {
      showToast(errorMessage(error));
      throw error;
    } finally {
      setBusyProofOrderId(null);
    }
  }

  async function handleConfirmProof(orderId: string, variant?: number | null, version?: number | null) {
    setBusyProofOrderId(orderId);
    try {
      await store.confirmCardProof(orderId, variant, version);
      if (customer) await refreshHistory(customer.id);
      await refreshAdmin();
      showToast('시안을 확정했어요. 이제 매장에서 접수해 만들어요.');
    } catch (error) {
      showToast(errorMessage(error));
      throw error;
    } finally {
      setBusyProofOrderId(null);
    }
  }

  async function handleSeed() {
    try {
      await store.seedSampleData();
      await refreshAdmin();
      await refreshPublicReviews();
      if (customer) await refreshHistory(customer.id);
      showToast('시안 예시 주문을 넣었어요. 관리자 화면에서 상태를 바꿔 보세요.');
    } catch (error) {
      showToast(errorMessage(error));
    }
  }

  /** 조회한 주문은 주문 조회 화면과, 로그인하지 않았을 때의 내 주문에 보여 줍니다. */
  const historyOrder = hashParam('order', hash);
  const guestShown =
    guest !== null &&
    (view === 'order' || (view === 'history' && !customer && (!historyOrder || historyOrder === guest.order.orderNumber)));
  const openLookup = (orderNumber: string | null = null) => openHash(withParam('#/order', 'no', orderNumber));
  /** 내 주문·조회한 주문이 함께 쓰는 값 */
  const orderListProps = {
    storeMode,
    onLoginClick: openLogin,
    onLogout: () => void handleLogout(),
    onReorder: handleReorder,
    onNewOrder: () => handleNavigate(PRODUCT_MODULES[0].meta.id),
    onDeleteAccount: handleDeleteAccount,
    onSaveReview: handleSaveReview,
    busyProofOrderId,
    payResult,
    payingOrderId,
    onPay: (order: Order) => void handlePay(order),
    onOpenLookup: () => openLookup(),
    onAsk: (order: Order) => openHash(askHash(order.orderNumber)),
  };

  const activeMeta = productMeta(openProduct ?? PRODUCT_MODULES[0].meta.id);
  const OpenPage = openProduct && productModule(openProduct).Page;
  const priceProduct = priceItemFromHash(hash) ?? activeMeta.id;

  return (
    <div className="flex min-h-screen w-full max-w-full flex-col overflow-x-hidden bg-paper max-lg:bg-white">
      <Header
        view={view}
        onNavigate={handleNavigate}
        user={customer}
        onLoginClick={openLogin}
        onLogout={() => void handleLogout()}
      />

      <main className="min-w-0 flex-1">
        {/* 탭·단계가 없는 화면도 파란 머리에서 흰 종이로 이어지게 */}
        {(view === 'history' || view === 'order' || view === 'ask' || view === 'admin') && (
          <div className="bg-brand-600 pt-2 lg:hidden">
            <div className="sheet-top" />
          </div>
        )}
        {OpenPage && openProduct && (
          <div className={view === openProduct ? '' : 'hidden'}>
            <OpenPage
              key={`${openProduct}-${orderSession}`}
              customer={customer}
              receipt={receipts[openProduct] ?? null}
              storeMode={storeMode}
              reorder={reorder}
              onLoginClick={openLogin}
              onViewPrice={() => openHash(`#/price?item=${openProduct}`)}
              onNotice={showToast}
              onClearReceipt={() => handleClearReceipt(openProduct)}
              onViewHistory={() => handleNavigate('history')}
              onPay={(order) => void handlePay(order)}
              payingOrderId={payingOrderId}
              onReorderConsumed={() => setReorder(null)}
              onSubmit={handleOrder}
            />
          </div>
        )}

        {view === 'price' && (
          <PriceView
            product={priceProduct}
            onChange={(product) => openHash(`#/price?item=${product}`)}
            onOrder={(product) => (product === openProduct ? handleOrderTab() : handleNavigate(product))}
          />
        )}

        {view === 'guide' && (
          <GuideView
            tab={guideTabFromHash(hash)}
            reviews={publicReviews}
            modeNote={STORE_MODE_LABEL[storeMode]}
            onChange={(tab) => openHash(`#/guide?tab=${tab}`)}
            onAsk={() => handleNavigate('ask')}
            onSampleAction={showToast}
          />
        )}

        {view === 'privacy' && <PrivacyPolicy onChange={(tab) => openHash(hashForLegalTab(tab))} />}

        {view === 'terms' && (
          <TermsView
            tab={termsTabFromHash(hash)}
            onChange={(tab) => openHash(hashForLegalTab(tab))}
          />
        )}

        {view === 'history' && !guestShown && (
          <HistorySection
            customer={customer}
            orders={orders}
            reviews={myReviews}
            loading={loading}
            {...orderListProps}
            lookup={<OrderLookup orderNumber={hashParam('order', hash)} onLookup={handleLookup} />}
            proofLogs={proofLogs}
            onRequestRevision={handleRequestRevision}
            onConfirmProof={handleConfirmProof}
            onRequestAiRound={handleRequestAiRound}
            onConfirmPickup={handleConfirmPickup}
            onCancelOrder={(orderId) => handleCancelOrder(orderId, 'change_mind')}
            onRequestCancel={handleRequestCancel}
          />
        )}

        {guestShown && guest && (
          <HistorySection
            key={guest.order.id}
            {...orderListProps}
            customer={null}
            orders={[guest.order]}
            reviews={[]}
            loading={false}
            lookup={null}
            guest={{ onClose: () => void handleCloseGuest(), focusMessages: hashParam('ask', hash) !== null, onNotice: showToast }}
            proofLogs={guest.logs}
            onRequestRevision={(...args) => handleRequestRevision(...args).then(refreshGuest)}
            onConfirmProof={(...args) => handleConfirmProof(...args).then(refreshGuest)}
            onRequestAiRound={(...args) => handleRequestAiRound(...args).then(refreshGuest)}
            onConfirmPickup={(orderId) => handleConfirmPickup(orderId).then(refreshGuest)}
            onCancelOrder={(orderId) => handleCancelOrder(orderId, 'change_mind').finally(refreshGuest)}
            onRequestCancel={(...args) => handleRequestCancel(...args).finally(refreshGuest)}
          />
        )}

        {view === 'order' && !guest && (
          <section className="container-page py-10 max-lg:pt-3 sm:py-14" data-testid="page-order">
            <h1 className="text-center text-[26px] font-extrabold tracking-tight text-ink-900 sm:text-[32px]">비회원 주문 조회</h1>
            <p className="mb-6 mt-2 text-center text-sm leading-relaxed text-ink-600">주문번호와 연락처로 주문 하나를 열어 볼 수 있어요.</p>
            {guestLoading ? (
              <p className="text-center text-[13px] text-ink-400">주문을 여는 중…</p>
            ) : (
              <OrderLookup orderNumber={hashParam('no', hash)} notice={guestNotice} onLookup={handleLookup} />
            )}
          </section>
        )}

        {view === 'ask' && (
          <QuestionBoard
            customer={customer}
            orders={orders}
            loading={loading}
            openOrder={hashParam('order', hash)}
            onOpen={(orderNumber) => navigate(orderNumber ? askHash(orderNumber) : '#/ask')}
            onLoginClick={openLogin}
            onOpenLookup={openLookup}
            onNewOrder={() => handleNavigate(PRODUCT_MODULES[0].meta.id)}
            onNotice={showToast}
          />
        )}

        {view === 'admin' && staffState !== 'yes' && (
          <StaffLogin checking={staffState === 'checking'} onLogin={handleStaffLogin} />
        )}

        {view === 'admin' && staffState === 'yes' && (
          <AdminSection
            orders={allOrders}
            customers={customers}
            history={statusHistory}
            reviews={adminReviews}
            loading={loading}
            storeMode={storeMode}
            busyOrderId={busyOrderId}
            onStatusChange={(orderId, status) => void handleStatusChange(orderId, status)}
            onConfirmPayment={(orderId) => void handleConfirmPayment(orderId)}
            onCancelOrder={(orderId, reason) => void handleCancelOrder(orderId, reason).catch(() => undefined)}
            onRefuseCancel={(orderId, body) => void handleRefuseCancel(orderId, body)}
            onAddPhoto={handleAddPhoto}
            onReadyNotice={handleReadyNotice}
            onRemovePhoto={handleRemovePhoto}
            proofLogs={proofLogs}
            onUploadProof={handleUploadProof}
            onRequestDesign={handleRequestDesign}
            onApproveProof={handleApproveProof}
            onRefresh={() => void refreshAdmin()}
            onSeed={() => void handleSeed()}
            onSetReviewVisibility={(reviewId, visible) => void handleReviewVisibility(reviewId, visible)}
            onReplyReview={(reviewId, reply) => void handleReviewReply(reviewId, reply)}
            onAnswered={(orderId) =>
              setAllOrders((current) => current.map((order) => (order.id === orderId ? { ...order, needsReply: false } : order)))
            }
            onNotice={showToast}
          />
        )}
      </main>

      <SiteFooter productBar={isProductView(view)} onOpen={openHash} />

      <BottomNav view={view} onOrder={handleOrderTab} onNavigate={handleNavigate} />

      <NoticePopup onOrder={() => !isProductView(view) && handleNavigate('print')} />

      <LoginModal
        open={loginOpen}
        mode={storeMode}
        onClose={closeLogin}
        onLogin={handleLogin}
        onLookup={() => openLookup()}
      />

      {uploadProgress !== null && (
        <div
          role="status"
          data-testid="upload-progress"
          className="fixed inset-x-4 bottom-36 z-[70] mx-auto max-w-sm rounded-2xl bg-ink-900 px-4 py-3 text-white shadow-lg lg:bottom-6"
        >
          <p className="text-[12px] font-bold">파일을 매장 보관함에 올리는 중… {Math.round(uploadProgress * 100)}%</p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/20">
            <div className="h-full rounded-full bg-mint" style={{ width: `${Math.round(uploadProgress * 100)}%` }} />
          </div>
          <p className="mt-1.5 text-[10px] text-white/70">창을 닫지 말고 잠시만 기다려 주세요.</p>
        </div>
      )}

      {toast && (
        <div
          key={toast.id}
          role="status"
          aria-live="polite"
          data-testid="toast"
          className="fixed inset-x-4 bottom-[calc(8.5rem+env(safe-area-inset-bottom))] z-[60] mx-auto max-w-sm animate-fade-up break-words rounded-xl bg-ink-900/95 px-4 py-3 text-center text-[12px] font-medium leading-relaxed text-white shadow-lift lg:bottom-6"
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
