/**
 * 표지 장당 단가 — 본문과 같은 단가표를 씁니다 (설정 한 곳).
 * 흑백 표지는 그 상품의 흑백 단가, 컬러 표지는 잉크 컬러 단가, 여기에 표지 용지 추가금(지금 0원)을 더합니다.
 * ⚠ 바꾸면 supabase/schema_batch11.sql 의 copybox_validate_new_order()·copybox_binding_price() 도 같이 고쳐야 합니다.
 */
import { A4_MONO_PRICE, COVER_PAPER_SURCHARGE, type ProductKind, type Sides } from './pricing';
import { INK_PAGE_PRICE } from './inkjet';

export function coverUnitPrice(product: ProductKind, color: 'color' | 'mono', sides: Sides): number {
  const base =
    color === 'color'
      ? INK_PAGE_PRICE.color[sides]
      : product === 'ink'
        ? INK_PAGE_PRICE.mono[sides]
        : A4_MONO_PRICE[sides];
  return base + COVER_PAPER_SURCHARGE;
}
