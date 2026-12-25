import type { ProductKind } from '../config/pricing';
import { PRODUCT_MODULES, productModule } from '../products/registry';
import { IconArrowRight } from './Icons';
import PageTabs from './PageTabs';

/** 가격표 화면 — 상품별 단가표를 하나씩 봅니다. */
export default function PriceView({
  product,
  onChange,
  onOrder,
}: {
  product: ProductKind;
  onChange: (product: ProductKind) => void;
  onOrder: (product: ProductKind) => void;
}) {
  const { meta, PriceSection } = productModule(product);
  return (
    <div data-testid="page-price">
      <PageTabs
        label="상품"
        testIdPrefix="price-tab"
        tabs={PRODUCT_MODULES.map((module) => ({ id: module.meta.id, label: module.meta.navShort }))}
        value={product}
        onChange={onChange}
      />
      <div className="page-tab">
        <PriceSection />
      </div>
      <div className="container-page pb-10">
        <button type="button" data-testid="price-order" onClick={() => onOrder(product)} className="btn-sun w-full !py-4 !text-[17px] lg:w-auto">
          {meta.navShort} 주문하기
          <IconArrowRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
