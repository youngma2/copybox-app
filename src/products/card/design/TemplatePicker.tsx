import { useEffect, useRef, useState, type ButtonHTMLAttributes } from 'react';
import { cardSizeOption, type CardSize } from '../../../config/business-card';
import { ACCENT_COLORS, CALL_COLOR_NAMES, LICENSE_GONE } from '../../../config/card-design';
import { findProblems, type CardDesign, type SideKey } from '../../../lib/card-design';
import { GALLERY_FIRST, galleryFor, type GalleryTemplate } from '../../../lib/card-gallery';
import { licenseMissing } from '../../../lib/card-license';
import { clearSide, filledTwice, onFill } from '../../../lib/card-sheet';
import { buildDesign, templateOf, worksOf } from '../../../lib/card-templates';
import { won } from '../../../lib/format';
import { countPlates, heldPicks, templateKey, type Picks } from '../../../lib/logo-rank';
import { CardThumb, measureItem, useGlyphs } from './CardFace';
import type { useCardDesign } from './useCardDesign';

const thumbClass = (design: CardDesign) => (design.heightMm > design.widthMm ? 'h-[240px]' : 'w-full max-w-[340px]');

/** [템플릿 고르기] — 고르면 적은 글자가 들어간 완성된 명함이 되고, 고칠 것이 없으면 바로 다음으로 넘어갑니다. */
export default function TemplatePicker({ card, size, ...rest }: Omit<PickedProps, 'design' | 'onBrowse'> & { size: CardSize }) {
  const { design, logo, fields, trade, sheet, fill, single } = card;
  const [browsing, setBrowsing] = useState(false);
  const [all, setAll] = useState(false);
  const [picks, setPicks] = useState<Picks | null>(null);
  useEffect(() => {
    let stale = false;
    void heldPicks().then((rows) => !stale && setPicks(rows));
    return () => {
      stale = true;
    };
  }, []);

  if (!design || browsing) {
    // 보여 준 뒤에 차례가 바뀌지 않게 기록부터 읽습니다 (늦으면 1초 뒤 우리가 정한 차례)
    if (!picks) return <div className="mt-3 min-h-[240px]" aria-busy="true" />;
    const rows = galleryFor(trade, picks, fill === 'none');
    return (
      <>
        <div className="mt-3 grid grid-cols-2 items-end gap-2 sm:grid-cols-3" data-testid="card-gallery">
          {(all ? rows : rows.slice(0, GALLERY_FIRST)).map((row) => (
            <GalleryButton
              key={row.id}
              id={row.id}
              aria-label={row.label}
              aria-pressed={design?.template === row.id}
              data-testid={`card-gallery-${row.id}`}
              onClick={() => {
                countPlates('picked', [templateKey(row.id)]);
                card.start(row.id);
                setBrowsing(false);
              }}
              className={`grid h-full place-items-center rounded-xl border p-2 ${design?.template === row.id ? 'border-brand-600 bg-brand-50 ring-1 ring-brand-600' : 'border-ink-200 bg-ink-50'}`}
            >
              <CardThumb design={buildDesign({ template: row, size: cardSizeOption(size), fields, logo, trade: trade ?? undefined, sheet, fill, single, works: design?.works })} logo={logo} className={row.tall ? 'h-[150px]' : 'w-full'} />
            </GalleryButton>
          ))}
        </div>
        {!all && rows.length > GALLERY_FIRST && (
          <button type="button" data-testid="card-gallery-more" onClick={() => setAll(true)} className="btn-ghost mt-2 w-full !py-3">
            템플릿 더 보기
          </button>
        )}
      </>
    );
  }
  return <Picked card={card} design={design} {...rest} onBrowse={() => setBrowsing(true)} />;
}

/** 화면에 반 넘게 보였을 때만 본 것으로 셉니다 */
function GalleryButton({ id, ...rest }: { id: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const watch = new IntersectionObserver(
      (rows) => {
        if (!rows.some((row) => row.isIntersecting)) return;
        countPlates('seen', [templateKey(id)]);
        watch.disconnect();
      },
      { threshold: 0.5 },
    );
    watch.observe(node);
    return () => watch.disconnect();
  }, [id]);
  return <button ref={ref} type="button" {...rest} />;
}

interface PickedProps {
  card: ReturnType<typeof useCardDesign>;
  design: CardDesign;
  double: boolean;
  /** 뒷면까지 인쇄할 때 더하는 금액 */
  backPrice: number;
  onDouble: () => void;
  onEdit: () => void;
  onFillIn: () => void;
  onBrowse: () => void;
}

/** 꾸민 뒤에 색을 빼는 용지로 바꾼 명함 — 고친 모습을 마음대로 바꾸지 않고 물어봅니다 */
export function BareNote({ card: { design, change } }: { card: ReturnType<typeof useCardDesign> }) {
  if (!design?.edited) return null;
  if (filledTwice(design)) {
    return (
      <div data-testid="card-one-note" className="mt-3 rounded-xl border border-ink-200 p-3 text-center">
        <p className="text-[13px] font-semibold text-ink-800">고른 용지는 바탕색을 한 면에만 채우는 게 좋아요.</p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <button type="button" data-testid="card-clear-back" onClick={() => change(clearSide(design, 'back'))} className="btn-ghost !px-2 !py-3">
            앞면만 채우기
          </button>
          <button type="button" data-testid="card-clear-front" onClick={() => change(clearSide(design, 'front'))} className="btn-ghost !px-2 !py-3">
            뒷면만 채우기
          </button>
        </div>
      </div>
    );
  }
  const bare = onFill(design);
  if (bare === design) return null;
  return (
    <div data-testid="card-bare-note" className="mt-3 rounded-xl border border-ink-200 p-3 text-center">
      <p className="text-[13px] font-semibold text-ink-800">고른 용지는 바탕색을 빼면 종이 결이 살아나요.</p>
      <button type="button" data-testid="card-bare" onClick={() => change(bare)} className="btn-ghost mt-2 w-full !py-3">
        바탕색 빼기
      </button>
    </div>
  );
}

/** 앞면 띠와 뒷면에 넣는 하는 일 넷 — 비우면 그림까지 빠집니다 */
function WorkInputs({ card, design }: { card: ReturnType<typeof useCardDesign>; design: CardDesign }) {
  const works = design.works ?? worksOf(card.trade);
  const rows = [0, 1, 2, 3].map((index) => works[index] ?? '');
  return (
    <fieldset className="mt-4" data-testid="card-works">
      <legend className="text-[13px] font-bold text-ink-800">하는 일</legend>
      <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {rows.map((text, index) => (
          <input
            key={index}
            type="text"
            value={text}
            maxLength={8}
            aria-label={`하는 일 ${index + 1}`}
            data-testid={`card-work-${index}`}
            onChange={(event) => card.setWorks(rows.map((row, at) => (at === index ? event.target.value : row)))}
            className="field min-w-0 !px-3 text-center"
          />
        ))}
      </div>
    </fieldset>
  );
}

function Picked({ card, design, double, backPrice, onDouble, onEdit, onFillIn, onBrowse }: PickedProps) {
  const { logo, done } = card;
  const sides: SideKey[] = double ? ['front', 'back'] : ['front'];
  const { ready, failed, retry } = useGlyphs(sides.flatMap((key) => design[key].items));
  const problems = ready ? findProblems(design, sides, (item) => measureItem(item, logo), logo) : [];
  const sample = sides.some((key) => design[key].items.some((item) => item.kind === 'text' && item.sample));
  const bald = licenseMissing(design, card.fields, sides);
  const good = ready && !bald && !problems.some((row) => row.block);
  const { finish } = card;
  useEffect(() => {
    if (good && !done) finish();
  }, [good, done, finish]);

  const template = templateOf(design.template) as GalleryTemplate;
  const colors = template.colors ?? [];
  return (
    <div data-testid="card-gallery-picked">
      <div className={`mt-3 grid justify-items-center gap-3 rounded-xl bg-ink-50 p-4 ${double ? 'sm:grid-cols-2' : ''}`}>
        {sides.map((key) => (
          <CardThumb key={key} design={design} side={key} logo={logo} className={thumbClass(design)} />
        ))}
      </div>
      <div className="mt-3 flex items-center justify-center gap-2" role="radiogroup" aria-label="명함 색">
        {colors.map((hex) => (
          <button
            key={hex}
            type="button"
            role="radio"
            aria-checked={design.accent === hex}
            aria-label={ACCENT_COLORS.find((row) => row.hex === hex)?.label ?? CALL_COLOR_NAMES[hex] ?? hex}
            data-testid={`card-gallery-color-${hex.slice(1).toLowerCase()}`}
            onClick={() => card.change({ ...design, accent: hex })}
            className={`h-11 w-11 rounded-full border-4 border-white ${design.accent === hex ? 'ring-2 ring-brand-600' : 'ring-1 ring-ink-200'}`}
            style={{ background: hex }}
          />
        ))}
      </div>
      {template.calls && !double && (
        <div data-testid="card-calls-back" className="mt-4 grid justify-items-center rounded-xl border border-ink-200 p-3">
          <p className="mb-2 text-[13px] font-bold text-ink-900">이름·아이디·하는 일은 뒷면에 들어가요</p>
          <CardThumb design={design} side="back" logo={logo} className={design.heightMm > design.widthMm ? 'h-[180px]' : 'w-full max-w-[260px]'} />
          <p className="mt-2 text-[13px] text-ink-600">+{won(backPrice)}</p>
          <button type="button" data-testid="card-calls-double" onClick={onDouble} className="btn-ghost mt-1 w-full !py-3">
            뒷면도 인쇄하기
          </button>
        </div>
      )}
      {template.calls && !design.edited && <WorkInputs card={card} design={design} />}
      <BareNote card={card} />
      {sample ? (
        <button type="button" data-testid="card-gallery-fill" onClick={onFillIn} className="btn-primary mt-3 w-full !py-3">
          명함에 넣을 내용 적기
        </button>
      ) : (
        (bald || problems.length > 0) && (
          <ul data-testid="card-gallery-problems" className="mt-3 space-y-1 text-[13px] font-semibold leading-relaxed text-rose-700">
            {bald && <li>{LICENSE_GONE}</li>}
            {problems.map((row, index) => (
              <li key={index}>{row.message}</li>
            ))}
          </ul>
        )
      )}
      {failed && (
        <button type="button" onClick={retry} className="btn-ghost mt-3 w-full !py-3">
          글꼴을 받지 못했어요. 다시 받기
        </button>
      )}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button type="button" data-testid="card-gallery-browse" onClick={onBrowse} className="btn-ghost !px-2 !py-3">
          다른 템플릿 보기
        </button>
        <button type="button" data-testid="card-design-open" onClick={onEdit} className="btn-ghost !px-2 !py-3">
          조금 고치기
        </button>
      </div>
      {good && (
        <p data-testid="card-design-done" className="mt-2 text-center text-[13px] font-bold text-mint">
          다 됐어요. 이 모습 그대로 인쇄해요.
        </p>
      )}
    </div>
  );
}
