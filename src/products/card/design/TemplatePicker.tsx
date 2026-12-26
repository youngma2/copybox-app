import { useEffect, useRef, useState, type ButtonHTMLAttributes } from 'react';
import { cardSizeOption, type CardSize } from '../../../config/business-card';
import { ACCENT_COLORS } from '../../../config/card-design';
import { findProblems, type CardDesign, type SideKey } from '../../../lib/card-design';
import { GALLERY_FIRST, galleryFor, type GalleryTemplate } from '../../../lib/card-gallery';
import { buildDesign, templateOf } from '../../../lib/card-templates';
import { countPlates, heldPicks, templateKey, type Picks } from '../../../lib/logo-rank';
import { CardThumb, measureItem, useGlyphs } from './CardFace';
import type { useCardDesign } from './useCardDesign';

const thumbClass = (design: CardDesign) => (design.heightMm > design.widthMm ? 'h-[240px]' : 'w-full max-w-[340px]');

/** [템플릿 고르기] — 고르면 적은 글자가 들어간 완성된 명함이 되고, 고칠 것이 없으면 바로 다음으로 넘어갑니다. */
export default function TemplatePicker({ card, size, double, onEdit, onFillIn }: { card: ReturnType<typeof useCardDesign>; size: CardSize; double: boolean; onEdit: () => void; onFillIn: () => void }) {
  const { design, logo, fields, trade } = card;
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
    const rows = galleryFor(trade, picks);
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
              <CardThumb design={buildDesign({ template: row, size: cardSizeOption(size), fields, logo, trade: trade ?? undefined })} logo={logo} className={row.tall ? 'h-[150px]' : 'w-full'} />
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
  return <Picked card={card} design={design} double={double} onEdit={onEdit} onFillIn={onFillIn} onBrowse={() => setBrowsing(true)} />;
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

function Picked({ card, design, double, onEdit, onFillIn, onBrowse }: { card: ReturnType<typeof useCardDesign>; design: CardDesign; double: boolean; onEdit: () => void; onFillIn: () => void; onBrowse: () => void }) {
  const { logo, done } = card;
  const sides: SideKey[] = double ? ['front', 'back'] : ['front'];
  const { ready, failed, retry } = useGlyphs(sides.flatMap((key) => design[key].items));
  const problems = ready ? findProblems(design, sides, (item) => measureItem(item, logo), logo) : [];
  const sample = sides.some((key) => design[key].items.some((item) => item.kind === 'text' && item.sample));
  const good = ready && !problems.some((row) => row.block);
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
            aria-label={ACCENT_COLORS.find((row) => row.hex === hex)?.label ?? hex}
            data-testid={`card-gallery-color-${hex.slice(1).toLowerCase()}`}
            onClick={() => card.change({ ...design, accent: hex })}
            className={`h-11 w-11 rounded-full border-4 border-white ${design.accent === hex ? 'ring-2 ring-brand-600' : 'ring-1 ring-ink-200'}`}
            style={{ background: hex }}
          />
        ))}
      </div>
      {sample ? (
        <button type="button" data-testid="card-gallery-fill" onClick={onFillIn} className="btn-primary mt-3 w-full !py-3">
          명함에 넣을 내용 적기
        </button>
      ) : (
        problems.length > 0 && (
          <ul data-testid="card-gallery-problems" className="mt-3 space-y-1 text-[13px] font-semibold leading-relaxed text-rose-700">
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
