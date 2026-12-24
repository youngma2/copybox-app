import { SIDES_LABEL, type CoverColor, type CoverPaper, type ProductKind, type Sides } from '../../config/pricing';
import { coverPapers, COVER_PAPER_LABEL, coverUnitPrice } from '../../config/cover';
import { Segmented } from './Fields';
import FileListUploader, { type ListedFile } from '../../components/FileListUploader';

/**
 * 표지 따로 넣기 — 체크하면 표지 인쇄(컬러·흑백)·면·용지와 표지 파일 칸이 생깁니다.
 * 표지 쪽수는 본문과 따로 세고, 단가는 config/cover.ts 를 씁니다.
 */
export default function CoverField({
  product,
  sides,
  cover,
  paper,
  files,
  onCoverChange,
  onPaperChange,
  onSidesChange,
  onFilesChange,
}: {
  product: ProductKind;
  /** 표지 단면·양면 (본문과 따로) */
  sides: Sides;
  cover: CoverColor;
  paper: CoverPaper;
  files: ListedFile[];
  onCoverChange: (cover: CoverColor) => void;
  /** 용지를 고를 수 있는 상품만 */
  onPaperChange?: (paper: CoverPaper) => void;
  onSidesChange: (sides: Sides) => void;
  onFilesChange: (files: ListedFile[]) => void;
}) {
  const on = cover !== 'none';
  const price = (color: 'color' | 'mono') => coverUnitPrice(product, color, sides, paper).toLocaleString('ko-KR');
  return (
    <div className="space-y-3" data-testid="cover-field">
      <label className="card flex cursor-pointer items-start gap-2.5 px-5 py-4 text-[13px] text-ink-800 md:px-6">
        <input
          type="checkbox"
          checked={on}
          onChange={(event) => {
            onCoverChange(event.target.checked ? 'color' : 'none');
            if (!event.target.checked) onFilesChange([]);
          }}
          data-testid="cover-toggle"
          className="mt-0.5 h-4 w-4 shrink-0 rounded border-ink-200 text-brand-600 focus:ring-brand-500"
        />
        <span className="min-w-0">
          <strong className="font-bold">표지 따로 넣기</strong>
          <span className="mt-0.5 block text-[11px] leading-relaxed text-ink-500">
            표지 파일을 본문과 따로 올려요. 한 쪽에 컬러 {price('color')}원 · 흑백 {price('mono')}원이고, 쪽수는 따로 세요.
          </span>
        </span>
      </label>

      {on && (
        <>
          <div className="flex flex-wrap items-center gap-2 px-1" role="radiogroup" aria-label="표지 인쇄">
            <span className="text-[12px] font-bold text-ink-700">표지 인쇄</span>
            {(['color', 'mono'] as const).map((color) => (
              <button
                key={color}
                type="button"
                role="radio"
                aria-checked={cover === color}
                onClick={() => onCoverChange(color)}
                data-testid={`cover-color-${color}`}
                className={`rounded-xl border px-3 py-1.5 text-[12px] font-bold transition ${
                  cover === color ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-ink-200 bg-white text-ink-600'
                }`}
              >
                {color === 'color' ? '컬러' : '흑백'} {price(color)}원
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 px-1" role="radiogroup" aria-label="표지 단면·양면">
            <span className="text-[12px] font-bold text-ink-700">표지 면</span>
            {(['single', 'double'] as const).map((item) => (
              <button
                key={item}
                type="button"
                role="radio"
                aria-checked={sides === item}
                onClick={() => onSidesChange(item)}
                data-testid={`cover-sides-${item}`}
                className={`rounded-xl border px-3 py-1.5 text-[12px] font-bold transition ${
                  sides === item ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-ink-200 bg-white text-ink-600'
                }`}
              >
                {SIDES_LABEL[item]}
              </button>
            ))}
          </div>
          {onPaperChange && (
          <div className="px-1" data-testid="cover-paper-field">
            <p className="mb-1.5 text-[12px] font-bold text-ink-700">표지 용지</p>
            <Segmented
              label="표지 용지"
              testIdPrefix="cover-paper"
              columns="grid-cols-2"
              value={paper}
              options={coverPapers(product).map((id) => ({
                value: id,
                label: `${COVER_PAPER_LABEL[id].name} ${COVER_PAPER_LABEL[id].weight}`,
                sub: `${id === 'art200' ? '두꺼운 종이' : '본문과 같은 두께'} · 한 쪽 ${coverUnitPrice(product, cover, sides, id)}원`,
              }))}
              onChange={onPaperChange}
            />
          </div>
          )}
          <FileListUploader
            role="cover"
            title="표지 파일"
            subtitle="표지만 따로 올려 주세요 · PDF는 쪽수를 자동으로 세요"
            emptyTitle="표지 파일을 올려 주세요"
            files={files}
            onChange={onFilesChange}
            maxFiles={4}
          />
        </>
      )}
    </div>
  );
}
