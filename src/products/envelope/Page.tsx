import { ENVELOPE_FILL_PRICE, ENVELOPE_PAPERS, ENVELOPE_SIZES, type EnvelopeSpec } from '../../config/goods';
import { won } from '../../lib/format';
import GoodsPage from '../goods/Page';
import { OptionGroup, PickRow, QtyPicker, priceOf } from '../goods/parts';
import type { ProductPageProps } from '../types';
import { DEFAULT_ENVELOPE, ENVELOPE_HERO, ENVELOPE_INTRO, ENVELOPE_META, ENVELOPE_STEPS } from './config';

/** 세 봉투를 같은 배율로 그린 모양 */
function SizeShape({ widthMm, heightMm, on }: { widthMm: number; heightMm: number; on: boolean }) {
  return (
    <svg viewBox="0 0 330 245" aria-hidden="true" className="mx-auto h-[62px] w-[84px]">
      <g transform={`translate(${(330 - widthMm) / 2} ${245 - heightMm})`}>
        <rect width={widthMm} height={heightMm} rx="6" fill={on ? '#FFD84D' : '#fff'} stroke="#1E4FD8" strokeWidth="6" />
        <path d={`M4 4 ${widthMm / 2} ${heightMm * 0.42} ${widthMm - 4} 4`} fill="none" stroke="#1E4FD8" strokeWidth="6" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

function renderOptions(spec: EnvelopeSpec, onChange: (spec: EnvelopeSpec) => void) {
  const qty = `${spec.qty.toLocaleString('ko-KR')}장 가격`;
  return (
    <>
      <OptionGroup title="봉투 종류">
        <div className="grid grid-cols-3 gap-2">
          {ENVELOPE_SIZES.map((size) => {
            const on = spec.size === size.id;
            return (
              <button key={size.id} type="button" aria-pressed={on} data-testid={`envelope-size-${size.id}`} onClick={() => onChange({ ...spec, size: size.id })} className={`min-w-0 px-1 py-3 text-center ${on ? 'pick-on' : 'pick'}`}>
                <SizeShape {...size} on={on} />
                <span className="mt-2 block text-[16px] font-extrabold">{size.name}</span>
                <span className={`num block text-[13px] ${on ? 'text-white' : 'text-ink-600'}`}>
                  {size.widthMm}×{size.heightMm}mm
                </span>
                <span className={`block break-keep text-[13px] ${on ? 'text-white' : 'text-ink-600'}`}>{size.use}</span>
              </button>
            );
          })}
        </div>
      </OptionGroup>
      <OptionGroup title="종이" right={qty}>
        <div className="grid gap-2">
          {ENVELOPE_PAPERS.map((paper) => (
            <PickRow
              key={paper.id}
              on={spec.paper === paper.id}
              title={paper.name}
              sub={`${paper.stock}. ${paper.note}`}
              price={priceOf({ ...spec, paper: paper.id })}
              testId={`envelope-paper-${paper.id}`}
              onPick={() => onChange({ ...spec, paper: paper.id })}
            />
          ))}
        </div>
      </OptionGroup>
      <OptionGroup title="바탕">
        <div className="grid grid-cols-2 gap-2">
          <PickRow on={spec.base === 'plain'} title="종이 그대로" sub="로고와 글자만 인쇄" testId="envelope-base-plain" onPick={() => onChange({ ...spec, base: 'plain' })} />
          <PickRow on={spec.base === 'fill'} title="색으로 채우기" sub={`+${won(ENVELOPE_FILL_PRICE[spec.size])}`} testId="envelope-base-fill" onPick={() => onChange({ ...spec, base: 'fill' })} />
        </div>
      </OptionGroup>
      <QtyPicker spec={spec} onPick={(next) => onChange({ ...spec, qty: next })} />
    </>
  );
}

/** 봉투 페이지 — 소봉투·중봉투·대봉투 */
export default function EnvelopeProductPage(props: ProductPageProps) {
  return <GoodsPage {...props} meta={ENVELOPE_META} hero={ENVELOPE_HERO} intro={ENVELOPE_INTRO} steps={ENVELOPE_STEPS} initial={DEFAULT_ENVELOPE} renderOptions={renderOptions} />;
}
