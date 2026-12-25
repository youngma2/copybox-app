import { useCallback, type ReactNode } from 'react';
import { cardPrintOption, cardSizeOption, type CardSize } from '../../../config/business-card';
import { DESIGN_ERROR } from '../../../config/card-design';
import { TEMPLATES, buildDesign } from '../../../lib/card-templates';
import { hasLogo } from '../../../lib/card-design';
import { prepareLogo, whiteMissing, type CardImage } from '../../../lib/card-image';
import { hashParam, withParam } from '../../../lib/hash';
import { navigate, useHash } from '../../../lib/nav';
import LogoMaker, { useLogoMaker } from '../LogoMaker';
import PicturePicker from '../PicturePicker';
import { CardThumb } from './CardFace';
import DesignEditor from './DesignEditor';
import type { useCardDesign } from './useCardDesign';

/** [직접 만들기] 3단계 — 틀을 고르면 적은 글자가 채워진 편집 화면이 열립니다. */
export default function DesignFields({
  card,
  size,
  double,
  onDouble,
  businessName,
  industry,
  logoPicture,
  onLogoChange,
  warned,
  whiteError,
  copyright,
}: {
  card: ReturnType<typeof useCardDesign>;
  size: CardSize;
  double: boolean;
  onDouble: () => void;
  businessName: string;
  industry: string;
  logoPicture: CardImage | null;
  onLogoChange: (picture: CardImage | null) => void;
  /** 다 꾸미지 않고 넘어가려 했을 때 */
  warned: boolean;
  /** 흰색을 안 고르고 넘어가려 했을 때의 안내 */
  whiteError: string | null;
  copyright: ReactNode;
}) {
  const { design, logo, fields, done } = card;
  const logoMaker = useLogoMaker();
  const hash = useHash();
  // 폰 뒤로가기로 편집 화면만 닫히게 주소에 남깁니다.
  const open = design !== null && hashParam('design', hash) === '1';
  const show = () => navigate(withParam(window.location.hash, 'design', '1'));
  const hide = useCallback(() => navigate(withParam(window.location.hash, 'design', null)), []);

  return (
    <section className="card overflow-hidden" data-testid="card-design" aria-labelledby="card-design-title" id="card-design">
      <div className="px-4 py-5 sm:px-5 md:px-6">
        <h3 id="card-design-title" className="text-[15px] font-bold tracking-tight text-ink-900">
          {design ? '내가 꾸민 명함' : '시작할 틀을 골라 주세요'}
        </h3>

        {design ? (
          <div data-testid="card-design-made">
            <div className={`mt-3 grid justify-items-center gap-3 rounded-xl bg-ink-50 p-4 ${double ? 'sm:grid-cols-2' : ''}`}>
              <CardThumb design={design} logo={logo} className={design.heightMm > design.widthMm ? 'h-[240px]' : 'w-full max-w-[340px]'} />
              {double && <CardThumb design={design} side="back" logo={logo} className={design.heightMm > design.widthMm ? 'h-[240px]' : 'w-full max-w-[340px]'} />}
            </div>
            <button type="button" data-testid="card-design-open" onClick={show} className={`${done ? 'btn-ghost' : 'btn-primary'} mt-3 w-full !py-3`}>
              {done ? '다시 고치기' : '이어서 꾸미기'}
            </button>
            {done && (
              <p data-testid="card-design-done" className="mt-2 text-center text-[13px] font-bold text-mint">
                다 됐어요. 이 모습 그대로 인쇄해요.
              </p>
            )}
            {!logo && !logoPicture && hasLogo(design) && (
              <p className="mt-2 text-[13px] font-bold text-rose-600">지난번 로고는 남아 있지 않아요. 아래에서 다시 넣어 주세요.</p>
            )}
          </div>
        ) : (
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {TEMPLATES.map((row) => (
              <button
                key={row.id}
                type="button"
                data-testid={`card-template-${row.id}`}
                onClick={() => {
                  card.start(row.id);
                  show();
                }}
                className="flex flex-col items-center justify-end gap-2 rounded-xl border border-ink-200 bg-ink-50 p-2.5"
              >
                <CardThumb design={buildDesign({ template: row, size: cardSizeOption(size), fields, logo })} logo={logo} className={row.tall ? 'h-[150px]' : 'w-full'} />
                <span className="text-[13px] font-bold text-ink-800">{row.label}</span>
              </button>
            ))}
          </div>
        )}
        {warned && !done && (
          <p role="alert" data-testid="card-design-error" className="mt-2 text-[13px] font-bold text-rose-600">
            {design ? DESIGN_ERROR : '시작할 틀을 골라 주세요.'}
          </p>
        )}

        <div className="mt-3">
          <PicturePicker
            testId="card-ai-logo"
            title="로고"
            hint="사진·PNG·PDF·AI·SVG 파일을 넣을 수 있어요."
            sources={['album', 'files']}
            qrKind="logo"
            skipLabel="로고 없이 하기"
            prepare={prepareLogo}
            whiteError={whiteError}
            value={logoPicture}
            onChange={onLogoChange}
            extra={
              <button
                type="button"
                data-testid="logo-maker-open"
                onClick={logoMaker.show}
                className="mt-2 min-h-11 w-full rounded-xl border border-brand-600 bg-white px-3 text-[13px] font-bold text-brand-700"
              >
                로고가 없으면 여기서 로고 만들기
              </button>
            }
          />
        </div>
      </div>
      {copyright}
      {open && (
        <DesignEditor
          design={design}
          double={double}
          backPrice={cardPrintOption('double4').priceDelta}
          fields={fields}
          size={size}
          logo={logo}
          onChange={card.change}
          onDouble={onDouble}
          onPickLogo={async (file) => {
            const picture = await prepareLogo(file);
            onLogoChange(picture);
            if (picture.small) return '로고가 작아 흐리게 나올 수 있어요. 다 꾸민 뒤 아래에서 보정해 볼 수 있어요.';
            return whiteMissing(picture) ? '로고 안쪽 흰색은 다 꾸민 뒤 아래에서 고를 수 있어요.' : null;
          }}
          onMakeLogo={logoMaker.show}
          onClose={hide}
          onDone={() => {
            card.finish();
            hide();
          }}
        />
      )}
      {logoMaker.open && <LogoMaker maker={logoMaker} businessName={businessName} industry={industry} onDone={onLogoChange} />}
    </section>
  );
}
