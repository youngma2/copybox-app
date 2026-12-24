import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './fonts/pretendard/pretendard.css';
import './index.css';
import { startNav } from './lib/nav';
import { readPaymentReturn } from './lib/payment';
import { PRODUCT_MODULES } from './products/registry';

const productRoutes = PRODUCT_MODULES.map((module) => module.meta.route);
readPaymentReturn();
startNav(productRoutes[0], productRoutes);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
