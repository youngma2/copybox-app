import { COVER_COLOR_LABEL, SIDES_LABEL, type CoverColor, type ProductKind, type Sides } from '../../config/pricing';
import { coverUnitPrice } from '../../config/cover';
import FileListUploader, { type ListedFile } from '../../components/FileListUploader';

/**
 * 표지 따로 넣기 — 체크하면 표지 색(컬러·흑백)과 표지 파일 칸이 생깁니다.
 * 표지 쪽수는 본문과 따로 세고, 본문과 같은 장당 단가로 계산합니다(config/cover.ts).
 */
export default function CoverField({
  product,
  sides,
  cover,
  files,
  onCoverChange,
  onFilesChange,
}: {
  product: ProductKind;
  sides: Sides;
  cover: CoverColor;
  files: ListedFile[];
  onCoverChange: (cover: CoverColor) => void;
  onFilesChange: (files: ListedFile[]) => void;
}) {
  const on = cover !== 'none';
  const price = (color: 'color' | 'mono') => coverUnitPrice(product, color, sides).toLocaleString('ko-KR');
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
            표지 파일을 본문과 따로 올려요. 표지 쪽수는 따로 세고, 본문과 같은 장당 단가로 계산합니다
            (컬러 {price('color')}원 · 흑백 {price('mono')}원 / {SIDES_LABEL[sides]} 1쪽).
          </span>
        </span>
      </label>

      {on && (
        <>
          <div className="flex flex-wrap items-center gap-2 px-1" role="radiogroup" aria-label="표지 색">
            <span className="text-[12px] font-bold text-ink-700">표지 색</span>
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
                {COVER_COLOR_LABEL[color]} · {price(color)}원/쪽
              </button>
            ))}
          </div>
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
