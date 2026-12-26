import { ENVELOPE_PAPERS, ENVELOPE_SIZES, ENVELOPE_STYLES, envelopeInk, type EnvelopePaper, type EnvelopeSpec } from '../../config/goods';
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
  const style = ENVELOPE_STYLES[spec.paper];
  // 종이를 바꾸면 그 종이의 추천 인쇄 색으로
  const inkFor = (paper: EnvelopePaper) => (paper === spec.paper ? spec.ink : ENVELOPE_STYLES[paper].inks[0]);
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
              price={priceOf({ ...spec, paper: paper.id, ink: inkFor(paper.id) })}
              testId={`envelope-paper-${paper.id}`}
              onPick={() => onChange({ ...spec, paper: paper.id, ink: inkFor(paper.id) })}
            />
          ))}
        </div>
      </OptionGroup>
      <OptionGroup title="인쇄 색" right={qty} note={style.tip}>
        <div className="grid gap-2">
          {style.inks.map((id, index) => {
            const ink = envelopeInk(id);
            return (
              <PickRow
                key={id}
                on={spec.ink === id}
                title={index === 0 ? `${ink.name} (추천)` : ink.name}
                sub={ink.note}
                price={priceOf({ ...spec, ink: id })}
                testId={`envelope-ink-${id}`}
                onPick={() => onChange({ ...spec, ink: id })}
              />
            );
          })}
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
