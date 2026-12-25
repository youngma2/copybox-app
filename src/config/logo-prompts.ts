/**
 * AI가 그린 로고 그림 — 미리 뽑아 둘 목록과, 그림 AI(3060, Z-Image Turbo)에 시키는 말. 업종마다의 갈래와 그림은 logo-ideas.ts 에 있습니다.
 *
 * 업종마다 갈래 × 느낌 아홉 가지를 미리 뽑고, 잘 나온 것만 골라 앱에 넣어 둡니다(영민님 2026-12-25).
 * 손님은 업종·느낌·색을 단추로 고르고 기다리지 않고 바로 봅니다. 색은 앱이 바꾸므로 그림은 모두 같은 파란색 세 단계로 뽑습니다.
 * 한 장의 문장 = 공통 틀 + 그림 + 배치(테두리) + 갈래 분위기 + 그림 느낌 + 색 + 공통 규칙.
 *  - 너무 단순하면 안 됩니다(영민님 2026-12-25). 물건 하나만 덩그러니 두지 않고, 색 세 단계에 선과 면을 섞습니다. 명함에 1cm로 찍혀도 알아볼 만큼만.
 *  - 목록 만들기: node scripts/make-logo-list.mjs(업종 하나씩), 받은 그림 넣기: scripts/import-logos.py
 */

import { LOGO_KINDS, type LogoKind } from './logo-ideas';

export { LOGO_KINDS, LOGO_STUDIED } from './logo-ideas';

export type LogoLook = 'auto' | 'shape' | 'line' | 'cute' | 'hand' | 'brush' | 'badge' | 'korean' | 'block' | 'reverse';
export type LogoTone = 'auto' | 'warm' | 'cool' | 'dark' | 'green' | 'red' | 'pink' | 'purple' | 'gold' | 'mono';

/** 화면 단추와 시키는 말 — 아홉 가지씩(영민님 2026-12-25). frames 가 있으면 테두리 없는 배치 대신 회차마다 하나씩 씁니다 */
export const LOGO_LOOKS: { id: LogoLook; label: string; prompt: string; frames?: string[] }[] = [
  { id: 'auto', label: '알아서', prompt: '' },
  { id: 'shape', label: '단순한 도형', prompt: 'bold geometric shapes layered with a few thick inner lines and one area with wide stripes, solid flat fills' },
  { id: 'line', label: '고급스러운 선', prompt: 'elegant refined line art with even medium-thick lines, a few areas filled with solid color, graceful curves, premium feel' },
  { id: 'cute', label: '귀여운 그림', prompt: 'cute friendly drawing, soft rounded chubby shapes, a few playful details, solid flat fills' },
  { id: 'hand', label: '손그림', prompt: 'charming hand-drawn doodle, slightly uneven thick marker lines, flat color fills with a few wide parallel strokes' },
  { id: 'brush', label: '붓그림', prompt: 'expressive East Asian ink brush painting in confident strokes of varied thickness, solid ink, one bright accent' },
  { id: 'badge', label: '동그란 도장', prompt: 'bold vintage stamp design, thick clean-edged shapes with a few bold parallel lines', frames: ['inside a plain round stamp with one thick ring', 'inside a round seal with a scalloped edge', 'breaking out of the top edge of a solid half circle', 'inside a thick shield-shaped outline'] },
  { id: 'korean', label: '전통 무늬', prompt: 'inspired by traditional Korean folk painting and wood carving, solid flat shapes with thick curling lines', frames: ['inside a thick eight-sided window frame', 'inside a square wooden lattice window frame', 'no frame, the object itself drawn with thick curling folk-art lines', 'inside a wide folding-fan-shaped panel with a thick border'] },
  { id: 'block', label: '각진 조각', prompt: 'faceted low-poly shapes made of large flat straight-edged pieces, each piece filled with one of the three colors, crisp angles' },
  // 흰색이 그림의 일부인 느낌은 이것 하나뿐입니다
  { id: 'reverse', label: '흰 그림', prompt: 'solid flat shapes with thick inner line details, strong contrast, everything drawn in pure white and pale sky blue', frames: ['on one solid very dark navy blue rounded square', 'on one solid very dark navy blue square tilted onto its corner', 'on one solid very dark navy blue arched window shape with a flat bottom', 'on one solid very dark navy blue wide rectangle with fully rounded ends'] },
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

type Colors3 = [string, string, string];
type MoreTone = 'mocha' | 'forest' | 'slate' | 'blackgold' | 'wine' | 'brick' | 'coral' | 'ember' | 'mint' | 'sky';
/** 그림에 칠할 수 있는 배색 */
export type PlateTone = Exclude<LogoTone, 'auto'> | MoreTone;

/** '알아서'일 때만 쓰는 배색 — 고르는 단추는 아홉 가지 그대로 두고, 같은 업종도 가게 갈래마다 다른 색이 나오게(영민님 2026-12-25) */
export const LOGO_MORE_TONES: Record<MoreTone, Colors3> = {
  mocha: ['#4B3428', '#A98467', '#EADBC8'],
  forest: ['#173D2F', '#7C9A7E', '#EFE3C2'],
  slate: ['#22304A', '#7C8798', '#D5DAE1'],
  blackgold: ['#17130E', '#B98A2E', '#EBD9A8'],
  wine: ['#5A1730', '#A8506A', '#F0E0CC'],
  brick: ['#7A2E1D', '#CF6A42', '#F6D2B4'],
  coral: ['#A3413A', '#EC8F78', '#FCDDCB'],
  ember: ['#23201D', '#E0702A', '#F8D3AE'],
  mint: ['#0E4F4A', '#4FB09B', '#C9EDE0'],
  sky: ['#143F8F', '#3F86DB', '#C4DDF7'],
};

/** 멀리서 비슷해 보이는 색끼리 — 한 번에 보이는 세 장은 서로 다른 계열로 */
export const TONE_FAMILY: Record<PlateTone, string> = {
  warm: 'brown', mocha: 'brown', cool: 'teal', mint: 'teal', dark: 'navy', slate: 'navy', green: 'green', forest: 'green',
  red: 'red', brick: 'red', coral: 'red', pink: 'pink', wine: 'pink', purple: 'purple', gold: 'gold', blackgold: 'gold', mono: 'black', ember: 'orange', sky: 'blue',
};

/** 자주 오는 업종 — 단추로 보이는 것. 나머지는 위 '업종 그림'에서 고르거나 [직접 입력] */
export const LOGO_COMMON_TRADES = ['cafe', 'bakery', 'food', 'hair', 'nail', 'beauty', 'academy', 'fitness', 'clinic', 'estate', 'build'];

/** 상호에 이런 뜻이 있으면(달무늬 → 달) 이 그림도 함께 보여 줍니다. 업종을 모를 때도 여기서 고릅니다 */
export const LOGO_MEANINGS: { id: string; label: string; words: RegExp; ideas: string[] }[] = [
  {
    id: 'mean-moon',
    label: '달',
    words: /달빛|달무늬|보름|초승|^달| 달|moon/i,
    ideas: [
      'a crescent moon with a cat sitting on its lower tip',
      'a full moon rising behind a tiled roof',
      'a crescent moon hanging like a lamp from a cord',
      'a rabbit silhouette sitting inside a full moon',
      'a crescent moon rocking on one thick wave',
      'a full moon half hidden by a flat cloud',
      'a moon cradled between two mountain slopes',
      'a crescent moon with an owl perched on it',
      'a full moon with three round craters behind a pine branch',
    ],
  },
  {
    id: 'mean-star',
    label: '별',
    words: /별|star/i,
    ideas: [
      'a large five-pointed star with folded facets like origami',
      'a shooting star with a thick tail of three bands',
      'a star rising out of an open box',
      'a star shining above two pine trees',
      'a telescope pointing at one large star',
      'a star caught in a crescent moon',
      'a starfish with thick arms on a wave',
      'a star lantern with a round handle on top',
      'a kite with one large star on it',
    ],
  },
  {
    id: 'mean-sun',
    label: '해',
    words: /햇살|햇님|해님|태양|노을|sun/i,
    ideas: [
      'a half sun rising over one straight horizon line with short thick rays',
      'a sun setting between two hills',
      'a sun behind a flying crane',
      'a round sun with rays made of thick triangles',
      'a sun reflected on the sea in four stripes',
      'a sunflower whose face is a plain round sun',
      'a window with the sun coming in at one corner',
      'a sun peeking over a tiled roof',
      'a hot air balloon patterned like the sun',
    ],
  },
  {
    id: 'mean-cloud',
    label: '구름',
    words: /하늘|구름|sky|cloud/i,
    ideas: [
      'a soft cloud with a short staircase leading up to it',
      'a cloud with three thick rain drops',
      'a bird gliding under a wide cloud',
      'an airplane leaving a cloud trail',
      'a cloud resting on a mountain top',
      'a rainbow with both ends in clouds',
      'a cloud shaped like a sleeping sheep',
      'a paper boat sailing on a cloud',
      'a swing hanging from a cloud',
    ],
  },
  {
    id: 'mean-tree',
    label: '나무',
    words: /숲|나무|솔|forest|tree/i,
    ideas: [
      'a strong round tree with a thick trunk and visible roots',
      'three pine trees of different heights',
      'a tree growing out of an open book',
      'a cross section of a trunk with three wide rings',
      'a bent old pine tree on a rock',
      'a tree with a small bird house',
      'a fir tree next to a log cabin',
      'an acorn with a sprout coming out',
      'a large ginkgo leaf with a split fan shape',
    ],
  },
  {
    id: 'mean-flower',
    label: '꽃',
    words: /꽃|봄|flower|bloom/i,
    ideas: [
      'a camellia flower with thick round petals',
      'a plum blossom branch with three flowers',
      'a tulip opening beside a closed bud',
      'a flower growing out of a teacup',
      'a butterfly landing on a round flower',
      'a wide cosmos flower on a long bent stem',
      'a hydrangea ball made of small four-petal flowers',
      'a flower pot with one tall blossom',
      'a magnolia bud half open on a branch',
    ],
  },
  {
    id: 'mean-wave',
    label: '바다',
    words: /바다|물결|파도|sea|ocean|wave/i,
    ideas: [
      'one curling sea wave with a thick crest',
      'a lighthouse on a rock above two waves',
      'a small sailing boat riding a wave',
      'a whale tail rising out of the water',
      'a sea gull flying low over a wave',
      'a shell washed by a curved wave',
      'a surfboard standing in the sand with a wave behind it',
      'a fish jumping over a wave',
      'a wave rolling inside a glass bottle',
    ],
  },
  {
    id: 'mean-mountain',
    label: '산',
    words: /산들|산마루|봉우리|mountain/i,
    ideas: [
      'three mountain peaks with snow caps',
      'a mountain with a winding path to the top',
      'a mountain mirrored in a lake',
      'a tent at the foot of one steep peak',
      'a deer standing on a ridge',
      'two layered ridges with a pine tree in front',
      'a mountain with a flag on its summit',
      'an eagle gliding past a sharp peak',
      'a small temple roof in front of a mountain',
    ],
  },
];

/**
 * [동그란 도장]·[전통 무늬]·[흰 그림]이 아닌 느낌의 배치. 'emblem'·'crest'라고 적으면 동그라미와 월계수를 저절로 그려서 쓰지 않습니다(3060 첫 81장 12-25).
 * 업종마다 시작하는 칸이 달라 나란히 놓아도 같은 자리로 보이지 않습니다. 물건이 하나인 그림에도 맞게, 조각을 쌓거나 늘어놓으라고 하지 않습니다(3060 의견 12-25).
 */
const NO_FRAME = 'The outline of the objects themselves is the outline of the logo, and the space around them is empty';
const COMPOSITIONS = [
  `one compact mark, everything drawn close together. ${NO_FRAME}`,
  `an overall outline that is tall and narrow. ${NO_FRAME}`,
  `an overall outline that is wide and low. ${NO_FRAME}`,
  `shown whole and seen close up, simple and large. ${NO_FRAME}`,
  `leaning to the right at a dynamic diagonal angle. ${NO_FRAME}`,
  `a calm front view standing on a flat straight base line. ${NO_FRAME}`,
  'overlapping the lower left corner of one solid tilted square',
  'cut out as empty white space from one simple solid pebble shape',
  `seen from a three-quarter angle with one side face visible. ${NO_FRAME}`,
];

const FRAME = 'Professional flat vector logo symbol with crafted, distinctive detail';
/**
 * 가장 중요한 규칙 — 글자가 들어가면 못 씁니다.
 * 조각이 서로 붙거나 가려지면 못 쓰는 그림이 많아(3060 시험, 과자점 10장 중 6장) 사이를 띄우게 하고, 명함에 1cm로 찍히므로 가는 선은 뺍니다.
 */
const RULES =
  'Draw only what is described above and nothing else. Every part is complete, with clear white gaps between neighboring parts. No hairlines, no tiny specks, still recognizable when printed one centimeter wide. The whole symbol fits inside the image with a small empty margin. Pure solid white background. No text, no letters, no numbers, no words. No shadow, no gradient, no mockup, no watermark.';
/** 붓그림에 '질감 없이'를 같이 시키면 말이 부딪혀 얼룩이 생깁니다(3060 의견 12-25) */
const NO_TEXTURE = 'No texture.';

/** 색을 셋만 시켜도 밝은 색·그림자 색을 더 넣는 그림이 있어(3060 비교 12-25) 한 번 더 못 박습니다. 앱이 이 세 단계를 손님이 고른 색으로 바꿉니다 */
const COLORS =
  'Use only three colors: very dark navy blue, medium blue and pale sky blue. Every shape is one flat even fill in exactly one of these colors, with no other colors, tints, shades or highlights.';

/** [흰 그림]은 흰색도 칠하는 색입니다 */
const REVERSE_COLORS =
  'Use only three colors: very dark navy blue for the background panel, pure white and pale sky blue for the drawing. Every shape is one flat even fill, with no other colors, tints, shades or highlights.';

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

/** 명함에 고른 분위기에 어울리는 계열. 맞는 말이 없으면 null */
function moodFamilies(mood: string): string[] | null {
  if (/따뜻|친근|포근/.test(mood)) return ['brown', 'red', 'orange', 'green', 'pink'];
  if (/고급|차분|신뢰/.test(mood)) return ['navy', 'gold', 'black', 'purple', 'brown'];
  return null;
}

/** 업종을 모를 때 */
const ANY_TONES: PlateTone[] = ['sky', 'gold', 'green', 'brick', 'purple', 'mocha', 'mint', 'mono'];

/**
 * '알아서'일 때 이 그림에 어울리는 색 — 앞 묶음부터 씁니다.
 * 분위기에 맞는 갈래 색 → 분위기에 맞는 업종 색 → 갈래 색 → 나머지 업종 색.
 */
export function autoTones(mood: string, trade: string, kind?: LogoKind): PlateTone[][] {
  const all = [...new Set(LOGO_KINDS[trade]?.flatMap((row) => row.tones) ?? ANY_TONES)];
  const fits = moodFamilies(mood);
  const own = (tone: PlateTone) => Boolean(kind?.tones.includes(tone));
  const fit = (tone: PlateTone) => Boolean(fits?.includes(TONE_FAMILY[tone]));
  return [all.filter((row) => fit(row) && own(row)), all.filter((row) => fit(row) && !own(row)), all.filter((row) => !fit(row) && own(row)), all.filter((row) => !fit(row) && !own(row))].filter((row) => row.length);
}

/** 미리 뽑을 그림 한 장 */
export interface LogoPlate {
  /** 파일 이름이기도 합니다 — bakery-badge-5 */
  id: string;
  /** 업종 id 또는 뜻 id */
  set: string;
  look: PlateLook;
  prompt: string;
}

export type PlateLook = Exclude<LogoLook, 'auto'>;

const LOOKS = LOGO_LOOKS.filter((row) => row.id !== 'auto');

/**
 * 번호 = 갈래 차례(1부터) × 10 + 그림 차례(0부터) — hair-badge-21 은 미용 둘째 갈래의 둘째 그림.
 * 앱이 번호로 갈래를 알아보므로, 뽑은 뒤에는 logo-ideas.ts 의 갈래와 그림 차례를 바꾸거나 지우지 않고 뒤에 붙이기만 합니다.
 * 1~9는 갈래를 나누기 전에 뽑은 그림(첫 81장 1~3, 시험 36장 4, 미용실 조사 시험 7~9).
 */
const idOf = (set: string, look: PlateLook, kind: number, idea: number) => `${set}-${look}-${(kind + 1) * 10 + idea}`;

/** 그림 번호로 갈래 차례를. 갈래를 나누기 전 그림이거나 상호의 뜻 그림이면 -1 */
export function kindAt(id: string): number {
  const [, set, no] = /^(.+)-[a-z]+-(\d+)$/.exec(id) ?? [];
  const at = Math.floor(Number(no) / 10) - 1;
  return LOGO_KINDS[set]?.[at] ? at : -1;
}

/** turn = 업종 차례. 같은 느낌이라도 업종마다 다른 배치·테두리에서 시작합니다 */
function promptOf(at: number, step: number, idea: string, feel: string, turn: number): string {
  const { id, prompt, frames } = LOOKS[at];
  const place = frames ? frames[(step + turn) % frames.length] : COMPOSITIONS[(at + step * 2 + turn) % COMPOSITIONS.length];
  const colors = id === 'reverse' ? REVERSE_COLORS : `${COLORS} ${NO_WHITE_PAINT}`;
  return `${FRAME}. Subject: ${idea}. Layout: ${place}.${feel && ` Mood: ${feel}.`} Style: ${prompt}. ${colors} ${RULES}${id === 'brush' ? '' : ` ${NO_TEXTURE}`}`;
}

/** 한 업종에서 뽑을 그림 — 갈래마다 느낌 아홉 가지. 앞의 아홉 장만 뽑아도 느낌이 모두 다르고 갈래가 골고루 나옵니다 */
export function tradePlates(trade: string): LogoPlate[] {
  const kinds = LOGO_KINDS[trade];
  const turn = [...new Set([...LOGO_COMMON_TRADES, ...Object.keys(LOGO_KINDS)])].indexOf(trade);
  return kinds.flatMap((_, round) =>
    LOOKS.map((row, at) => {
      const kind = (at + round) % kinds.length;
      const { ideas, feel } = kinds[kind];
      // 앞의 아홉 장에서 같은 그림이 되풀이되지 않게
      const idea = (at + (kinds.length % ideas.length === 0 ? Math.floor(at / kinds.length) : 0)) % ideas.length;
      const look = row.id as PlateLook;
      return { id: idOf(trade, look, kind, idea), set: trade, look, prompt: promptOf(at, round, ideas[idea], feel, turn) };
    }),
  );
}

/** 상호의 뜻마다 아홉 그림 */
export function meaningPlates(): LogoPlate[] {
  return LOGO_MEANINGS.flatMap(({ id, ideas }, turn) => LOOKS.map((row, at) => ({ id: idOf(id, row.id as PlateLook, 0, at), set: id, look: row.id as PlateLook, prompt: promptOf(at, 0, ideas[at], '', turn) })));
}
