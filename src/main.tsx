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
/** QR을 찍은 휴대폰(#/u?k=열쇠)에는 파일 보내는 화면만 보여 줍니다. */
const phoneSend = hashPath() === 'u';
const PhoneSend = lazy(() => import('./components/PhoneSend'));
if (!phoneSend) {
  readPaymentReturn();
  startNav(productRoutes[0], productRoutes);
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {phoneSend ? (
      <Suspense fallback={null}>
        <PhoneSend />
      </Suspense>
    ) : (
      <App />
    )}
  </StrictMode>,
);
