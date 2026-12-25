/**
 * AI가 그린 로고 그림 — 미리 뽑아 둘 목록과, 그림 AI(3060, Z-Image Turbo)에 시키는 말. 고칠 때는 이 파일만 고칩니다.
 *
 * 업종마다 느낌 아홉 가지 × 소재 세 가지를 미리 뽑고, 잘 나온 것만 골라 앱에 넣어 둡니다(영민님 2026-12-25).
 * 손님은 업종·느낌·색을 단추로 고르고 기다리지 않고 바로 봅니다. 색은 앱이 바꾸므로 그림은 모두 같은 파란색 세 단계로 뽑습니다.
 * 한 장의 문장 = 공통 틀 + 업종 소재 + 곁들이는 소재 + 구도 + 그림 느낌 + 색 + 공통 규칙.
 *  - 너무 단순하면 안 됩니다(영민님 2026-12-25). 소재 두 개를 한 덩어리로 묶고, 색 세 단계에 선과 면을 섞습니다. 명함에 1cm로 찍혀도 알아볼 만큼만.
 *  - 목록 만들기: node scripts/make-logo-list.mjs, 받은 그림 넣기: scripts/import-logos.py
 */

export type LogoLook = 'auto' | 'shape' | 'line' | 'cute' | 'hand' | 'brush' | 'badge' | 'korean' | 'block' | 'reverse';
export type LogoTone = 'auto' | 'warm' | 'cool' | 'dark' | 'green' | 'red' | 'pink' | 'purple' | 'gold' | 'mono';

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
  // 흰색이 그림의 일부인 느낌은 이것 하나뿐입니다
  { id: 'reverse', label: '흰 그림', prompt: 'solid flat shapes with thick inner line details, strong contrast', composition: 'both motifs drawn in pure white and pale sky blue on one solid very dark navy blue rounded square' },
];

/** 화면 색 단추 — 뽑아 둔 그림의 진한·중간·연한 곳에 차례로 칠합니다 */
export const LOGO_TONES: { id: LogoTone; label: string; colors: [] | [string, string, string] }[] = [
  { id: 'auto', label: '알아서', colors: [] },
  { id: 'warm', label: '따뜻한 색', colors: ['#6B3A1E', '#D98A3D', '#F6CF9C'] },
  { id: 'cool', label: '시원한 색', colors: ['#0B5563', '#2FA3B5', '#B4E1F2'] },
  { id: 'dark', label: '검정·남색', colors: ['#141A2E', '#3B4F86', '#B9C3D9'] },
  { id: 'green', label: '초록·연두', colors: ['#1B5E3C', '#6FAE4E', '#CFE6A8'] },
  { id: 'red', label: '빨강·검정', colors: ['#1C1C1C', '#C2272D', '#F3B9A6'] },
  { id: 'pink', label: '와인·분홍', colors: ['#8A2346', '#DE7597', '#F9D3DE'] },
  { id: 'purple', label: '보라·연보라', colors: ['#47297A', '#8D68C4', '#DCCBF2'] },
  { id: 'gold', label: '남색·금색', colors: ['#1B2B5E', '#D9A441', '#F1DDAA'] },
  { id: 'mono', label: '검정 한 색', colors: ['#141414', '#5C5C5C', '#C4C4C4'] },
];

/** 자주 오는 업종 — 단추로 보이는 것. 나머지는 위 '업종 그림'에서 고르거나 [직접 입력] */
export const LOGO_COMMON_TRADES = ['cafe', 'bakery', 'food', 'hair', 'beauty', 'academy', 'fitness', 'clinic', 'estate', 'build'];

/**
 * 업종마다 세 가지 소재. 한 번에 하나씩 써서 세 장이 서로 다르게 나옵니다(씨드만 바꾸면 구도가 거의 같음, 3060 시험 12-25).
 * 막연한 도형(뻗어 오르는 곡선)은 손이나 잎으로 그려서 눈에 보이는 물건으로만 적습니다(3060 비교 12-25).
 * 무늬 없는 공은 수정구슬처럼 나와서 쓰지 않습니다(운동, 3060 첫 81장 12-25).
 * 사람·손은 쓰지 않습니다. 필라테스 자세를 시켰더니 10장 모두 팔다리가 어색했습니다. 도구나 단순한 도형으로 대신합니다.
 */
export const LOGO_SUBJECTS: Record<string, [string, string, string]> = {
  cafe: ['a coffee cup seen from the side with one curl of steam', 'a single coffee bean', 'a coffee cup seen from above'],
  bakery: ['a round loaf of bread with three scores', 'a croissant', 'a round cookie with a few chips'],
  food: ['a rice bowl with a lid', 'a pair of chopsticks over a bowl', 'a cooking pot with a small flame'],
  bar: ['a beer mug with foam', 'a wine glass', 'two clinking glasses'],
  hair: ['a pair of open scissors', 'a hair dryer', 'a comb'],
  beauty: ['a lotus flower', 'a drop with a small sparkle', 'a small round cream jar'],
  dental: ['a clean single tooth', 'a tooth with a small sparkle', 'a tooth inside a shield'],
  clinic: ['a rounded medical cross', 'a heart with a heartbeat line', 'a leaf with a small medical cross'],
  fitness: ['a rolled-up exercise mat lying on its side with its spiral end showing', 'a dumbbell', 'a kettlebell'],
  music: ['a single music note', 'piano keys in a curve', 'an acoustic guitar'],
  art: ['a painter palette', 'a paint brush', 'a pencil'],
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
  design: ['a pencil crossing a ruler', 'a color wheel made of six wedges', 'a sheet of paper with a folded corner'],
  it: ['a rounded computer screen', 'connected dots forming a network', 'a square computer chip'],
  travel: ['a paper airplane', 'mountains with a sun', 'a small tent'],
  fashion: ['a clothes hanger', 'a needle and a loop of thread', 'a handbag'],
  farm: ['a carrot with leaves', 'a round fruit with a leaf', 'an ear of wheat'],
  sea: ['a fish', 'a shrimp', 'a shell'],
  delivery: ['a small truck', 'a box with an arrow', 'a delivery scooter'],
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

/** 상호에 이런 뜻이 있으면(달무늬 → 달) 이 그림도 함께 보여 줍니다. 업종을 모를 때도 여기서 고릅니다 */
export const LOGO_MEANINGS: { id: string; label: string; words: RegExp; subject: string; companions: [string, string, string] }[] = [
  { id: 'mean-moon', label: '달', words: /달빛|달무늬|보름|초승|^달| 달|moon/i, subject: 'a crescent moon', companions: ['small stars', 'a soft cloud', 'a tree branch'] },
  { id: 'mean-star', label: '별', words: /별|star/i, subject: 'a large five-pointed star', companions: ['two laurel branches', 'a crescent moon', 'a ribbon'] },
  { id: 'mean-sun', label: '해', words: /햇살|햇님|해님|태양|노을|sun/i, subject: 'a rising sun with rays', companions: ['a mountain ridge', 'two waves', 'curving leaves'] },
  { id: 'mean-cloud', label: '구름', words: /하늘|구름|sky|cloud/i, subject: 'a soft round cloud', companions: ['a small sun', 'a flying bird', 'a rainbow'] },
  { id: 'mean-tree', label: '나무', words: /숲|나무|솔|forest|tree/i, subject: 'a strong round tree', companions: ['a small bird', 'a rising sun', 'a winding path'] },
  { id: 'mean-flower', label: '꽃', words: /꽃|봄|flower|bloom/i, subject: 'a camellia flower', companions: ['curving leaves', 'a butterfly', 'a ribbon'] },
  { id: 'mean-wave', label: '바다', words: /바다|물결|파도|sea|ocean|wave/i, subject: 'a curling sea wave', companions: ['a small sailing boat', 'a rising sun', 'a sea gull'] },
  { id: 'mean-mountain', label: '산', words: /산들|산마루|봉우리|mountain/i, subject: 'three mountain peaks', companions: ['a rising sun', 'pine trees', 'a winding river'] },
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

/** 색을 셋만 시켜도 밝은 색·그림자 색을 더 넣는 그림이 있어(3060 비교 12-25) 한 번 더 못 박습니다. 앱이 이 세 단계를 손님이 고른 색으로 바꿉니다 */
const COLORS =
  'Use only three colors: very dark navy blue, medium blue and pale sky blue. Every shape is one flat even fill in exactly one of these colors, with no other colors, tints, shades or highlights.';

/** 흰색은 빈 곳으로만 — 앱이 흰색을 비워 색 있는 명함에서도 종이색이 보이게 합니다 */
const NO_WHITE_PAINT = 'White is only empty background, never a painted color, and light parts are pale sky blue.';

function autoLook(mood: string): PlateLook {
  if (/고급|모던|세련|우아/.test(mood)) return 'line';
  if (/친근|귀여|발랄/.test(mood)) return 'cute';
  if (/화려|개성/.test(mood)) return 'reverse';
  return 'badge';
}

/** '알아서'일 때 보여 주는 차례 — 볼거리가 많은 것부터, 단순한 도형은 맨 뒤 */
const AUTO_ORDER: PlateLook[] = ['badge', 'line', 'cute', 'block', 'hand', 'reverse', 'korean', 'brush', 'shape'];

/** 보여 줄 느낌 차례 — 고른 느낌이 맨 앞, '알아서'면 명함 분위기에 맞는 느낌부터 */
export function lookOrder(look: LogoLook, mood: string): PlateLook[] {
  const first = look === 'auto' ? autoLook(mood) : look;
  return [first, ...AUTO_ORDER.filter((id) => id !== first)];
}

const WARM_TRADES = /^(cafe|bakery|food|bar|flower|pet|farm|art|care|shop)$/;
const COOL_TRADES = /^(dental|clinic|fitness|sea|clean|travel|electric|it|beauty)$/;

/** '알아서'일 때의 색 — 업종과 분위기에 어울리는 네 가지. 상호마다 차례를 바꿔 씁니다 */
export function autoTones(mood: string, trade: string): Exclude<LogoTone, 'auto'>[] {
  if (/따뜻|친근|포근/.test(mood)) return ['warm', 'red', 'green', 'pink'];
  if (/고급|차분|신뢰/.test(mood)) return ['dark', 'gold', 'purple', 'mono'];
  if (WARM_TRADES.test(trade)) return ['warm', 'gold', 'green', 'pink'];
  return COOL_TRADES.test(trade) ? ['cool', 'green', 'gold', 'purple'] : ['dark', 'gold', 'red', 'cool'];
}

/** 미리 뽑을 그림 한 장 */
export interface LogoPlate {
  /** 파일 이름이기도 합니다 — bakery-badge-2 */
  id: string;
  /** 업종 id 또는 뜻 id */
  set: string;
  look: PlateLook;
  prompt: string;
}

export type PlateLook = Exclude<LogoLook, 'auto'>;

const LOOKS = LOGO_LOOKS.filter((row) => row.id !== 'auto');

function plate(set: string, no: number, at: number, subject: string, companions: string[]): LogoPlate {
  const { id, prompt, composition } = LOOKS[at];
  const companion = companions[(no + at) % companions.length];
  const shape = composition ?? COMPOSITIONS[(no + Math.floor(at / 3)) % COMPOSITIONS.length];
  return {
    id: `${set}-${id}-${no + 1}`,
    set,
    look: id as PlateLook,
    prompt: `${FRAME}. Main motif: ${subject}. Second motif: ${companion}. ${shape}. ${prompt}. ${COLORS} ${id === 'reverse' ? '' : `${NO_WHITE_PAINT} `}${RULES}`,
  };
}

/** 뽑을 그림 모두 — 업종마다 소재 3 × 느낌 9, 상호의 뜻마다 느낌 9. 자주 오는 업종이 앞에 옵니다 */
export function logoPlates(): LogoPlate[] {
  const trades = [...LOGO_COMMON_TRADES, ...Object.keys(LOGO_SUBJECTS).filter((id) => !LOGO_COMMON_TRADES.includes(id))];
  return [
    ...trades.flatMap((trade) => LOGO_SUBJECTS[trade].flatMap((subject, no) => LOOKS.map((_, at) => plate(trade, no, at, subject, LOGO_COMPANIONS[trade])))),
    ...LOGO_MEANINGS.flatMap(({ id, subject, companions }) => LOOKS.map((_, at) => plate(id, 0, at, subject, companions))),
  ];
}
