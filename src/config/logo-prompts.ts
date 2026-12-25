/**
 * AI가 그린 로고 — 매장 PC(3060, FLUX.2 klein)에 시키는 말을 만드는 곳. 고칠 때는 이 파일만 고칩니다.
 *
 * 손님은 업종·그림 느낌·색을 한 번에 하나씩 단추로 고르고(영민님 2026-12-25, 화면은 LogoWizard.tsx), 시키는 말은 화면에 보이지 않습니다.
 * 한 장의 문장 = 공통 틀 + 업종 소재 + 곁들이는 소재 + 구도 + 그림 느낌 + 색 + 공통 규칙.
 *  - 너무 단순하면 안 됩니다(영민님 2026-12-25). 소재 두 개를 한 덩어리로 묶고, 색 세 가지에 선과 면을 섞습니다. 명함에 1cm로 찍혀도 알아볼 만큼만.
 *  - 손님이 적은 글은 업종 [직접 입력] 하나만, 짧게 잘라 정해진 자리에만 넣습니다. 상호는 보내지 않고 뜻만 우리 말로 바꿔 씁니다.
 *  - 이 파일은 다른 것을 불러오지 않습니다. 연결할 때 Worker 가 그대로 가져다 문장을 만들어, 손님 화면에서 온 문장은 믿지 않습니다.
 */

export type LogoLook = 'auto' | 'shape' | 'line' | 'cute' | 'hand' | 'brush' | 'badge' | 'korean' | 'block' | 'reverse';
export type LogoTone = 'auto' | 'warm' | 'cool' | 'dark' | 'green' | 'red' | 'pink' | 'purple' | 'gold' | 'mono';

export interface LogoPictureOrder {
  /** 상호 — 달·별·꽃 같은 뜻과 영문 첫 글자만 씁니다 */
  name: string;
  /** 업종 목록 id. 목록에 없으면 '' */
  trade: string;
  /** 업종 [직접 입력] */
  tradeText: string;
  look: LogoLook;
  tone: LogoTone;
  /** 명함에 고른 분위기 — '알아서'일 때만 참고 */
  mood: string;
  /** 1 = 처음, 2·3 = 다른 그림 */
  round: number;
}

/** 화면 단추와 시키는 말 — 아홉 가지씩(영민님 2026-12-25). composition 이 있으면 회차별 구도 대신 씁니다 */
export const LOGO_LOOKS: { id: LogoLook; label: string; prompt: string; composition?: string }[] = [
  { id: 'auto', label: '알아서', prompt: '' },
  { id: 'shape', label: '단순한 도형', prompt: 'bold geometric shapes layered with a few thick inner lines and one striped or dotted area, solid flat fills' },
  { id: 'line', label: '고급스러운 선', prompt: 'elegant refined line art with even medium-thick lines, a few areas filled with solid color, graceful curves, premium feel' },
  { id: 'cute', label: '귀여운 그림', prompt: 'cute friendly drawing, soft rounded chubby shapes, a few playful details, solid flat fills' },
  { id: 'hand', label: '손그림', prompt: 'charming hand-drawn doodle, slightly uneven thick marker lines, flat color fills with a few hatching strokes' },
  { id: 'brush', label: '붓그림', prompt: 'expressive East Asian ink brush painting in confident strokes of varied thickness, solid ink, one bright accent' },
  { id: 'badge', label: '동그란 도장', prompt: 'vintage stamp emblem, thick engraved-style shapes with a few bold parallel lines', composition: 'the main motif large in the middle of a round double-ring emblem, the second motif repeated as small ornaments around the ring' },
  { id: 'korean', label: '전통 무늬', prompt: 'inspired by traditional Korean ornament and roof-tile patterns, symmetrical, solid flat shapes with thick curling lines', composition: 'both motifs arranged together as one round symmetrical ornament' },
  { id: 'block', label: '각진 조각', prompt: 'faceted low-poly shapes made of flat straight-edged pieces, crisp angles' },
  // 흰색이 그림의 일부인 느낌은 이것 하나뿐입니다 (logoKeepsWhite)
  { id: 'reverse', label: '흰 그림', prompt: 'solid flat shapes with thick inner line details, strong contrast', composition: 'both motifs drawn in pure white and a light accent color on one solid colored rounded square' },
];

export const LOGO_TONES: { id: LogoTone; label: string; colors: string[]; prompt: string }[] = [
  { id: 'auto', label: '알아서', colors: [], prompt: '' },
  { id: 'warm', label: '따뜻한 색', colors: ['#7A4526', '#F0A35E'], prompt: 'only three colors: warm chocolate brown, apricot orange and golden caramel' },
  { id: 'cool', label: '시원한 색', colors: ['#0B5563', '#9BD5F2'], prompt: 'only three colors: deep teal, light sky blue and fresh turquoise' },
  { id: 'dark', label: '검정·남색', colors: ['#141414', '#1B2B5E'], prompt: 'only three colors: black, deep navy blue and a cool medium gray' },
  { id: 'green', label: '초록·연두', colors: ['#1F6B45', '#A6CF6A'], prompt: 'only three colors: deep forest green, fresh light green and a warm olive' },
  { id: 'red', label: '빨강·검정', colors: ['#C2272D', '#1C1C1C'], prompt: 'only three colors: strong red, black and a warm coral' },
  { id: 'pink', label: '와인·분홍', colors: ['#8A2346', '#F2A9BE'], prompt: 'only three colors: deep wine red, soft pink and a rose pink' },
  { id: 'purple', label: '보라·연보라', colors: ['#56358A', '#C6A9E8'], prompt: 'only three colors: deep purple, light lavender and a medium violet' },
  { id: 'gold', label: '남색·금색', colors: ['#1B2B5E', '#D9A441'], prompt: 'only three colors: deep navy blue, muted gold and a lighter denim blue' },
  { id: 'mono', label: '검정 한 색', colors: ['#141414', '#141414'], prompt: 'only one color: solid black, with white line details cut into the black areas' },
];

/** 자주 오는 업종 — 단추로 보이는 것. 나머지는 위 '업종 그림'에서 고르거나 [직접 입력] */
export const LOGO_COMMON_TRADES = ['cafe', 'bakery', 'food', 'hair', 'beauty', 'academy', 'fitness', 'clinic', 'estate', 'build'];

/**
 * 업종마다 세 가지 소재. 한 번에 하나씩 써서 세 장이 서로 다르게 나옵니다(씨드만 바꾸면 구도가 거의 같음, 3060 시험 12-25).
 * 막연한 도형(뻗어 오르는 곡선)은 손이나 잎으로 그려서 눈에 보이는 물건으로만 적습니다(3060 비교 12-25).
 * 사람·손은 쓰지 않습니다. 필라테스 자세를 시켰더니 10장 모두 팔다리가 어색했습니다. 도구나 단순한 도형으로 대신합니다.
 */
export const LOGO_SUBJECTS: Record<string, [string, string, string]> = {
  cafe: ['a coffee cup seen from the side with one curl of steam', 'a single coffee bean', 'a coffee cup seen from above'],
  bakery: ['a round loaf of bread with three scores', 'a croissant', 'a round cookie with a few chips'],
  food: ['a rice bowl with a lid', 'a pair of chopsticks over a bowl', 'a cooking pot with a small flame'],
  bar: ['a beer mug with foam', 'a wine glass', 'two clinking glasses'],
  hair: ['a pair of open scissors', 'a flowing strand of hair forming a wave', 'a comb'],
  beauty: ['a lotus flower', 'a drop with a small sparkle', 'a single petal curl'],
  dental: ['a clean single tooth', 'a tooth with a small sparkle', 'a smiling tooth shape'],
  clinic: ['a rounded medical cross', 'a heart with a heartbeat line', 'a leaf with a small medical cross'],
  fitness: ['a large round exercise ball resting on one curved mat line', 'a dumbbell', 'a kettlebell'],
  music: ['a single music note', 'piano keys in a curve', 'an acoustic guitar'],
  art: ['a painter palette', 'a paint brush stroke', 'a pencil'],
  academy: ['an open book', 'a graduation cap', 'a pencil growing a small leaf'],
  photo: ['a camera seen from the front', 'a camera aperture', 'a simple photo frame with a sun'],
  flower: ['a tulip', 'a small potted plant', 'a round five-petal flower'],
  pet: ['a paw print', 'a sitting dog silhouette', 'a sitting cat silhouette'],
  car: ['a car seen from the side', 'a steering wheel', 'a wrench'],
  interior: ['an armchair', 'a pendant lamp', 'a simple room corner with a window'],
  build: ['a hard hat', 'three building blocks forming a house', 'a crane hook'],
  electric: ['a lightning bolt', 'a light bulb', 'a plug forming a leaf'],
  estate: ['a house with a roof', 'a key with a house-shaped head', 'three buildings of different heights'],
  law: ['a balanced scale', 'a rising bar chart', 'a shield'],
  design: ['a pencil crossing a ruler', 'overlapping circles', 'a sheet of paper with a folded corner'],
  it: ['a rounded computer screen', 'connected dots forming a network', 'an abstract microchip'],
  travel: ['a paper airplane', 'mountains with a sun', 'a small tent'],
  fashion: ['a clothes hanger', 'a needle and a loop of thread', 'a handbag'],
  farm: ['a leaf with a grain of rice', 'a round fruit with a leaf', 'an ear of wheat'],
  sea: ['a fish', 'a wave with a fish tail', 'a shell'],
  delivery: ['a small truck', 'a box with an arrow', 'a fast moving wheel'],
  clean: ['a water drop with a sparkle', 'soap bubbles', 'a folded clean towel'],
  care: ['a heart with a small house inside', 'a small sprout growing from a heart', 'two overlapping hearts of different sizes'],
  shop: ['a small storefront with an awning', 'a shopping bag', 'a gift box'],
};

/** 곁들이는 소재 — 업종 소재와 한 덩어리로 묶습니다. 회차마다 짝을 바꿔 아홉 장이 모두 다른 짝이 됩니다 */
const LOGO_COMPANIONS: Record<string, [string, string, string]> = {
  cafe: ['two coffee leaves', 'a rising sun', 'a small heart-shaped swirl'],
  bakery: ['ears of wheat', 'a whisk', 'a small star-shaped cookie'],
  food: ['a pair of chopsticks', 'curling steam', 'green onion slices and leaves'],
  bar: ['hop leaves', 'a bunch of grapes', 'small stars'],
  hair: ['two curved leaves', 'a curling lock of hair', 'a small flower'],
  beauty: ['two curved leaves', 'a round mirror', 'small sparkles'],
  dental: ['a mint leaf', 'a toothbrush', 'small sparkles'],
  clinic: ['two curved leaves', 'a shield', 'a small heart'],
  fitness: ['a lotus flower', 'a rising sun', 'two laurel branches'],
  music: ['a flowing five-line staff', 'a sound wave', 'small stars'],
  art: ['a splash of paint drops', 'a flower', 'a folded ribbon of color'],
  academy: ['two laurel branches', 'a small star', 'a sprouting leaf'],
  photo: ['a small flower', 'a ring of light rays', 'a mountain'],
  flower: ['curving leaves', 'a ribbon', 'a butterfly'],
  pet: ['a small bone', 'a heart', 'a round collar with a bell'],
  car: ['a gear', 'a winding road', 'two wings'],
  interior: ['a potted plant', 'a house roof', 'a round window'],
  build: ['a gear', 'a row of bricks', 'a house roof'],
  electric: ['a gear', 'a ring of light rays', 'a small house'],
  estate: ['a tree', 'a rising sun', 'a winding path'],
  law: ['two laurel branches', 'a classical column', 'a small star'],
  design: ['a color swatch fan', 'a flower made of simple petals', 'a paper airplane'],
  it: ['a ring of orbiting dots', 'a small cloud', 'a hexagon grid'],
  travel: ['a rising sun', 'a compass', 'a wave'],
  fashion: ['a ribbon bow', 'a button', 'a small flower'],
  farm: ['a rising sun', 'rows of a plowed field', 'a small basket'],
  sea: ['two waves', 'an anchor', 'small bubbles'],
  delivery: ['a map pin', 'a pair of wings', 'speed lines'],
  clean: ['two fresh leaves', 'a round brush', 'a small house'],
  care: ['two curved leaves', 'a dove', 'a rising sun'],
  shop: ['a small star', 'a ribbon', 'a potted plant'],
};
const ANY_COMPANION = ['two curved leaves', 'a small star', 'a rising sun'];

/** 상호에 이런 뜻이 있으면 한 회차에 한 장은 이것과 묶습니다 */
const NAME_MEANINGS: [RegExp, string][] = [
  [/달빛|달무늬|보름|초승|^달| 달|moon/i, 'a crescent moon'],
  [/별|star/i, 'a star'],
  [/햇살|햇님|해님|태양|노을|sun/i, 'a rising sun'],
  [/하늘|구름|sky|cloud/i, 'a soft cloud'],
  [/숲|나무|forest|tree/i, 'a tree'],
  [/꽃|봄|flower|bloom/i, 'a small flower'],
  [/바다|물결|파도|sea|ocean|wave/i, 'a wave'],
  [/산들|산마루|봉우리|mountain/i, 'a mountain'],
];

/** 같은 소재라도 회차마다 다르게. [느낌]에 정해진 구도가 있으면 그것을 씁니다 */
const COMPOSITIONS = [
  'both motifs joined into one compact mark with a clever connection',
  'a round emblem with the main motif large in the middle and the second motif repeated along the ring',
  'a balanced crest with the main motif in the middle and the second motif curving on both sides',
];

const FRAME = 'Professional flat vector logo emblem with crafted, distinctive detail';
/**
 * 가장 중요한 규칙 — 글자가 들어가면 못 씁니다.
 * 조각이 서로 붙거나 가려지면 못 쓰는 그림이 많아(3060 시험, 과자점 10장 중 6장) 사이를 띄우게 하고, 명함에 1cm로 찍히므로 가는 선은 뺍니다.
 */
const RULES =
  'Only objects, plants, animals or abstract shapes. Every part is complete, with clear white gaps between neighboring parts. No hairlines, no tiny specks, still recognizable when printed one centimeter wide. The emblem is centered and fills most of the image. Pure solid white background. No text, no letters, no numbers, no words. No shadow, no gradient, no texture, no mockup, no watermark.';

/** 색을 셋만 시켜도 밝은 색·그림자 색을 더 넣는 그림이 있어(3060 비교 12-25) 한 번 더 못 박습니다 */
const FLAT_COLORS = 'Every shape is one flat even fill in exactly one of these colors, with no other colors, tints, shades or highlights.';

/** 흰색은 빈 곳으로만 — 앱이 흰색을 비워 색 있는 명함에서도 종이색이 보이게 합니다 */
const NO_WHITE_PAINT = 'White is only empty background, never a painted color, and light parts use the lightest of the chosen colors.';

/** 따라 그리게 하는 말과 널리 알려진 상표 — 지우고, 남는 것이 없으면 기본 문구로 */
const COPY_WORDS = /처럼|같은|같이|비슷한?|따라|스타일|느낌|로고|상표|브랜드|like|style|logo|brand/gi;
const BRANDS =
  /스타벅스|이디야|투썸|메가커피|컴포즈|빽다방|파리바게뜨|파리바게트|뚜레쥬르|던킨|배스킨|맥도날드|버거킹|롯데리아|교촌|비비큐|나이키|아디다스|푸마|구찌|샤넬|루이비통|에르메스|프라다|롤렉스|애플|아이폰|삼성|엘지|현대|기아|벤츠|테슬라|포르쉐|구글|유튜브|인스타그램|페이스북|카카오|네이버|쿠팡|배달의민족|디즈니|미키|포켓몬|피카츄|산리오|헬로키티|뽀로로|카카오프렌즈|라이언|마블|starbucks|mcdonald'?s?|burger ?king|nike|adidas|puma|gucci|chanel|louis ?vuitton|hermes|prada|rolex|apple|iphone|samsung|\blg\b|hyundai|\bkia\b|\bbmw\b|mercedes|tesla|porsche|google|youtube|instagram|facebook|kakao|naver|coupang|disney|mickey|pokemon|pikachu|sanrio|hello ?kitty|marvel/gi;

/** 손님이 적은 업종 → 짧은 낱말만. 쓸 것이 없으면 '' */
export function cleanTradeText(raw: string): string {
  return raw
    .normalize('NFC')
    .replace(BRANDS, ' ')
    .replace(COPY_WORDS, ' ')
    .replace(/[^\p{L}\s·]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 16)
    .trim();
}

function autoLook(mood: string): LogoLook {
  if (/고급|모던|세련|우아/.test(mood)) return 'line';
  if (/친근|귀여|발랄/.test(mood)) return 'cute';
  if (/화려|개성/.test(mood)) return 'reverse';
  return 'badge';
}

/** '알아서'일 때 보여 주는 차례 — 볼거리가 많은 것부터, 단순한 도형은 맨 뒤 */
const AUTO_ORDER: LogoLook[] = ['badge', 'line', 'cute', 'block', 'hand', 'reverse', 'korean', 'brush', 'shape'];

/** '알아서'는 분위기에 맞는 느낌부터, 아홉 장이 모두 다른 느낌으로 */
function lookFor(order: LogoPictureOrder, no: number): LogoLook {
  if (order.look !== 'auto') return order.look;
  const first = autoLook(order.mood);
  const rest = AUTO_ORDER.filter((id) => id !== first);
  return [first, ...rest][no] ?? first;
}

const WARM_TRADES = /^(cafe|bakery|food|bar|flower|pet|farm|art|care|shop)$/;
const COOL_TRADES = /^(dental|clinic|fitness|sea|clean|travel|electric|it|beauty)$/;

/** '알아서'일 때의 색 */
export function autoTone(mood: string, trade: string): LogoTone {
  if (/따뜻|친근|포근/.test(mood)) return 'warm';
  if (/고급|차분|신뢰/.test(mood)) return 'dark';
  return WARM_TRADES.test(trade) ? 'warm' : COOL_TRADES.test(trade) ? 'cool' : 'dark';
}

const roundOf = (order: LogoPictureOrder) => Math.min(3, Math.max(1, Math.floor(order.round) || 1));

/** 세 장마다 흰색이 그림의 일부인지 — 아니면 앱이 안쪽 흰색까지 비웁니다 */
export function logoKeepsWhite(order: LogoPictureOrder): boolean[] {
  return [0, 1, 2].map((index) => lookFor(order, (roundOf(order) - 1) * 3 + index) === 'reverse');
}

/** 그림 세 장에 하나씩 시키는 말 */
export function logoPrompts(order: LogoPictureOrder): string[] {
  const tone = order.tone === 'auto' ? autoTone(order.mood, order.trade) : order.tone;
  const tonePrompt = LOGO_TONES.find((row) => row.id === tone)?.prompt ?? '';
  const text = cleanTradeText(order.tradeText);
  const subjects = LOGO_SUBJECTS[order.trade] ?? [
    text ? `one simple tool or product used in this kind of business: "${text}"` : 'a simple abstract leaf-like shape',
    text ? `an abstract symbol for this kind of business: "${text}"` : 'an abstract mark made of two overlapping circles',
    'an abstract balanced geometric mark',
  ];
  const companions = LOGO_COMPANIONS[order.trade] ?? ANY_COMPANION;
  const meaning = NAME_MEANINGS.find(([word]) => word.test(order.name))?.[1];
  const round = roundOf(order);
  return subjects.map((subject, index) => {
    const look = lookFor(order, (round - 1) * 3 + index);
    const { prompt: lookPrompt = '', composition: fixed } = LOGO_LOOKS.find((row) => row.id === look) ?? {};
    const companion = index === round - 1 && meaning ? meaning : companions[(index + round - 1) % companions.length];
    const composition = fixed ?? COMPOSITIONS[(index + round - 1) % COMPOSITIONS.length];
    return `${FRAME}. Main motif: ${subject}. Second motif: ${companion}. ${composition}. ${lookPrompt}. ${tonePrompt}. ${FLAT_COLORS} ${look === 'reverse' ? '' : `${NO_WHITE_PAINT} `}${RULES}`;
  });
}
