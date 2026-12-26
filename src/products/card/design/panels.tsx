import { useState } from 'react';
import { ACCENT_COLORS, CARD_FONTS, CARD_FONT_GROUPS, LOGO_MM, PAPER_COLORS, TEXT_COLORS, TEXT_MAX, TEXT_PT } from '../../../config/card-design';
import { colorOf, ptToMm, type Align, type Box, type CardDesign, type CardLogo, type FieldText, type LogoItem, type MovableItem, type SideKey, type TextItem } from '../../../lib/card-design';
import { shapeText } from '../../../lib/card-type';
import type { CardSize } from '../../../config/business-card';
import { GALLERY } from '../../../lib/card-gallery';
import { TEMPLATES } from '../../../lib/card-templates';
import { CardThumb, useGlyphs } from './CardFace';
import { HoldButton, NumberBox, Swatches, ToolButton } from './parts';
import { changeTemplate } from './useCardDesign';
import { moveBy, resizeTo } from './useGesture';

/** key 가 같은 변화가 이어지면 되돌리기 한 칸으로 묶습니다 */
export type Edit = (change: (item: MovableItem) => MovableItem, key?: string) => void;

const tenth = (value: number) => Math.round(value * 10) / 10;

export function TextPanel({ item, edit }: { item: TextItem; edit: Edit }) {
  return (
    <textarea
      aria-label="글자 고치기"
      data-testid="design-text"
      rows={Math.min(3, Math.max(2, item.text.split('\n').length))}
      maxLength={TEXT_MAX}
      value={item.text}
      onFocus={(event) => item.sample && event.target.select()}
      onChange={(event) => edit((now) => ({ ...(now as TextItem), text: event.target.value, typed: true, sample: undefined }), 'text')}
      className="field resize-none !px-3 !py-2.5 !text-[16px]"
    />
  );
}

const FONT_SAMPLES = CARD_FONT_GROUPS.map((group) => ({
  ...group,
  items: group.fonts.map((font) => ({ font, bold: false, text: group.sample, spacing: 0, align: 'left' as const })),
}));
const ALL_SAMPLES = FONT_SAMPLES.flatMap((group) => group.items);

export function FontPanel({ item, edit }: { item: TextItem; edit: Edit }) {
  useGlyphs(ALL_SAMPLES);
  const [groupId, setGroupId] = useState(() => CARD_FONT_GROUPS.find((group) => group.fonts.includes(item.font))?.id);
  const shown = FONT_SAMPLES.find((group) => group.id === groupId) ?? FONT_SAMPLES[0];
  const canBold = (CARD_FONTS[item.font].weights as readonly number[]).includes(700);
  return (
    <div className="space-y-2.5">
      <div className="flex gap-1.5">
        {FONT_SAMPLES.map((group) => (
          <ToolButton key={group.id} testId={`design-fonts-${group.id}`} active={group === shown} onClick={() => setGroupId(group.id)}>
            {group.label}
          </ToolButton>
        ))}
        <span className="ml-auto">
          <ToolButton testId="design-bold" active={item.bold && canBold} disabled={!canBold} onClick={() => edit((now) => ({ ...(now as TextItem), bold: !(now as TextItem).bold }))}>
            굵게
          </ToolButton>
        </span>
      </div>
      <div role="radiogroup" aria-label={`${shown.label} 글꼴`} className="grid grid-cols-4 gap-1.5">
        {shown.items.map((sample) => {
          const shape = shapeText(sample);
          const on = sample.font === item.font;
          return (
            <button
              key={sample.font}
              type="button"
              role="radio"
              aria-checked={on}
              data-testid={`design-font-${sample.font}`}
              onClick={() => edit((now) => ({ ...(now as TextItem), font: sample.font }))}
              className={`grid min-h-[60px] place-items-center rounded-xl border px-1 py-1.5 ${on ? 'border-brand-600 bg-brand-50 ring-1 ring-brand-600' : 'border-ink-200 bg-white'}`}
            >
              <svg viewBox="0 -95 220 130" className="h-7 w-14 text-ink-900" aria-hidden="true">
                {shape && <path d={shape.d} fill="currentColor" transform={`translate(${110 - shape.frame.r / 2} 0)`} />}
              </svg>
              <span className="text-[12px] font-semibold text-ink-700">{CARD_FONTS[sample.font].label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function SizePanel({ item, frame, edit }: { item: MovableItem; frame: Box | null; edit: Edit }) {
  if (item.kind === 'logo') {
    const set = (w: number) => frame && edit((now) => resizeTo(now, frame, w / (now as LogoItem).w), 'size');
    return (
      <div className="flex items-center gap-2">
        <HoldButton label="작게" testId="design-smaller" onStep={() => set(item.w - 0.5)}>
          −
        </HoldButton>
        <input
          type="range"
          aria-label="로고 크기"
          data-testid="design-size-slider"
          min={LOGO_MM.min}
          max={60}
          step={0.5}
          value={item.w}
          onChange={(event) => set(Number(event.target.value))}
          className="h-11 min-w-0 flex-1 accent-brand-600"
        />
        <HoldButton label="크게" testId="design-bigger" onStep={() => set(item.w + 0.5)}>
          +
        </HoldButton>
        <span className="num w-16 text-right text-[14px] font-bold text-ink-800">{tenth(item.w)}mm</span>
      </div>
    );
  }
  // 정렬 기준점은 그대로 두고 글자만 키웁니다.
  const set = (sizePt: number) =>
    edit((now) => {
      const text = now as TextItem;
      return { ...text, sizePt: Math.min(TEXT_PT.max, Math.max(TEXT_PT.min, sizePt)) };
    }, 'size');
  const space = (step: number) => edit((now) => ({ ...(now as TextItem), spacing: Math.round(Math.min(1, Math.max(-0.1, (now as TextItem).spacing + step)) * 100) / 100 }), 'spacing');
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <HoldButton label="작게" testId="design-smaller" onStep={() => set(item.sizePt - 0.5)}>
          −
        </HoldButton>
        <input
          type="range"
          aria-label="글자 크기"
          data-testid="design-size-slider"
          min={TEXT_PT.min}
          max={36}
          step={0.5}
          value={item.sizePt}
          onChange={(event) => set(Number(event.target.value))}
          className="h-11 min-w-0 flex-1 accent-brand-600"
        />
        <HoldButton label="크게" testId="design-bigger" onStep={() => set(item.sizePt + 0.5)}>
          +
        </HoldButton>
        <span className="num w-20 text-right text-[13px] font-bold text-ink-800" data-testid="design-size-label">
          {item.sizePt}pt
          <span className="block text-[12px] font-medium text-ink-600">{tenth(ptToMm(item.sizePt))}mm</span>
        </span>
      </div>
      <div className="flex items-center gap-2">
        <span className="flex-1 text-[13px] font-bold text-ink-800">글자 사이</span>
        <HoldButton label="글자 사이 좁게" testId="design-tighter" onStep={() => space(-0.02)}>
          −
        </HoldButton>
        <HoldButton label="글자 사이 넓게" testId="design-wider" onStep={() => space(0.02)}>
          +
        </HoldButton>
      </div>
    </div>
  );
}

export function ColorPanel({ item, design, side, edit }: { item: TextItem; design: CardDesign; side: SideKey; edit: Edit }) {
  return (
    <Swatches
      label="글자 색"
      testId="design-color"
      colors={TEXT_COLORS}
      value={colorOf(item.color, design, design[side])}
      onPick={(color) => edit((now) => ({ ...(now as TextItem), color }), 'color')}
    />
  );
}

/** 줄 맞춤 단추를 눌렀을 때의 가장자리 여백 (mm) */
const EDGE = 6;

export function PlacePanel({ frame, design, edit }: { frame: Box | null; design: CardDesign; edit: Edit }) {
  if (!frame) return null;
  const width = frame.r - frame.l;
  const alignTo = (align: Align) => {
    const left = align === 'left' ? EDGE : align === 'right' ? design.widthMm - EDGE - width : (design.widthMm - width) / 2;
    edit((now) => {
      if (now.kind === 'logo') return { ...now, x: tenth(left) };
      return { ...now, align, x: align === 'left' ? left : align === 'right' ? left + width : left + width / 2 };
    });
  };
  const nudge = (dx: number, dy: number) => edit((now) => moveBy(now, dx, dy), 'nudge');
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <div className="flex gap-1.5">
        <ToolButton testId="design-align-left" onClick={() => alignTo('left')}>
          왼쪽
        </ToolButton>
        <ToolButton testId="design-align-center" onClick={() => alignTo('center')}>
          가운데
        </ToolButton>
        <ToolButton testId="design-align-right" onClick={() => alignTo('right')}>
          오른쪽
        </ToolButton>
        <ToolButton testId="design-align-middle" onClick={() => edit((now) => moveBy(now, 0, design.heightMm / 2 - (frame.t + frame.b) / 2))}>
          위아래 가운데
        </ToolButton>
      </div>
      <div className="flex gap-1.5">
        {(
          [
            ['left', '왼쪽으로 조금', '←', -0.2, 0],
            ['right', '오른쪽으로 조금', '→', 0.2, 0],
            ['up', '위로 조금', '↑', 0, -0.2],
            ['down', '아래로 조금', '↓', 0, 0.2],
          ] as const
        ).map(([id, label, mark, dx, dy]) => (
          <HoldButton key={id} label={label} testId={`design-nudge-${id}`} onStep={() => nudge(dx, dy)}>
            {mark}
          </HoldButton>
        ))}
      </div>
      <div className="flex gap-4">
        <NumberBox label="왼쪽에서" unit="mm" testId="design-x" value={tenth(frame.l)} onCommit={(value) => edit((now) => moveBy(now, Math.min(design.widthMm - 2, value) - frame.l, 0))} />
        <NumberBox label="위에서" unit="mm" testId="design-y" value={tenth(frame.t)} onCommit={(value) => edit((now) => moveBy(now, 0, Math.min(design.heightMm - 2, value) - frame.t))} />
      </div>
    </div>
  );
}

export function TemplatePanel({ design, side, fields, size, logo, onPick }: { design: CardDesign; side: SideKey; fields: FieldText[]; size: CardSize; logo: CardLogo | null; onPick: (next: CardDesign) => void }) {
  return (
    <div role="radiogroup" aria-label="틀" className="flex gap-2 overflow-x-auto pb-2">
      {(design.made ? GALLERY : TEMPLATES.filter((row) => design.fill !== 'none' || row.id !== 'dark')).map((row) => {
        const next = changeTemplate(design, row.id, fields, size, logo);
        return (
          <button
            key={row.id}
            type="button"
            role="radio"
            aria-checked={design.template === row.id}
            data-testid={`design-template-${row.id}`}
            onClick={() => onPick(next)}
            className={`flex shrink-0 flex-col items-center justify-end gap-1.5 rounded-xl border p-2 ${design.template === row.id ? 'border-brand-600 bg-brand-50 ring-1 ring-brand-600' : 'border-ink-200 bg-ink-50'}`}
          >
            <CardThumb design={next} side={side} logo={logo} className={row.tall ? 'h-[92px]' : 'w-[128px]'} />
            <span className="text-[12px] font-semibold text-ink-700">{row.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function PalettePanel({ design, side, onPick }: { design: CardDesign; side: SideKey; onPick: (next: CardDesign, key: string) => void }) {
  const face = design[side];
  const withBg = (bg: `#${string}`) => ({ ...design, edited: true as const, [side]: { ...face, bg } });
  return (
    <div className="space-y-3">
      <Swatches label="포인트 색" testId="design-accent" colors={ACCENT_COLORS} value={design.accent} onPick={(accent) => onPick({ ...design, accent }, 'accent')} />
      {/* 색을 빼는 용지는 종이 색이 바탕입니다 */}
      {design.fill !== 'none' && <Swatches label="바탕색" testId="design-paper" colors={PAPER_COLORS} value={colorOf(face.bg, design, face)} onPick={(bg) => onPick(withBg(bg), 'paper')} />}
    </div>
  );
}
