import { FLYER_PAPERS, FLYER_SIZES, flyerSize, goodsPrice, goodsQtyOptions, type FlyerSize, type FlyerSpec } from '../../config/goods';
import { won } from '../../lib/format';
import { productMeta } from '../registry';
import GoodsPage from '../goods/Page';
import { OptionGroup, PickRow, QtyPicker, priceOf } from '../goods/parts';
import type { ProductPageProps } from '../types';
import { DEFAULT_FLYER, FLYER_HERO, FLYER_INTRO, FLYER_META, FLYER_STEPS } from './config';

/** 크기를 바꾸면 수량은 같은 순서(적게·많이)로 옮깁니다 — A5 4,000장은 A4 2,000장 */
function changeSize(spec: FlyerSpec, size: FlyerSize): FlyerSpec {
  const index = Math.max(0, goodsQtyOptions(spec).indexOf(spec.qty));
  return { ...spec, size, qty: flyerSize(size).qty[index] };
}

function renderOptions(spec: FlyerSpec, onChange: (spec: FlyerSpec) => void) {
  const more = (goodsPrice({ ...spec, sides: 'double' })?.price ?? 0) - (goodsPrice({ ...spec, sides: 'single' })?.price ?? 0);
  return (
    <>
      <OptionGroup title="크기">
        <div className="grid grid-cols-2 gap-2">
          {FLYER_SIZES.map((size) => (
            <PickRow key={size.id} on={spec.size === size.id} title={size.name} sub={`${size.widthMm} × ${size.heightMm} mm`} testId={`flyer-size-${size.id}`} onPick={() => onChange(changeSize(spec, size.id))} />
          ))}
        </div>
      </OptionGroup>
      <OptionGroup title="종이" right={`${spec.qty.toLocaleString('ko-KR')}장 가격`}>
        <div className="grid gap-2">
          {FLYER_PAPERS.map((paper) => (
            <PickRow
              key={paper.id}
              on={spec.paper === paper.id}
              title={paper.name}
              sub={`${paper.stock}. ${paper.note}`}
              price={priceOf({ ...spec, paper: paper.id })}
              testId={`flyer-paper-${paper.id}`}
              onPick={() => onChange({ ...spec, paper: paper.id })}
            />
          ))}
        </div>
      </OptionGroup>
      <OptionGroup title="인쇄 면">
        <div className="grid grid-cols-2 gap-2">
          <PickRow on={spec.sides === 'single'} title="한 면" sub="뒷면은 비어요" testId="flyer-sides-single" onPick={() => onChange({ ...spec, sides: 'single' })} />
          <PickRow on={spec.sides === 'double'} title="양면" sub={`+${won(more)}`} testId="flyer-sides-double" onPick={() => onChange({ ...spec, sides: 'double' })} />
        </div>
      </OptionGroup>
      <QtyPicker spec={spec} onPick={(qty) => onChange({ ...spec, qty })} note={<>100장처럼 조금만 필요하면 [{productMeta('ink').navShort}] 출력이 더 싸요.</>} />
    </>
  );
}

/** 전단지 페이지 */
export default function FlyerProductPage(props: ProductPageProps) {
  return <GoodsPage {...props} meta={FLYER_META} hero={FLYER_HERO} intro={FLYER_INTRO} steps={FLYER_STEPS} initial={DEFAULT_FLYER} renderOptions={renderOptions} />;
}
