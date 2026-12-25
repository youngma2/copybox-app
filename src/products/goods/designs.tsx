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
const POST_RED = '#D0563F';

/** 봉투 바깥면 (받는 분 주소는 비워 둠) */
export function EnvelopeFace({ spec, text, picture }: { spec: EnvelopeSpec; text: GoodsText; picture?: string | null }) {
  const { widthMm: width, heightMm: height } = envelopeSize(spec.size);
  const paper = envelopePaper(spec.paper);
  const color = goodsColor(text.color);
  const kraft = spec.paper === 'kraft100';
  const filledBase = spec.base === 'fill';
  // 봉투가 커지면 글자와 여백도 같이 커집니다.
  const scale = Math.sqrt((width * height) / (220 * 105));
  const w = width / scale;
  const h = height / scale;
  const main = filledBase ? '#FFFFFF' : kraft ? '#4A2E1A' : color.main;
  const small = filledBase ? '#FFFFFF' : kraft ? '#4A2E1A' : '#3C4557';
  const accent = filledBase ? color.point : kraft ? '#4A2E1A' : color.main;
  const company = filled(text.company, '회사 이름');
  const rows = [filled(text.address, '주소'), filled(text.phone, '전화번호'), ...(text.extra.trim() ? [filled(text.extra, '')] : [])];
  const big = text.layout === 'mark';
  const logo = big ? 17 : 11;
  const left = text.layout === 'side' ? 16 : 11;
  const textLeft = left + (picture || big ? logo + 4 : 0);
  const nameSize = fit(company.text, big ? 9.5 : 7.5, w * 0.45);
  return (
    <g style={FONT} transform={`scale(${scale})`}>
      <rect width={w} height={h} fill={filledBase ? color.main : paper.fill} stroke="#CDD5E4" strokeWidth=".4" />
      {spec.paper === 'check110' && !filledBase && (
        <path
          d={[...Array.from({ length: Math.floor(w / 4) }, (_, k) => `M${(k + 1) * 4} 0V${h}`), ...Array.from({ length: Math.floor(h / 4) }, (_, k) => `M0 ${(k + 1) * 4}H${w}`)].join('')}
          stroke="#E3E6EC"
          strokeWidth=".25"
          fill="none"
        />
      )}
      {text.layout === 'line' && (
        <>
          <rect y={h - 6} width={w} height="6" fill={filledBase ? color.point : accent} />
          {!filledBase && !kraft && <rect y={h - 7.6} width={w} height="1.6" fill={color.point} />}
        </>
      )}
      {text.layout === 'side' && <rect width="7" height={h} fill={filledBase ? color.point : accent} />}
      {picture ? (
        <image href={picture} x={left} y="10" width={logo} height={logo} preserveAspectRatio="xMidYMid meet" />
      ) : (
        big && (
          <g transform={`translate(${left} 10)`}>
            <circle cx={logo / 2} cy={logo / 2} r={logo / 2} fill={filledBase ? '#FFFFFF' : accent} />
            <text x={logo / 2} y={logo / 2 + 3.6} fontSize="10" fontWeight="800" textAnchor="middle" fill={filledBase ? color.main : kraft ? paper.fill : '#FFFFFF'} opacity={company.opacity}>
              {[...company.text][0]}
            </text>
          </g>
        )
      )}
      <text x={textLeft} y="17" fontSize={nameSize} fontWeight="800" fill={main} opacity={company.opacity} letterSpacing="-.2">
        {company.text}
      </text>
      {rows.map((row, index) => (
        <text key={index} x={textLeft} y={24 + index * 5.4} fontSize={fit(row.text, 3.8, w * 0.52)} fill={small} opacity={row.opacity}>
          {row.text}
        </text>
      ))}
      {[0, 1, 2, 3, 4].map((k) => (
        <rect key={k} x={w - 56 + k * 8.5} y={h - 25} width="6.5" height="8" fill="none" stroke={filledBase ? '#FFFFFF' : kraft ? '#4A2E1A' : POST_RED} strokeWidth=".5" />
      ))}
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
      {lineRows(bodyLines, middle, bodyTop + (picture ? 0 : 8), bodySize, bodySize * 1.5, { fontWeight: 600, textAnchor: anchor, fill: '#1A2747', opacity: body.opacity })}
      <rect x={bold || warm ? 16 : 0} y={bold || warm ? 236 : 242} width={bold || warm ? 178 : 210} height={bold || warm ? 46 : 55} rx={bold || warm ? 5 : 0} fill={bold ? color.point : color.main} />
      <text x="105" y={bold || warm ? 250 : 257} fontSize={fit(company.text, 10, 150)} fontWeight="700" textAnchor="middle" fill={bold ? '#1A2747' : color.point} opacity={company.opacity}>
        {company.text}
      </text>
      <text x="105" y={bold || warm ? 265 : 273} fontSize={fit(phone.text, 16, 160)} fontWeight="900" textAnchor="middle" fill={bold ? '#1A2747' : '#FFFFFF'} opacity={phone.opacity}>
        {phone.text}
      </text>
      <text x="105" y={bold || warm ? 276 : 285} fontSize={fit([address.text, text.extra.trim()].filter(Boolean).join(' · '), 7.5, 168)} textAnchor="middle" fill={bold ? '#1A2747' : '#FFFFFF'} opacity={address.opacity}>
        {[address.text, text.extra.trim()].filter(Boolean).join(' · ')}
      </text>
    </g>
  );
}

/** 고른 상품 한 장 — viewBox 가 실제 mm 크기 */
export function GoodsFace({ spec, text, picture, className, label }: { spec: EnvelopeSpec | FlyerSpec; text: GoodsText; picture?: string | null; className?: string; label?: string }) {
  const size = spec.type === 'envelope' ? envelopeSize(spec.size) : flyerSize(spec.size);
  return (
    <svg viewBox={`-1 -1 ${size.widthMm + 2} ${size.heightMm + 2}`} className={className} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {spec.type === 'envelope' ? <EnvelopeFace spec={spec} text={text} picture={picture} /> : <FlyerFace spec={spec} text={text} picture={picture} />}
    </svg>
  );
}
