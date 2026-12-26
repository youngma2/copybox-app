import { useEffect, useState } from 'react';
import { screenColor, logoBox, type Box, type CardDesign, type CardItem, type CardLogo, type MovableItem, type SideKey, type TextItem } from '../../../lib/card-design';
import { artOf } from '../../../lib/card-art';
import { loadGlyphs, placeBox, shapeScale, shapeText, type GlyphNeed } from '../../../lib/card-type';

/** 글자 조각을 받아 두고, 다 받으면 다시 그립니다. */
export function useGlyphs(items: (CardItem | GlyphNeed)[]): { ready: boolean; failed: boolean; retry: () => void } {
  const texts = items.filter((item): item is TextItem | GlyphNeed => 'font' in item);
  const need = JSON.stringify([...new Set(texts.map((item) => `${item.font}|${item.bold ? 1 : 0}|${[...new Set(item.text)].sort().join('')}`))].sort());
  const [state, setState] = useState<{ need: string; failed: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let stale = false;
    setState((current) => (current?.failed ? null : current));
    loadGlyphs(texts)
      .then(() => !stale && setState({ need, failed: false }))
      .catch(() => !stale && setState({ need, failed: true }));
    return () => {
      stale = true;
    };
    // need 가 texts 의 내용을 대신합니다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [need, attempt]);
  return { ready: state?.need === need && !state.failed, failed: state?.failed ?? false, retry: () => setAttempt((value) => value + 1) };
}

/** 자리 맞춤에 쓰는 상자 — 글자를 아직 못 받았거나 로고 그림이 없으면 null */
export function frameOf(item: MovableItem, logo: CardLogo | null): Box | null {
  if (item.kind === 'logo') return logo && logoBox(item, logo);
  const shape = shapeText(item);
  return shape && placeBox(shape.frame, item);
}

export function measureItem(item: MovableItem, logo: CardLogo | null): { ink: Box; missing: string[] } | null {
  if (item.kind === 'logo') return logo && { ink: logoBox(item, logo), missing: [] };
  const shape = shapeText(item);
  return shape && { ink: placeBox(shape.ink, item), missing: shape.missing };
}

/** 명함 한 면의 그림 (단위 mm). 편집 화면과 작은 미리보기가 같이 씁니다. */
export function CardFace({ design, side, logo, bleed = 0 }: { design: CardDesign; side: SideKey; logo: CardLogo | null; bleed?: number }) {
  const face = design[side];
  return (
    <>
      <rect x={-bleed} y={-bleed} width={design.widthMm + bleed * 2} height={design.heightMm + bleed * 2} fill={screenColor(face.bg, design, face)} />
      {face.items.map((item) => {
        if (item.kind === 'rect') return <rect key={item.id} x={item.x} y={item.y} width={item.w} height={item.h} fill={screenColor(item.color, design, face)} />;
        if (item.kind === 'shape') {
          const art = artOf(item.shape);
          if (!art) return null;
          // 명함 밖으로 나간 그림은 잘라 보여 줍니다.
          const size = { x: -bleed, y: -bleed, width: design.widthMm + bleed * 2, height: design.heightMm + bleed * 2 };
          return (
            <svg key={item.id} {...size} viewBox={`${size.x} ${size.y} ${size.width} ${size.height}`} overflow="hidden">
              <path d={art.d} transform={`translate(${item.x} ${item.y}) scale(${item.w / art.vw} ${item.h / art.vh})`} fill={screenColor(item.color, design, face)} />
            </svg>
          );
        }
        if (item.kind === 'logo') {
          if (!logo) return null;
          const box = logoBox(item, logo);
          return <image key={item.id} href={logo.url} x={box.l} y={box.t} width={item.w} height={box.b - box.t} preserveAspectRatio="none" />;
        }
        const shape = shapeText(item);
        return (
          shape && (
            <path
              key={item.id}
              data-item={item.id}
              d={shape.d}
              transform={`translate(${item.x} ${item.y}) scale(${shapeScale(item)})`}
              fill={screenColor(item.color, design, face)}
              opacity={item.sample ? 0.45 : 1}
            />
          )
        );
      })}
    </>
  );
}

/** 재단된 모습의 작은 미리보기 */
export function CardThumb({ design, side = 'front', logo, className = '' }: { design: CardDesign; side?: SideKey; logo: CardLogo | null; className?: string }) {
  const { ready } = useGlyphs(design[side].items);
  return (
    <svg
      viewBox={`0 0 ${design.widthMm} ${design.heightMm}`}
      aria-hidden="true"
      data-ready={ready}
      className={`block rounded-[2px] bg-white shadow-card ring-1 ring-ink-200 ${className}`}
      style={{ aspectRatio: `${design.widthMm} / ${design.heightMm}` }}
    >
      <CardFace design={design} side={side} logo={logo} />
    </svg>
  );
}
