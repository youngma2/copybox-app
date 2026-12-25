import type { ReactNode } from 'react';
import { SIDES_LABEL, type BindingId, type Sides } from '../../config/pricing';
import { ENVELOPE_SIZES, envelopeInk, envelopePaper, envelopeSize, flyerPaper, flyerSize, type GoodsSpec, type GoodsText } from '../../config/goods';
import { EnvelopeBack, EnvelopeFace, FlyerFace } from '../goods/designs';
import { cardPaperOption, cardPrintOption, cardSizeOption, type CardPaper, type CardPrintMode, type CardSize } from '../../config/business-card';

/**
 * 파란 바탕 위의 상품 그림과 짧은 설명 (영민님 12-26, 디자인 2안)
 * 손님이 고른 옵션에 맞춰 그림과 설명이 함께 바뀝니다.
 */

/** 그림의 한 곳을 가리키는 설명 — dot 은 가리키는 자리, bend 는 선이 꺾이는 x */
interface Callout {
  title: string;
  sub: string;
  dot: [number, number];
  bend?: number;
}

const LABEL_X = 222;

function Callouts({ rows, top }: { rows: Callout[]; top: number }) {
  return (
    <>
      {rows.map(({ title, sub, dot: [x, y], bend = 200 }, index) => {
        const line = top + index * 60;
        return (
          <g key={title}>
            <path d={`M${LABEL_X - 6} ${line - 5}H${bend}L${x} ${y}`} fill="none" stroke="#fff" />
            <circle cx={x} cy={y} r="3.5" fill="#FFD84D" stroke="#0E1A36" strokeWidth="1.5" />
            <text x={LABEL_X} y={line} fontSize="15" fontWeight="700" fill="#fff" letterSpacing="-0.4">
              {title}
            </text>
            <text x={LABEL_X} y={line + 18} fontSize="13" fill="#DCE8FF" letterSpacing="-0.4">
              {sub}
            </text>
          </g>
        );
      })}
    </>
  );
}

function Frame({ height, label, testId, children }: { height: number; label: string; testId: string; children: ReactNode }) {
  return (
    <svg
      role="img"
      aria-label={label}
      data-testid={testId}
      viewBox={`0 0 350 ${height}`}
      className="mx-auto block w-full max-w-[420px] overflow-visible"
    >
      {children}
    </svg>
  );
}

const describe = (rows: Callout[]) => rows.map((row) => `${row.title} ${row.sub}`).join(', ');

/** 여러 겹의 옅은 네모로 만든 그림자 */
function Shadow({ x, y, width, height }: { x: number; y: number; width: number; height: number }) {
  return (
    <>
      {Array.from({ length: 12 }, (_, k) => (
        <rect key={k} x={x - k * 3} y={y - k} width={width + k * 6} height={height + k * 4} rx={6 + k * 3} fill="#0A1F66" opacity="0.02" />
      ))}
    </>
  );
}

const LINE_WIDTHS = [118, 118, 104, 118, 118, 70, 118, 112, 118, 54];

function Coil() {
  return (
    <>
      {Array.from({ length: 16 }, (_, k) => 40 + k * 13).map((y) => (
        <g key={y}>
          <circle cx="96" cy={y} r="2.2" fill="#5F6B85" />
          <path d={`M96 ${y}C90 ${y - 8} 74 ${y - 7} 75 ${y + 1}S88 ${y + 8} 92 ${y + 6}`} fill="none" stroke="#C3CCDD" strokeWidth="2.6" strokeLinecap="round" />
        </g>
      ))}
    </>
  );
}

function Wire() {
  return (
    <>
      {Array.from({ length: 12 }, (_, k) => 40 + k * 17).map((y) => (
        <g key={y}>
          <rect x="91" y={y - 4} width="8" height="9" rx="1.5" fill="#5F6B85" />
          <path d={`M95 ${y - 2}H80a3 3 0 0 0 0 5H95M95 ${y + 3}H84`} fill="none" stroke="#D5DBE7" strokeWidth="2" strokeLinecap="round" />
        </g>
      ))}
    </>
  );
}

export interface BookArtProps {
  binding: BindingId;
  pages: number;
  sides: Sides;
  /** 1부의 종이 장수 (표지 포함) */
  sheets: number;
  /** 1부를 몇 권으로 나누는지 */
  volumes: number;
  /** 표지를 따로 넣는지 */
  hasCover: boolean;
  /** 종이 색과 설명 */
  paper: { name: string; sub: string; fill: string };
}

/** 제본한 책(또는 낱장) */
export function BookArt({ binding, pages, sides, sheets, volumes, hasCover, paper }: BookArtProps) {
  const bound = binding !== 'none';
  // 두꺼울수록 종이가 더 겹쳐 보입니다.
  const layers = Math.min(8, Math.max(1, Math.round(sheets / 10)));
  const count: Callout = {
    title: `종이 ${sheets.toLocaleString('ko-KR')}장`,
    sub: hasCover ? '본문과 표지를 더한 장수' : `${pages.toLocaleString('ko-KR')}쪽 ${SIDES_LABEL[sides]} 인쇄`,
    dot: [156, 112],
  };
  const rows: Callout[] = bound
    ? [
        { title: '앞 커버', sub: '반투명 백색', dot: [140, 46] },
        count,
        { title: '뒤 커버', sub: '검정', dot: [162, 160] },
        {
          title: binding === 'wire' ? '와이어링' : '크리스탈링',
          sub: volumes > 1 ? `${volumes}권으로 나눠 묶어요` : binding === 'wire' ? '금속 와이어 링' : '투명한 플라스틱 링',
          dot: [36, 203],
          bend: 88,
        },
      ]
    : [
        { title: paper.name, sub: paper.sub, dot: [140, 46] },
        count,
        { title: '제본 없음', sub: '낱장 그대로 드려요', dot: [157, 176] },
      ];

  return (
    <Frame height={250} label={`${bound ? '제본한 책' : '낱장'} 그림. ${describe(rows)}`} testId="product-art-book">
      <g transform="translate(-50 0) scale(0.8)">
        <g transform="rotate(-7 170 140)">
          <Shadow x={84} y={34} width={172} height={222} />
          {bound && <rect x={89 + layers * 1.6} y={27 + layers * 1.6} width="166" height="224" rx="3" fill="#1E1E1E" />}
          {Array.from({ length: layers }, (_, index) => layers - index).map((k) => (
            <rect
              key={k}
              x={87 + k * 1.6}
              y={25 + k * 1.6}
              width="165"
              height="223"
              rx="1.5"
              fill={k % 2 ? '#E9EDF5' : paper.fill}
              stroke="#CDD5E4"
              strokeWidth="0.6"
              transform={bound ? undefined : `rotate(${k * 0.7} 170 140)`}
            />
          ))}
          <rect x="86" y="24" width="166" height="224" rx="2" fill={paper.fill} stroke="#CDD5E4" strokeWidth="0.8" />
          <rect x="112" y="52" width="92" height="9" rx="2" fill="#1E4FD8" />
          <rect x="112" y="68" width="56" height="5" rx="2" fill="#FFD84D" />
          {LINE_WIDTHS.map((width, index) => (
            <rect key={index} x="112" y={96 + index * 13} width={width} height="4" rx="2" fill="#C3CCDD" />
          ))}
          {bound && (
            <>
              <path d="M86 24h166v224z" fill="#fff" opacity="0.28" />
              <path d="M178 24h30L112 248H86v-8z" fill="#fff" opacity="0.35" />
              {binding === 'wire' ? <Wire /> : <Coil />}
            </>
          )}
        </g>
      </g>
      <Callouts rows={rows} top={bound ? 34 : 60} />
    </Frame>
  );
}

/** 명함 두 장 — 앞면과 뒷면 */
export function CardArt({ size, paper, print }: { size: CardSize; paper: CardPaper; print: CardPrintMode }) {
  const shape = cardSizeOption(size);
  const stock = cardPaperOption(paper);
  const double = print === 'double4';
  // 두 규격을 같은 배율(1mm = 1.9)로 그립니다.
  const width = shape.widthMm * 1.9;
  const height = shape.heightMm * 1.9;
  const x = 18;
  const y = 98 - height / 2;
  const right = x + width;
  const rows: Callout[] = [
    { title: `${shape.widthMm} × ${shape.heightMm} mm`, sub: shape.caption.split(' · ')[0], dot: [right - 8, y + 22] },
    { title: stock.name.replace(/\s*\d+g$/, ''), sub: `${stock.gsm}g · ${stock.feel}`, dot: [right - 2, 96] },
    { title: double ? '뒷면도 인쇄해요' : '뒷면은 비어요', sub: `${cardPrintOption(print).short} 인쇄`, dot: [right + 2, y + height - 2] },
  ];
  return (
    <Frame height={186} label={`명함 그림. ${describe(rows)}`} testId="product-art-card">
      <g transform={`rotate(6 ${x + width / 2} 98)`}>
        <rect x={x + 7} y={y} width={width} height={height} rx="2" fill={double ? '#FFD84D' : stock.color} stroke="#CDD5E4" strokeWidth="0.8" />
        {!double && <rect x={x + 7} y={y} width={width} height={height} rx="2" fill="#0A1F66" opacity="0.12" />}
      </g>
      <g transform={`rotate(-4 ${x + width / 2} 98)`}>
        <Shadow x={x} y={y + 6} width={width} height={height - 6} />
        <rect x={x} y={y} width={width} height={height} rx="2" fill={stock.color} stroke="#CDD5E4" strokeWidth="0.8" />
        <g transform={`translate(${x + 12} ${y + 10}) scale(0.4)`}>
          <path d="M50 12H22a10 10 0 0 0-10 10v20a10 10 0 0 0 10 10h28" fill="none" stroke="#1E4FD8" strokeWidth="11" strokeLinecap="round" />
          <path d="M36 25h14l6 6v10H36z" fill="#FFD84D" />
        </g>
        <rect x={x + 17} y={y + height - 38} width="46" height="7" rx="2" fill="#1E4FD8" />
        <rect x={x + 17} y={y + height - 25} width="74" height="3.5" rx="1.7" fill="#C3CCDD" />
        <rect x={x + 17} y={y + height - 16} width="60" height="3.5" rx="1.7" fill="#C3CCDD" />
      </g>
      <Callouts rows={rows} top={42} />
    </Frame>
  );
}

const ART_TEXT: Record<GoodsSpec['type'], Partial<GoodsText>> = {
  envelope: { company: '한결디자인', phone: '031-000-0000', address: '고양시 일산동구 중앙로 1' },
  flyer: { headline: '1월 5일 문 엽니다', body: '문 여는 주 내내\n소금빵 3개 사면 1개 더', company: '오늘빵집', phone: '031-000-0000', address: '고양시 일산동구 중앙로 1' },
};

/** 봉투 또는 전단지 — 고른 크기·종이·면에 맞춰 바뀝니다 */
export function GoodsArt({ spec, text }: { spec: GoodsSpec; text: GoodsText }) {
  const envelope = spec.type === 'envelope';
  const size = envelope ? envelopeSize(spec.size) : flyerSize(spec.size);
  const paper = envelope ? envelopePaper(spec.paper) : flyerPaper(spec.paper);
  // 큰 것이 더 커 보이게 그리되, 작은 봉투의 글자도 읽히게 차이를 줄입니다. 가장 큰 것이 왼쪽 칸에 꼭 맞습니다.
  const scale = envelope ? (176 / size.widthMm) * (size.widthMm / ENVELOPE_SIZES[2].widthMm) ** 0.35 : 184 / 297;
  // 아직 안 적은 칸은 예시 글자로 채웁니다.
  const shown = { ...text };
  for (const [key, value] of Object.entries(ART_TEXT[spec.type])) if (!text[key as keyof GoodsText]) Object.assign(shown, { [key]: value });
  const width = size.widthMm * scale;
  const height = size.heightMm * scale;
  const frame = envelope ? 186 : 214;
  const x = 100 - width / 2;
  const y = frame / 2 - height / 2;
  const right = x + width;
  const back = !envelope && spec.sides === 'double';
  const rows: Callout[] = [
    { title: `${envelope ? '' : `${size.name} `}${size.widthMm} × ${size.heightMm} mm`, sub: envelope ? `${size.name} · ${size.use}` : size.use, dot: [right - 4, y + Math.min(24, height * 0.24)] },
    { title: paper.stock, sub: paper.name, dot: [right - 2, y + height * 0.5] },
    envelope
      ? { title: envelopeInk(spec.ink).name, sub: spec.ink === 'fill' ? '봉투 전체에' : shown.layout === 'flap' ? '뚜껑에만 넣어요' : '바탕은 종이 그대로', dot: [right - 4, y + height - 8] }
      : { title: back ? '뒷면도 인쇄해요' : '뒷면은 비어요', sub: back ? '양면 컬러' : '한 면 컬러', dot: [right, y + height - 10] },
  ];
  return (
    <Frame height={frame} label={`${envelope ? '봉투' : '전단지'} 그림. ${describe(rows)}`} testId={`product-art-${spec.type}`}>
      <rect x={x} y={y} width={width} height={height} fill={back ? '#FFD84D' : '#DDE4F2'} transform={`rotate(6 100 ${frame / 2})`} />
      <g transform={`rotate(-3 100 ${frame / 2})`}>
        <Shadow x={x} y={y + 4} width={width} height={height - 4} />
        <g transform={`translate(${x} ${y}) scale(${scale})`}>{envelope ? shown.layout === 'flap' ? <EnvelopeBack spec={spec} text={shown} /> : <EnvelopeFace spec={spec} text={shown} /> : <FlyerFace spec={spec} text={shown} />}</g>
      </g>
      <Callouts rows={rows} top={envelope ? 42 : 56} />
    </Frame>
  );
}
