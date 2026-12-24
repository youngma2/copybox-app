import { BODY_PAPERS, BODY_PAPER_WEIGHT, bodyPaperText, type BodyPaper } from '../../config/paper';
import { Segmented } from './Fields';

/** 용지 종류 — 본문에만 적용합니다. */
export default function PaperField({
  value,
  priceText,
  onChange,
}: {
  value: BodyPaper;
  /** 용지별 한 쪽 단가 안내 — 혼합은 두 단가라 비웁니다. */
  priceText: (paper: BodyPaper) => string;
  onChange: (paper: BodyPaper) => void;
}) {
  return (
    <div data-testid="paper-field">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[13px] font-bold text-ink-800">용지 종류</span>
        <span className="text-[10px] font-medium text-ink-400">본문 · 평량 {BODY_PAPER_WEIGHT}</span>
      </div>
      <Segmented
        label="용지 종류"
        testIdPrefix="paper"
        columns="grid-cols-2"
        value={value}
        options={BODY_PAPERS.map((paper) => ({
          value: paper,
          label: bodyPaperText(paper),
          sub: priceText(paper),
        }))}
        onChange={onChange}
      />
      <p className="mt-1.5 text-[11px] text-ink-500">
        {value === 'ivory80' ? '연한 크림색 종이예요.' : '하얀 복사용지예요.'} 표지 용지는 [표지 따로 넣기]에서 골라요.
      </p>
    </div>
  );
}
