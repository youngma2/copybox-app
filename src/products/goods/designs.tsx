import { envelopePaper, envelopeSize, flyerSize, goodsColor, type EnvelopeSpec, type FlyerSpec, type GoodsText } from '../../config/goods';

/**
 * 봉투·전단지 디자인 — 손님이 적은 글자로 바로 그립니다 (단위 mm).
 * 비어 있는 칸은 예시로 채워 옅게 보이고, 색은 CMYK 합 235% 를 넘지 않는 것만 씁니다 (config/goods.ts GOODS_COLORS).
 */

/** 한글 한 글자를 1로 본 글자 너비 */
const widthOf = (text: string) => [...text].reduce((sum, char) => sum + (/[ㄱ-힝]/.test(char) ? 0.92 : /\s/.test(char) ? 0.28 : 0.6), 0);

/** 칸 너비를 넘지 않는 글자 크기 */
const fit = (text: string, max: number, width: number) => Math.min(max, width / Math.max(1, widthOf(text)));

/** 낱말 단위로 줄을 나눕니다. 줄 수를 넘으면 마지막 줄을 … 로 끝냅니다 */
function wrap(text: string, size: number, width: number, maxLines: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.trim().split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (line && widthOf(next) * size > width) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    if (line) lines.push(line);
  }
  if (lines.length <= maxLines) return lines;
  return [...lines.slice(0, maxLines - 1), `${lines[maxLines - 1]}…`];
}

/** 적은 글자가 없으면 예시 — 예시는 옅게 */
const filled = (value: string, sample: string) => ({ text: value.trim() || sample, opacity: value.trim() ? 1 : 0.45 });

const FONT = { fontFamily: 'inherit' } as const;

/** 검은 글자 — 인쇄 때 먹 하나(K100)로 나오는 검정 (card-design.ts rgbToCmyk) */
const PEN = '#141414';

/** 봉투 앞면 (받는 분 주소는 비워 둠) */
export function EnvelopeFace({ spec, text, picture }: { spec: EnvelopeSpec; text: GoodsText; picture?: string | null }) {
  const { widthMm: width, heightMm: height } = envelopeSize(spec.size);
  const paper = envelopePaper(spec.paper);
  const color = goodsColor(text.color);
  const fill = spec.ink === 'fill';
  // 봉투가 커지면 글자와 여백도 같이 커집니다.
  const scale = Math.sqrt((width * height) / (220 * 105));
  const w = width / scale;
  const h = height / scale;
  // 두 색부터는 글자를 검정으로, 한 색이면 모두 고른 색으로 찍습니다.
  const ink = fill ? '#FFFFFF' : spec.ink === 'one' ? color.main : PEN;
  const accent = fill ? color.point : color.main;
  const mono = spec.ink === 'one' ? color.main : PEN;
  const company = filled(text.company, '회사 이름');
  const rows = [filled(text.address, '주소'), filled(text.phone, '전화번호'), ...(text.extra.trim() ? [filled(text.extra, '')] : [])];
  const big = text.layout === 'mark';
  const logo = big ? 17 : 11;
  const left = text.layout === 'side' ? 14 : 11;
  const textLeft = left + (picture || big ? logo + 4 : 0);
  const nameSize = fit(company.text, big ? 9.5 : 7.5, w * 0.45);
  return (
    <g style={FONT} transform={`scale(${scale})`}>
      {picture && !fill && spec.ink !== 'full' && <OneInk hex={mono} />}
      <rect width={w} height={h} fill={fill ? color.main : paper.fill} stroke="#CDD5E4" strokeWidth=".4" />
      {spec.paper === 'check110' && <Checks width={w} height={h} step={4 / scale} />}
      {text.layout === 'line' && <rect y={h - 3.2} width={w} height="3.2" fill={accent} />}
      {text.layout === 'side' && <rect width="4" height={h} fill={accent} />}
      {picture ? (
        <image href={picture} x={left} y="10" width={logo} height={logo} preserveAspectRatio="xMidYMid meet" filter={spec.ink === 'full' || fill ? undefined : `url(#one-ink-${mono.slice(1)})`} style={{ mixBlendMode: spec.ink === 'full' || fill ? undefined : 'multiply' }} />
      ) : (
        big && (
          <g transform={`translate(${left} 10)`}>
            <circle cx={logo / 2} cy={logo / 2} r={logo / 2} fill={fill ? '#FFFFFF' : accent} />
            <text x={logo / 2} y={logo / 2 + 3.6} fontSize="10" fontWeight="800" textAnchor="middle" fill={fill ? color.main : paper.fill} opacity={company.opacity}>
              {[...company.text][0]}
            </text>
          </g>
        )
      )}
      <text x={textLeft} y="17" fontSize={nameSize} fontWeight="800" fill={fill ? '#FFFFFF' : accent} opacity={company.opacity} letterSpacing="-.2">
        {company.text}
      </text>
      {rows.map((row, index) => (
        <text key={index} x={textLeft} y={24 + index * 5.4} fontSize={fit(row.text, 3.8, w * 0.52)} fill={ink} opacity={row.opacity}>
          {row.text}
        </text>
      ))}
      {[0, 1, 2, 3, 4].map((k) => (
        <rect key={k} x={w - 56 + k * 8.5} y={h - 25} width="6.5" height="8" fill="none" stroke={ink} strokeWidth=".4" />
      ))}
    </g>
  );
}

/** 로고를 잉크 한 가지로 찍은 모습 — 밝은 곳은 종이, 어두운 곳은 고른 색 */
function OneInk({ hex }: { hex: string }) {
  const rows = [1, 3, 5].map((at) => {
    const tone = parseInt(hex.slice(at, at + 2), 16) / 255;
    return [0.3, 0.59, 0.11].map((part) => (part * (1 - tone)).toFixed(3)).join(' ') + ` 0 ${tone.toFixed(3)}`;
  });
  return (
    <filter id={`one-ink-${hex.slice(1)}`} colorInterpolationFilters="sRGB">
      <feColorMatrix values={`${rows.join(' ')} 0 0 0 1 0`} />
    </filter>
  );
}

/** 은은한 체크무늬 */
function Checks({ width, height, step }: { width: number; height: number; step: number }) {
  const rows = (length: number) => Array.from({ length: Math.floor(length / step) }, (_, k) => (k + 1) * step);
  return <path d={[...rows(width).map((x) => `M${x} 0V${height}`), ...rows(height).map((y) => `M0 ${y}H${width}`)].join('')} stroke="#DDE1E8" strokeWidth=".25" fill="none" />;
}

/** 봉투 뒷면 — 뚜껑을 닫은 모습. [뚜껑 포인트]면 뚜껑에 색이 들어갑니다 */
export function EnvelopeBack({ spec, text }: { spec: EnvelopeSpec; text: GoodsText }) {
  const { widthMm: width, heightMm: height } = envelopeSize(spec.size);
  const paper = envelopePaper(spec.paper);
  const color = goodsColor(text.color);
  const base = spec.ink === 'fill' ? color.main : paper.fill;
  const flap = Math.min(45, height * 0.27);
  const company = filled(text.company, '회사 이름');
  const size = fit(company.text, flap * 0.24, width * 0.4);
  const shape = `M0 0H${width}L${width - flap * 0.5} ${flap - 3}Q${width - flap * 0.56} ${flap} ${width - flap * 0.7} ${flap}H${flap * 0.7}Q${flap * 0.56} ${flap} ${flap * 0.5} ${flap - 3}Z`;
  const pointed = text.layout === 'flap';
  return (
    <g style={FONT}>
      <rect width={width} height={height} fill={base} stroke="#CDD5E4" strokeWidth=".6" />
      {spec.paper === 'check110' && <Checks width={width} height={height} step={4} />}
      <path d={`M0 ${height}L${flap * 0.6} ${height - flap * 0.6}H${width - flap * 0.6}L${width} ${height}`} fill="none" stroke="#000" strokeOpacity=".14" strokeWidth=".6" />
      <path d={shape} fill={pointed ? (spec.ink === 'fill' ? color.point : color.main) : base} stroke="#000" strokeOpacity=".18" strokeWidth=".6" />
      {pointed && (
        <text x={width / 2} y={flap * 0.6} fontSize={size} fontWeight="700" textAnchor="middle" fill={spec.ink === 'fill' ? PEN : paper.fill} opacity={company.opacity}>
          {company.text}
        </text>
      )}
    </g>
  );
}

const lineRows = (lines: string[], x: number, y: number, size: number, gap: number, props: Record<string, string | number>) =>
  lines.map((line, index) => (
    <text key={index} x={x} y={y + index * gap} fontSize={size} {...props}>
      {line}
    </text>
  ));

/** 전단지 앞면 — A4 210×297 로 그리고 A5 는 같은 모양을 줄입니다 (비율이 같음) */
export function FlyerFace({ spec, text, picture }: { spec: FlyerSpec; text: GoodsText; picture?: string | null }) {
  const size = flyerSize(spec.size);
  const color = goodsColor(text.color);
  const headline = filled(text.headline, '큰 제목');
  const body = filled(text.body, '알리고 싶은 내용');
  const company = filled(text.company, '가게 이름');
  const phone = filled(text.phone, '전화번호');
  const address = filled(text.address, '주소');
  // 제목은 두 줄까지. 긴 제목은 글자를 줄입니다.
  const headSize = Math.max(17, Math.min(34, (170 * 2) / Math.max(1, widthOf(headline.text)) / 1.12));
  const head = wrap(headline.text, headSize, 176, 2);
  const bodySize = widthOf(body.text) > 70 ? 9 : 11.5;
  const bodyLines = wrap(body.text, bodySize, 170, 7);
  const bold = text.layout === 'bold';
  const warm = text.layout === 'warm';
  const bandHeight = 60 + head.length * headSize;
  const photoTop = bold ? bandHeight + 10 : 46 + head.length * headSize * 1.12;
  const photoHeight = picture ? Math.max(40, 226 - photoTop - bodyLines.length * bodySize * 1.5 - 8) : 0;
  const bodyTop = photoTop + photoHeight + (picture ? 16 : 14);
  const middle = warm ? 105 : 16;
  const anchor = warm ? 'middle' : 'start';
  return (
    <g style={FONT} transform={`scale(${size.widthMm / 210})`}>
      <rect width="210" height="297" fill={warm ? color.pale : '#FFFFFF'} stroke="#CDD5E4" strokeWidth=".6" />
      {bold && <rect width="210" height={bandHeight} fill={color.main} />}
      {text.layout === 'clean' && <rect x="16" y="20" width="22" height="3.4" fill={color.point} />}
      {bold && (
        <text x="16" y="30" fontSize={fit(company.text, 13, 170)} fontWeight="700" fill={color.point} opacity={company.opacity}>
          {company.text}
        </text>
      )}
      {lineRows(head, middle, (bold ? 40 : 28) + headSize, headSize, headSize * 1.1, { fontWeight: 900, textAnchor: anchor, letterSpacing: -1, fill: bold ? '#FFFFFF' : color.main, opacity: headline.opacity })}
      {picture && <image href={picture} x="16" y={photoTop} width="178" height={photoHeight} preserveAspectRatio="xMidYMid meet" />}
      {lineRows(bodyLines, middle, bodyTop + (picture ? 0 : 8), bodySize, bodySize * 1.5, { fontWeight: 600, textAnchor: anchor, fill: PEN, opacity: body.opacity })}
      <rect x={bold || warm ? 16 : 0} y={bold || warm ? 236 : 242} width={bold || warm ? 178 : 210} height={bold || warm ? 46 : 55} rx={bold || warm ? 5 : 0} fill={bold ? color.point : color.main} />
      <text x="105" y={bold || warm ? 250 : 257} fontSize={fit(company.text, 10, 150)} fontWeight="700" textAnchor="middle" fill={bold ? PEN : color.point} opacity={company.opacity}>
        {company.text}
      </text>
      <text x="105" y={bold || warm ? 265 : 273} fontSize={fit(phone.text, 16, 160)} fontWeight="900" textAnchor="middle" fill={bold ? PEN : '#FFFFFF'} opacity={phone.opacity}>
        {phone.text}
      </text>
      <text x="105" y={bold || warm ? 276 : 285} fontSize={fit([address.text, text.extra.trim()].filter(Boolean).join(' · '), 7.5, 168)} textAnchor="middle" fill={bold ? PEN : '#FFFFFF'} opacity={address.opacity}>
        {[address.text, text.extra.trim()].filter(Boolean).join(' · ')}
      </text>
    </g>
  );
}

/** 고른 상품 한 장 — viewBox 가 실제 mm 크기. 봉투의 [뚜껑 포인트]는 뒷면을 보여 주고, both 면 앞면도 아래에 같이 그립니다 */
export function GoodsFace({ spec, text, picture, both, className, label }: { spec: EnvelopeSpec | FlyerSpec; text: GoodsText; picture?: string | null; both?: boolean; className?: string; label?: string }) {
  const size = spec.type === 'envelope' ? envelopeSize(spec.size) : flyerSize(spec.size);
  const back = spec.type === 'envelope' && text.layout === 'flap';
  const gap = 12;
  const height = back && both ? size.heightMm * 2 + gap : size.heightMm;
  return (
    <svg viewBox={`-1 -1 ${size.widthMm + 2} ${height + 2}`} className={className} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {spec.type === 'flyer' ? (
        <FlyerFace spec={spec} text={text} picture={picture} />
      ) : (
        <>
          {back && <EnvelopeBack spec={spec} text={text} />}
          {(!back || both) && (
            <g transform={back ? `translate(0 ${size.heightMm + gap})` : undefined}>
              <EnvelopeFace spec={spec} text={text} picture={picture} />
            </g>
          )}
        </>
      )}
    </svg>
  );
}
