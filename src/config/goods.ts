/**
 * 봉투·전단지 — 종류·용지·수량별 판매가와 배송비 (설정·규칙층)
 *
 * ⚠ 지금 금액은 모두 **임시 가격**입니다 (12-26 영민님: "일단 중간 가격으로", 용지별 최종 가격은 영민님이 정함).
 * 금액을 바꾸는 순서:
 *   1) 아래 ENVELOPE_PRICE · ENVELOPE_FILL_PRICE · FLYER_PRICE · 배송비 표의 숫자를 고칩니다.
 *   2) `node scripts/goods-price-sql.mjs --write` 를 실행하면 supabase/schema_batch41.sql 의 금액표가 같은 숫자로 바뀝니다.
 *   3) 바뀐 schema_batch41.sql 을 DB에 다시 실행합니다 (여러 번 실행해도 안전).
 * DB가 새 주문 금액을 다시 계산하므로 둘이 다르면 주문이 거절됩니다.
 *
 * 이 파일은 worker(메일)와 시험 코드도 함께 읽으므로 다른 설정을 불러오지 않습니다.
 */

export type GoodsKind = 'envelope' | 'flyer';

export const GOODS_NAME: Record<GoodsKind, string> = { envelope: '봉투', flyer: '전단지' };

export function isGoods(product: unknown): product is GoodsKind {
  return product === 'envelope' || product === 'flyer';
}

/** 손님이 시안을 확정해야 인쇄하는 상품 — 명함·봉투·전단지 */
export function needsProof(product: string | null | undefined): boolean {
  return product === 'card' || isGoods(product);
}

/** 시안을 확인하는 상품의 이름 */
export function proofProductName(product: string): string {
  return isGoods(product) ? GOODS_NAME[product] : '명함';
}

/** 시안 확정 뒤 출고까지 (영업일) */
export const GOODS_LEAD: Record<GoodsKind, { days: number; text: string }> = {
  envelope: { days: 4, text: '3~4일' },
  flyer: { days: 3, text: '2~3일' },
};

export function goodsLeadLabel(kind: GoodsKind): string {
  return `시안 확정 후 영업일 ${GOODS_LEAD[kind].text} 출고`;
}

/* ------------------------------------------------------------------ 봉투 */

export type EnvelopeSize = 'small' | 'medium' | 'large';
export type EnvelopePaper = 'white120' | 'check110' | 'kraft100';
/** 인쇄 색 — 한 색 / 검정과 한 색 / 컬러 / 바탕까지 컬러(흰 봉투만) */
export type EnvelopeInk = 'one' | 'two' | 'full' | 'fill';

export const ENVELOPE_QTY = [500, 1000, 2000] as const;

export const ENVELOPE_SIZES: { id: EnvelopeSize; name: string; widthMm: number; heightMm: number; use: string }[] = [
  { id: 'small', name: '소봉투', widthMm: 220, heightMm: 105, use: '편지·청구서' },
  { id: 'medium', name: '중봉투', widthMm: 260, heightMm: 190, use: 'A5 서류' },
  { id: 'large', name: '대봉투', widthMm: 330, heightMm: 245, use: 'A4 서류' },
];

export const ENVELOPE_PAPERS: { id: EnvelopePaper; name: string; stock: string; note: string; fill: string }[] = [
  { id: 'white120', name: '흰 봉투', stock: '모조지 120g', note: '로고 색이 또렷해요.', fill: '#FFFFFF' },
  { id: 'check110', name: '체크무늬 봉투', stock: '레쟈크지 110g', note: '은은한 체크무늬가 있어 고급스러워요.', fill: '#FBFBF8' },
  { id: 'kraft100', name: '크라프트 봉투', stock: '크라프트지 98~100g', note: '갈색 종이에 검정으로 인쇄하면 멋스러워요.', fill: '#CFAE82' },
];

/** 판매가 (원, 부가세 포함) — 순서는 ENVELOPE_QTY 와 같습니다. 임시 가격 */
export const ENVELOPE_PRICE: Record<EnvelopeSize, Record<EnvelopePaper, Record<'one' | 'two' | 'full', [number, number, number]>>> = {
  small: {
    white120: { one: [39000, 46000, 79000], two: [39000, 46000, 79000], full: [39000, 46000, 79000] },
    check110: { one: [45000, 59000, 104000], two: [45000, 59000, 104000], full: [45000, 59000, 104000] },
    kraft100: { one: [41000, 58000, 89000], two: [50000, 60000, 106000], full: [50000, 60000, 106000] },
  },
  medium: {
    white120: { one: [90000, 105000, 194000], two: [90000, 105000, 194000], full: [90000, 105000, 194000] },
    check110: { one: [94000, 119000, 222000], two: [94000, 119000, 222000], full: [94000, 119000, 222000] },
    kraft100: { one: [54000, 81000, 132000], two: [66000, 100000, 160000], full: [103000, 120000, 224000] },
  },
  large: {
    white120: { one: [59000, 90000, 150000], two: [71000, 105000, 180000], full: [90000, 105000, 194000] },
    check110: { one: [69000, 111000, 192000], two: [81000, 119000, 221000], full: [94000, 119000, 222000] },
    kraft100: { one: [59000, 90000, 150000], two: [72000, 109000, 179000], full: [103000, 120000, 224000] },
  },
};

export const ENVELOPE_INKS: { id: EnvelopeInk; name: string; note: string }[] = [
  { id: 'one', name: '한 색', note: '검정·남색·빨강 가운데 하나로 찍어요' },
  { id: 'two', name: '두 색', note: '글자는 검정, 회사 이름은 남색이나 빨강' },
  { id: 'full', name: '컬러', note: '로고 색 그대로. 뚜껑에도 색을 넣을 수 있어요' },
  { id: 'fill', name: '바탕까지 컬러', note: '봉투 전체를 한 가지 색으로 채워요' },
];

/** 바탕을 색으로 채울 때 더하는 금액 (수량과 상관없음). 임시 가격 */
export const ENVELOPE_FILL_PRICE: Record<EnvelopeSize, number> = { small: 30000, medium: 42000, large: 42000 };

/** 배송비 — 순서는 ENVELOPE_QTY 와 같습니다 */
export const ENVELOPE_SHIPPING: Record<EnvelopeSize, [number, number, number]> = {
  small: [3000, 3500, 4500],
  medium: [4500, 9000, 18000],
  large: [4500, 9000, 18000],
};

/* ---------------------------------------------------------------- 전단지 */

export type FlyerSize = 'a5' | 'a4';
export type FlyerPaper = 'art90' | 'snow120' | 'art150';
export type FlyerSides = 'single' | 'double';

export const FLYER_SIZES: { id: FlyerSize; name: string; widthMm: number; heightMm: number; use: string; qty: [number, number] }[] = [
  { id: 'a5', name: 'A5', widthMm: 148, heightMm: 210, use: '손에 쥐기 좋은 크기', qty: [4000, 8000] },
  { id: 'a4', name: 'A4', widthMm: 210, heightMm: 297, use: '내용이 많을 때', qty: [2000, 4000] },
];

export const FLYER_PAPERS: { id: FlyerPaper; name: string; stock: string; note: string; bleedMm: number }[] = [
  { id: 'art90', name: '얇은 종이', stock: '아트지 90g', note: '매끈하고 가벼워요. 나눠 주기 좋아요.', bleedMm: 1 },
  { id: 'snow120', name: '도톰한 종이', stock: '스노우지 120g', note: '빛 반사가 적어 글씨가 잘 보여요.', bleedMm: 2 },
  { id: 'art150', name: '두꺼운 종이', stock: '아트지 150g', note: '매끈하고 빳빳해요. 오래 두고 보기 좋아요.', bleedMm: 2 },
];

/** 판매가 (원, 부가세 포함) — [적은 수량, 두 배 수량]. A5 4,000장과 A4 2,000장은 같은 값입니다. 임시 가격 */
export const FLYER_PRICE: Record<FlyerPaper, Record<FlyerSides, [number, number]>> = {
  art90: { single: [45000, 65000], double: [59000, 79000] },
  snow120: { single: [72000, 97000], double: [85000, 112000] },
  art150: { single: [85000, 112000], double: [97000, 125000] },
};

/** 배송비 (수량과 상관없음) — 120g·150g 은 어림값이라 오픈 전에 확인합니다 */
export const FLYER_SHIPPING: Record<FlyerPaper, number> = { art90: 9000, snow120: 12000, art150: 15000 };

/* ---------------------------------------------------------------- 주문 값 */

export interface EnvelopeSpec {
  type: 'envelope';
  size: EnvelopeSize;
  paper: EnvelopePaper;
  ink: EnvelopeInk;
  qty: number;
}

export interface FlyerSpec {
  type: 'flyer';
  size: FlyerSize;
  paper: FlyerPaper;
  sides: FlyerSides;
  qty: number;
  /** 나눠 주기 전 신고는 손님이 한다고 확인했는지 */
  reportAck: boolean;
}

/** 주문에 남는 상품 선택 (개인정보 없음) — orders.goods_spec */
export type GoodsSpec = EnvelopeSpec | FlyerSpec;

export type GoodsMake = 'design' | 'file';
export type GoodsLayout = 'plain' | 'line' | 'side' | 'mark' | 'flap' | 'warm' | 'bold' | 'clean';
export type GoodsColor = 'navy' | 'green' | 'red' | 'brown' | 'black';

export const GOODS_COLORS: { id: GoodsColor; name: string; main: string; point: string; pale: string }[] = [
  { id: 'navy', name: '남색', main: '#1F3F77', point: '#F5C445', pale: '#EAF0FA' },
  { id: 'green', name: '초록', main: '#2F6B5B', point: '#F1C66A', pale: '#EAF3EF' },
  { id: 'red', name: '빨강', main: '#B8382F', point: '#F6CF6B', pale: '#FBEDEA' },
  { id: 'brown', name: '갈색', main: '#7A4A2B', point: '#E9B65E', pale: '#FBF3E2' },
  // 인쇄 때 먹(K100)으로 나오는 검정. 회색빛을 섞으면 네 가지 잉크로 찍혀 작은 글자가 번집니다.
  { id: 'black', name: '먹색', main: '#141414', point: '#F2C94C', pale: '#F1F2F4' },
];

export const GOODS_LAYOUTS: Record<GoodsKind, { id: GoodsLayout; name: string }[]> = {
  envelope: [
    { id: 'plain', name: '글자만' },
    { id: 'line', name: '아래 줄' },
    { id: 'side', name: '옆 줄' },
    { id: 'mark', name: '로고 크게' },
    { id: 'flap', name: '뚜껑 포인트' },
  ],
  flyer: [
    { id: 'bold', name: '또렷하게' },
    { id: 'warm', name: '포근하게' },
    { id: 'clean', name: '깔끔하게' },
  ],
};

/**
 * 봉투 종이마다 어울리는 디자인 — 맨 앞이 추천이고, 없는 것은 고를 수 없습니다 (영민님 2026-12-26)
 * · 갈색 종이: 검정 한 색이나 두 색
 * · 무늬 있는 종이: 무늬를 살려 깔끔하게, 색은 뚜껑 정도에만
 * · 흰 종이: 색은 일부에만 (바탕 채우기는 고를 수 있지만 추천하지 않음)
 * 전단지 종이는 모두 아트지·스노우지라 색이 잘 나와 바탕까지 채운 디자인을 그대로 씁니다. 다른 종이를 더하면 여기처럼 나눕니다.
 */
export const ENVELOPE_STYLES: Record<EnvelopePaper, { inks: EnvelopeInk[]; layouts: GoodsLayout[]; color: GoodsColor; tip: string }> = {
  white120: { inks: ['full', 'one', 'two', 'fill'], layouts: ['line', 'mark', 'flap', 'side', 'plain'], color: 'navy', tip: '흰 봉투는 색을 조금만 쓰면 깔끔해요.' },
  check110: { inks: ['full', 'one', 'two'], layouts: ['flap', 'plain', 'mark'], color: 'navy', tip: '종이 무늬가 보이게 색은 뚜껑에만 넣는 것이 어울려요.' },
  kraft100: { inks: ['one', 'two', 'full'], layouts: ['plain', 'mark', 'flap'], color: 'black', tip: '갈색 종이에는 검정 한 색이 가장 또렷해요.' },
};

/** 한 색·두 색은 다 만든 봉투에 찍어서 가장자리와 뚜껑에는 색을 넣을 수 없습니다 */
const INNER_LAYOUTS: GoodsLayout[] = ['plain', 'mark'];
const INK_COLORS: Partial<Record<EnvelopeInk, GoodsColor[]>> = { one: ['black', 'navy', 'red'], two: ['navy', 'red'] };

/** 고른 상품에서 고를 수 있는 모양 — 맨 앞이 추천 */
export function layoutOptions(spec: GoodsSpec): { id: GoodsLayout; name: string }[] {
  if (spec.type === 'flyer') return GOODS_LAYOUTS.flyer;
  const wide = spec.ink === 'full' || spec.ink === 'fill';
  return ENVELOPE_STYLES[spec.paper].layouts.filter((id) => wide || INNER_LAYOUTS.includes(id)).flatMap((id) => GOODS_LAYOUTS.envelope.filter((row) => row.id === id));
}

/** 고른 상품에서 고를 수 있는 색 */
export function colorOptions(spec: GoodsSpec): typeof GOODS_COLORS {
  const ids = spec.type === 'envelope' ? INK_COLORS[spec.ink] : undefined;
  return ids ? ids.flatMap((id) => GOODS_COLORS.filter((row) => row.id === id)) : GOODS_COLORS;
}

/** 종이나 인쇄 색을 바꿨을 때 — 종이가 바뀌면 그 종이의 추천으로, 아니면 못 쓰게 된 것만 바꿉니다 */
export function fitStyle(spec: EnvelopeSpec, text: GoodsText, paperChanged: boolean): GoodsText {
  const layouts = layoutOptions(spec).map((row) => row.id);
  const colors = colorOptions(spec).map((row) => row.id);
  const color = paperChanged ? ENVELOPE_STYLES[spec.paper].color : text.color;
  return {
    ...text,
    layout: !paperChanged && layouts.includes(text.layout) ? text.layout : layouts[0],
    color: colors.includes(color) ? color : colors[0],
  };
}

/** 봉투·전단지에 넣을 내용과 고른 디자인 — orders.card_info 에 함께 둡니다 (보관 기간이 끝나면 같이 지워집니다) */
export interface GoodsText {
  make: GoodsMake;
  layout: GoodsLayout;
  color: GoodsColor;
  company: string;
  phone: string;
  address: string;
  /** 봉투 — 홈페이지·메일 같은 한 줄 / 전단지 — 여는 시간 같은 한 줄 */
  extra: string;
  /** 전단지만 */
  industry: string;
  headline: string;
  body: string;
}

export const EMPTY_GOODS_TEXT: Record<GoodsKind, GoodsText> = {
  envelope: { make: 'design', layout: 'line', color: 'navy', company: '', phone: '', address: '', extra: '', industry: '', headline: '', body: '' },
  flyer: { make: 'design', layout: 'bold', color: 'navy', company: '', phone: '', address: '', extra: '', industry: '', headline: '', body: '' },
};

const pick = <T extends { id: string }>(rows: T[], id: unknown): T => rows.find((row) => row.id === id) ?? rows[0];
export const envelopeSize = (id: unknown) => pick(ENVELOPE_SIZES, id);
export const envelopePaper = (id: unknown) => pick(ENVELOPE_PAPERS, id);
export const envelopeInk = (id: unknown) => ENVELOPE_INKS.find((row) => row.id === id) ?? ENVELOPE_INKS[2];
export const flyerSize = (id: unknown) => pick(FLYER_SIZES, id);
export const flyerPaper = (id: unknown) => pick(FLYER_PAPERS, id);
export const goodsColor = (id: unknown) => pick(GOODS_COLORS, id);

/** 고를 수 있는 수량 */
export function goodsQtyOptions(spec: GoodsSpec): readonly number[] {
  return spec.type === 'envelope' ? ENVELOPE_QTY : flyerSize(spec.size).qty;
}

export interface GoodsPrice {
  /** 인쇄비 (바탕 채우기 포함) */
  price: number;
  /** 그중 바탕 채우기 */
  fill: number;
  shipping: number;
}

/** 판매가와 배송비 — 표에 없는 조합이면 null */
export function goodsPrice(spec: GoodsSpec): GoodsPrice | null {
  const index = goodsQtyOptions(spec).indexOf(spec.qty);
  if (index < 0) return null;
  if (spec.type === 'envelope') {
    const base = ENVELOPE_PRICE[spec.size]?.[spec.paper]?.[spec.ink === 'fill' ? 'full' : spec.ink]?.[index];
    // 바탕 채우기는 흰 봉투만 — 다른 종이는 색이 잘 먹지 않습니다.
    if (!base || !ENVELOPE_STYLES[spec.paper].inks.includes(spec.ink)) return null;
    const fill = spec.ink === 'fill' ? ENVELOPE_FILL_PRICE[spec.size] : 0;
    return { price: base + fill, fill, shipping: ENVELOPE_SHIPPING[spec.size][index] };
  }
  const price = FLYER_PRICE[spec.paper]?.[spec.sides]?.[index];
  return price ? { price, fill: 0, shipping: FLYER_SHIPPING[spec.paper] } : null;
}

/** "대봉투 330×245mm · 크라프트지 98~100g · 한 색 · 500장" */
export function goodsSpecText(spec: GoodsSpec): string {
  const qty = `${spec.qty.toLocaleString('ko-KR')}장`;
  if (spec.type === 'envelope') {
    const size = envelopeSize(spec.size);
    return [
      `${size.name} ${size.widthMm}×${size.heightMm}mm`,
      envelopePaper(spec.paper).stock,
      envelopeInk(spec.ink).name,
      qty,
    ].join(' · ');
  }
  return [`전단지 ${flyerSize(spec.size).name}`, flyerPaper(spec.paper).stock, spec.sides === 'double' ? '양면' : '한 면', qty].join(' · ');
}

/** 내용을 "이름 값" 줄로 — 접수증·이력·관리자 화면·시안 요청에서 같이 씁니다 */
export function goodsTextRows(kind: GoodsKind, text: GoodsText): { label: string; value: string }[] {
  const design =
    text.make === 'file'
      ? '올린 파일로 인쇄'
      : `${GOODS_LAYOUTS[kind].find((row) => row.id === text.layout)?.name ?? ''} · ${goodsColor(text.color).name}`;
  return [
    ...(kind === 'flyer' ? [{ label: '업종', value: text.industry }] : []),
    { label: '디자인', value: design },
    ...(text.make === 'file'
      ? []
      : [
          ...(kind === 'flyer'
            ? [
                { label: '큰 제목', value: text.headline },
                { label: '알릴 내용', value: text.body },
              ]
            : []),
          { label: kind === 'flyer' ? '가게 이름' : '회사 이름', value: text.company },
          { label: '전화', value: text.phone },
          { label: '주소', value: text.address },
          { label: '한 줄 더', value: text.extra },
        ]),
  ].flatMap((row) => (row.value.trim() ? [{ label: row.label, value: row.value.trim() }] : []));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** 저장된 값 읽기 — 표에 없는 값이면 null */
export function asGoodsSpec(value: unknown): GoodsSpec | null {
  if (!isRecord(value) || !isGoods(value.type)) return null;
  const spec = value as unknown as GoodsSpec;
  return typeof spec.qty === 'number' ? spec : null;
}

export function asGoodsText(kind: unknown, value: unknown): GoodsText | null {
  if (!isGoods(kind) || !isRecord(value)) return null;
  const text = { ...EMPTY_GOODS_TEXT[kind] };
  for (const key of Object.keys(text) as (keyof GoodsText)[]) {
    if (typeof value[key] === 'string') Object.assign(text, { [key]: value[key] });
  }
  return text;
}

/* ------------------------------------------------------------ 안 받는 업종 */

/**
 * 만들지 않는 업종 (12-26 영민님)
 * · 봉투·전단지 모두: 대부업, 유흥·마사지·성매매, 도박
 * · 전단지만: 병원·치과·한의원(미리 심의), 학원·과외(표시할 것이 정해짐), 부동산 중개(중개사무소 정보 표시),
 *   등록한 곳만 광고할 수 있거나 등록번호를 꼭 적어야 하는 업종(중고차·폐차, 철거·전기공사, 반려동물, 여행사)
 *   — 번호가 맞는지 우리가 확인해야 하는 일은 받지 않습니다
 * 손님이 적은 업종·상호에서만 찾습니다. 놓친 것은 시안을 만들기 전에 사람이 봅니다.
 * 제일수산·매일수선·대부도·안마의자·토토로처럼 다른 뜻으로 쓰인 이름은 걸리지 않게 했습니다.
 */
const NEVER =
  /대부(?!도|분)|대출|일수(?!산|선|학|영|제|건)|사채|유흥|룸살롱|룸싸롱|단란주점|노래빠|노래바|호스트바|마사지|안마(?!의자)|성매매|도박|카지노|토토(?!로)|홀덤|바둑이/;
const NOT_ON_FLYER =
  /병원|의원|치과|성형|피부과|학원|교습소|과외|공부방|부동산|공인중개|중고차|폐차|철거|전기공사|애견|애묘|반려|펫샵|펫숍|펫호텔|여행사|투어/;

export const REFUSED_LINES: Record<GoodsKind, string[]> = {
  envelope: ['대부업·일수, 유흥업소·마사지, 성매매·도박'],
  flyer: ['대부업·일수, 유흥업소·마사지, 성매매·도박', '병원·치과·한의원, 학원·과외, 부동산 중개', '중고차·폐차, 철거·전기공사, 반려동물, 여행사'],
};

export const REFUSED_NOTE: Record<GoodsKind, string> = {
  envelope: '주문하셔도 만들지 않고 모두 환불해 드려요.',
  flyer: '법으로 광고가 까다롭게 정해진 업종이에요. 주문하셔도 만들지 않고 모두 환불해 드려요.',
};

/** 받지 않는 업종이면 찾은 낱말 */
export function refusedWord(kind: GoodsKind, text: Pick<GoodsText, 'industry' | 'company'>): string | null {
  const written = `${text.industry} ${text.company}`.replace(/\s+/g, '');
  return (NEVER.exec(written) ?? (kind === 'flyer' ? NOT_ON_FLYER.exec(written) : null))?.[0] ?? null;
}

export const FLYER_REPORT = {
  label: '전단지는 나눠 주기 전에 시청이나 구청에 신고해야 해요. 신고는 제가 직접 할게요.',
  note: '신고 도장이나 표시를 넣어 인쇄해야 하는 곳도 있으니, 나눠 주실 동네의 시청·구청에 먼저 물어보세요. 표시가 필요하면 시안을 확인할 때 알려 주세요.',
  error: '신고 확인에 체크해 주세요.',
};

/** 시안 기록의 첫 줄에 남기는 내용 (다른 상품은 빈 배열) */
export function goodsNote(product: string, text: GoodsText | null): string[] {
  return isGoods(product) && text ? goodsTextRows(product, text).map((row) => `${row.label}: ${row.value}`) : [];
}
