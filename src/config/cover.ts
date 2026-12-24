/**
 * 표지 장당 단가 (설정 한 곳)
 * 컬러 표지는 단면·양면 모두 한 쪽 300원(2026-12-25 영민님), 흑백 표지는 그 상품의 백색 본문 흑백 단가.
 * ⚠ 바꾸면 supabase/schema_batch24.sql 의 copybox_validate_new_order() 도 같이 고쳐야 합니다.
 */
import { A4_MONO_PRICE, type ProductKind, type Sides } from './pricing';
import { INK_PAGE_PRICE } from './inkjet';

export const COLOR_COVER_PRICE = 300;

export function coverUnitPrice(product: ProductKind, color: 'color' | 'mono', sides: Sides): number {
  if (color === 'color') return COLOR_COVER_PRICE;
  return product === 'ink' ? INK_PAGE_PRICE.mono[sides] : A4_MONO_PRICE[sides];
}
