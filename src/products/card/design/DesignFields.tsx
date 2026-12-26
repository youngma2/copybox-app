import { useCallback, type ReactNode } from 'react';
import { cardPrintOption, cardSizeOption, type CardSize } from '../../../config/business-card';
import { DESIGN_ERROR } from '../../../config/card-design';
import { TEMPLATES, buildDesign } from '../../../lib/card-templates';
import { hasLogo } from '../../../lib/card-design';
import { prepareLogo, whiteMissing, type CardImage } from '../../../lib/card-image';
import { hashParam, withParam } from '../../../lib/hash';
import { navigate, useHash } from '../../../lib/nav';
import LogoMaker, { useLogoMaker } from '../LogoMaker';
import { CardThumb } from './CardFace';
import DesignEditor from './DesignEditor';
import LogoField from './LogoField';
import TemplatePicker, { BareNote } from './TemplatePicker';
import type { useCardDesign } from './useCardDesign';

/** 손님이 만드는 명함의 3단계 — [직접 제작]은 글자 자리를 고르면 편집 화면이 열리고, [템플릿 고르기]는 고르면 바로 완성됩니다. */
export default function DesignFields({
  card,
  gallery,
  onFillIn,
  size,
  double,
  backPrice,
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
  /** [템플릿 고르기]인지 */
  gallery: boolean;
  /** 명함에 넣을 내용 칸으로 */
  onFillIn: () => void;
  size: CardSize;
  double: boolean;
  /** 뒷면까지 인쇄할 때 더하는 금액 */
  backPrice: number;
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
  const pickLabel = gallery ? '마음에 드는 템플릿을 골라 주세요' : '글자 자리를 골라 주세요';
  const hash = useHash();
  // 폰 뒤로가기로 편집 화면만 닫히게 주소에 남깁니다.
  const open = design !== null && hashParam('design', hash) === '1';
  const show = () => navigate(withParam(window.location.hash, 'design', '1'));
  const hide = useCallback(() => navigate(withParam(window.location.hash, 'design', null)), []);

  return (
    <section className="card overflow-hidden" data-testid="card-design" aria-labelledby="card-design-title" id="card-design">
      <div className="px-4 py-5 sm:px-5 md:px-6">
        <h3 id="card-design-title" className="text-[15px] font-bold tracking-tight text-ink-900">
          {design ? (gallery ? '내 명함' : '내가 꾸민 명함') : pickLabel}
        </h3>

        {gallery ? (
          <TemplatePicker card={card} size={size} double={double} backPrice={backPrice} onDouble={onDouble} onEdit={show} onFillIn={onFillIn} />
        ) : design ? (
          <div data-testid="card-design-made">
            <div className={`mt-3 grid justify-items-center gap-3 rounded-xl bg-ink-50 p-4 ${double ? 'sm:grid-cols-2' : ''}`}>
              <CardThumb design={design} logo={logo} className={design.heightMm > design.widthMm ? 'h-[240px]' : 'w-full max-w-[340px]'} />
              {double && <CardThumb design={design} side="back" logo={logo} className={design.heightMm > design.widthMm ? 'h-[240px]' : 'w-full max-w-[340px]'} />}
            </div>
            <BareNote card={card} />
            <button type="button" data-testid="card-design-open" onClick={show} className={`${done ? 'btn-ghost' : 'btn-primary'} mt-3 w-full !py-3`}>
              {done ? '다시 고치기' : '이어서 꾸미기'}
            </button>
            {done && (
              <p data-testid="card-design-done" className="mt-2 text-center text-[13px] font-bold text-mint">
                다 됐어요. 이 모습 그대로 인쇄해요.
              </p>
            )}
          </div>
        ) : (
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {TEMPLATES.filter((row) => card.fill !== 'none' || row.id !== 'dark').map((row) => (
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
                <CardThumb design={buildDesign({ template: row, size: cardSizeOption(size), fields, logo, sheet: card.sheet, fill: card.fill })} logo={logo} className={row.tall ? 'h-[150px]' : 'w-full'} />
                <span className="text-[13px] font-bold text-ink-800">{row.label}</span>
              </button>
            ))}
          </div>
        )}
        {design && !logo && !logoPicture && hasLogo(design) && (
          <p className="mt-2 text-[13px] font-bold text-rose-600">지난번 로고는 남아 있지 않아요. 아래에서 다시 넣어 주세요.</p>
        )}
        {warned && !done && (
          <p role="alert" data-testid="card-design-error" className="mt-2 text-[13px] font-bold text-rose-600">
            {gallery && design ? '아직 고칠 것이 있어요. 위의 안내를 봐 주세요.' : design ? DESIGN_ERROR : `${pickLabel}.`}
          </p>
        )}

        <div className="mt-3">
          <LogoField value={logoPicture} whiteError={whiteError} onChange={onLogoChange} onMake={logoMaker.show} />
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
