import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './fonts/pretendard/pretendard.css';
import './index.css';
import { hashPath } from './lib/hash';
import { startNav } from './lib/nav';
import { readPaymentReturn } from './lib/payment';
import { PRODUCT_MODULES } from './products/registry';

const productRoutes = PRODUCT_MODULES.map((module) => module.meta.route);
/** QR을 찍은 휴대폰에는 그 화면만 보여 줍니다: 파일 보내기(#/u?k=열쇠), 사진 명함 받기(#/p?k=열쇠). */
const PHONE_PAGES: Record<string, ReturnType<typeof lazy>> = {
  u: lazy(() => import('./components/PhoneSend')),
  p: lazy(() => import('./components/PhoneTake')),
};
const PhonePage = PHONE_PAGES[hashPath()];
if (!PhonePage) {
  readPaymentReturn();
  startNav(productRoutes[0], productRoutes);
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {PhonePage ? (
      <Suspense fallback={null}>
        <PhonePage />
      </Suspense>
    ) : (
      <App />
    )}
  </StrictMode>,
);
