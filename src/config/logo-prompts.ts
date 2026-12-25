/**
 * AI가 그린 로고 그림 — 미리 뽑아 둘 목록과, 그림 AI(3060, Z-Image Turbo)에 시키는 말. 고칠 때는 이 파일만 고칩니다.
 *
 * 업종마다 느낌 아홉 가지 × 세 장을 미리 뽑고, 잘 나온 것만 골라 앱에 넣어 둡니다(영민님 2026-12-25).
 * 손님은 업종·느낌·색을 단추로 고르고 기다리지 않고 바로 봅니다. 색은 앱이 바꾸므로 그림은 모두 같은 파란색 세 단계로 뽑습니다.
 * 한 장의 문장 = 공통 틀 + 업종 그림 + 배치(테두리) + 그림 느낌 + 색 + 공통 규칙.
 *  - 너무 단순하면 안 됩니다(영민님 2026-12-25). 물건 하나만 덩그러니 두지 않고, 색 세 단계에 선과 면을 섞습니다. 명함에 1cm로 찍혀도 알아볼 만큼만.
 *  - 목록 만들기: node scripts/make-logo-list.mjs, 받은 그림 넣기: scripts/import-logos.py
 */

export type LogoLook = 'auto' | 'shape' | 'line' | 'cute' | 'hand' | 'brush' | 'badge' | 'korean' | 'block' | 'reverse';
export type LogoTone = 'auto' | 'warm' | 'cool' | 'dark' | 'green' | 'red' | 'pink' | 'purple' | 'gold' | 'mono';

/** 화면 단추와 시키는 말 — 아홉 가지씩(영민님 2026-12-25). frames 가 있으면 테두리 없는 배치 대신 회차마다 하나씩 씁니다 */
export const LOGO_LOOKS: { id: LogoLook; label: string; prompt: string; frames?: [string, string, string] }[] = [
  { id: 'auto', label: '알아서', prompt: '' },
  { id: 'shape', label: '단순한 도형', prompt: 'bold geometric shapes layered with a few thick inner lines and one area with wide stripes, solid flat fills' },
  { id: 'line', label: '고급스러운 선', prompt: 'elegant refined line art with even medium-thick lines, a few areas filled with solid color, graceful curves, premium feel' },
  { id: 'cute', label: '귀여운 그림', prompt: 'cute friendly drawing, soft rounded chubby shapes, a few playful details, solid flat fills' },
  { id: 'hand', label: '손그림', prompt: 'charming hand-drawn doodle, slightly uneven thick marker lines, flat color fills with a few wide parallel strokes' },
  { id: 'brush', label: '붓그림', prompt: 'expressive East Asian ink brush painting in confident strokes of varied thickness, solid ink, one bright accent' },
  { id: 'badge', label: '동그란 도장', prompt: 'bold vintage stamp design, thick clean-edged shapes with a few bold parallel lines', frames: ['inside a plain round stamp with one thick ring', 'inside a round seal with a scalloped edge', 'breaking out of the top edge of a solid half circle'] },
  { id: 'korean', label: '전통 무늬', prompt: 'inspired by traditional Korean folk painting and wood carving, solid flat shapes with thick curling lines', frames: ['inside a thick eight-sided window frame', 'inside a square wooden lattice window frame', 'no frame, the object itself drawn with thick curling folk-art lines'] },
  { id: 'block', label: '각진 조각', prompt: 'faceted low-poly shapes made of large flat straight-edged pieces, each piece filled with one of the three colors, crisp angles' },
  // 흰색이 그림의 일부인 느낌은 이것 하나뿐입니다
  { id: 'reverse', label: '흰 그림', prompt: 'solid flat shapes with thick inner line details, strong contrast, everything drawn in pure white and pale sky blue', frames: ['on one solid very dark navy blue rounded square', 'on one solid very dark navy blue square tilted onto its corner', 'on one solid very dark navy blue arched window shape with a flat bottom'] },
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
 * 업종마다 아홉 가지 그림 — 소재 하나가 세 가지 느낌에만 쓰여 스물일곱 장이 서로 다르게 나옵니다.
 * 처음에는 소재 셋에 곁들이는 소재 셋을 돌려 썼더니 업종이 달라도 월계수·별·해·잎과 동그란 테두리가 겹쳤습니다(영민님 2026-12-25).
 *  - 다른 업종에도 어울리는 장식(월계수·별·해·잎·연꽃·리본·하트)은 넣지 않고, 그 업종 물건 둘이 어우러진 장면으로 적습니다.
 *  - 막연한 도형(뻗어 오르는 곡선)은 손이나 잎으로, 무늬 없는 공은 수정구슬로 그려서 눈에 보이는 물건으로만 적습니다(3060 시험 12-25).
 *  - 사람·손은 쓰지 않습니다. 필라테스 자세를 시켰더니 10장 모두 팔다리가 어색했습니다.
 */
export const LOGO_IDEAS: Record<string, string[]> = {
  cafe: [
    'a takeaway coffee cup with a ridged paper sleeve and a lid',
    'an angular stovetop moka pot with a spout',
    'a pour-over coffee dripper on top of a round glass server',
    'a wooden coffee grinder with a crank handle and a small drawer',
    'a latte cup seen from above with a feather-shaped milk pattern',
    'an espresso portafilter seen from the side with two drops falling into a tiny cup',
    'three coffee beans tumbling into an open cup',
    'a long-spouted gooseneck kettle pouring one curved stream of water',
    'a coffee cup with a wide saucer and one thick curl of steam shaped like the cup handle',
  ],
  bakery: [
    'a croissant sitting on a striped paper bag',
    'a tall loaf of sliced bread with two slices leaning forward',
    'a mixing bowl of dough with a whisk standing in it',
    'a wooden rolling pin lying across a folded sheet of dough',
    'a twisted pretzel with a few big salt grains',
    'three long baguettes standing in a basket',
    'a small arched stone oven with one loaf inside',
    'a cupcake with a tall swirl of cream in a pleated paper cup',
    'a wooden bread board with a round scored loaf and a bread knife',
  ],
  food: [
    'a clay stew pot with two side handles and a lid lifted by steam',
    'a bowl of noodles with chopsticks lifting a loop of noodles',
    'a round rice bowl and a soup bowl side by side on a small tray',
    'a cast iron pan with a fried egg in it',
    'a gas flame under a wide cooking pot',
    "a chef's knife next to a whole green onion on a cutting board",
    'a steaming bamboo basket with three dumplings',
    'a grill grate with two slices of meat and small flames below',
    'a stone mortar with a pestle and a red pepper',
  ],
  bar: [
    'a beer mug with thick foam running over the rim',
    'a wine bottle and a wine glass standing side by side',
    'two beer glasses clinking with a splash between them',
    'a cocktail glass with an olive on a stick',
    'a wooden barrel with a small tap and one drop',
    'a cocktail shaker tilted over a short glass',
    'a bottle opener lifting a crown cap off a bottle',
    'a traditional rice wine kettle and a shallow round bowl',
    'a cone of hops above a tall beer glass',
  ],
  hair: [
    'a pair of open scissors crossing a comb',
    'a hair dryer blowing three thick wavy lines',
    'a round hair brush with one long curl of hair wrapped around it',
    'a barber pole with diagonal stripes',
    'a long flowing lock of hair curling into a spiral',
    'a straight razor half open above a shaving brush',
    'a rectangular salon mirror with a row of round bulbs along its top',
    'a hair clipper with a wide comb attachment',
    'a spray bottle with a trigger and three mist drops',
  ],
  beauty: [
    'a tall lipstick with its cap standing next to it',
    'a round compact mirror opened like a shell',
    'a dropper bottle with one large drop falling',
    'a makeup brush sweeping one thick curved stroke',
    'a nail polish bottle with its brush lifted out',
    'a small cream jar with a swirl of cream on top',
    'a perfume bottle with a round stopper',
    'a folded towel with a smooth round stone on top',
    'an orchid flower with broad petals beside a drop',
  ],
  dental: [
    'a clean molar tooth with two roots and a small shine mark',
    'a toothbrush with a wave of toothpaste on the bristles',
    'a dental mirror leaning on a tooth',
    'a tooth inside a simple shield',
    'a dental implant screw below a tooth crown',
    'a row of three teeth with a brace wire and square brackets',
    'a tube of toothpaste squeezed into a curl',
    'a smiling tooth wearing a small round cap',
    'a tooth resting on a smiling curved line',
  ],
  clinic: [
    'a doctor bag with a plus sign on its front',
    'a rounded medical cross made of four petals',
    'a capsule pill split in two colors with small beads inside',
    'a mortar and pestle with a sprig of herb',
    "a doctor's bag with a cross on the front",
    'a clipboard with a thick heartbeat line',
    'a thermometer crossing a medicine drop',
    'an adhesive bandage crossing another bandage',
    'a simple spine of stacked rounded blocks with a gentle curve',
  ],
  fitness: [
    'a dumbbell with thick hexagonal ends tilted diagonally',
    'a kettlebell with a wide handle and a flat base',
    'a barbell bending slightly under two big round plates on each side',
    'a rolled-up exercise mat with its spiral end showing',
    'a boxing glove punching to the right',
    'a drink shaker with a flip lid and two wide stripes',
    'a running shoe with speed lines behind it',
    'a whistle on a short thick cord',
    'gymnastic rings hanging from two straps',
  ],
  music: [
    'an acoustic guitar leaning diagonally with a sound wave from its hole',
    'a grand piano seen from the side with its lid open',
    'two joined music notes standing on piano keys',
    'a pair of headphones around a music note',
    'a violin crossing its bow',
    'a snare drum with two crossed drumsticks',
    'a studio microphone with a thick round grille',
    'a trumpet with a curling line of sound',
    'a metronome with its arm swinging to one side',
  ],
  art: [
    'a painter palette with five paint drops and a thumb hole',
    'a wide paint brush leaving one bold curved stroke',
    'an easel holding a canvas with a mountain picture',
    'three crayons fanned out from one point',
    'a paint tube squeezing out a curl of paint',
    'a pencil whose shaving peels off in a spiral',
    "a potter's vase on a round turning wheel",
    'a pair of compasses drawing an arc',
    'a jar holding two brushes and a pencil',
  ],
  academy: [
    'an open book with one page turning up',
    'a graduation cap resting on two stacked books',
    'a pencil shaped like a small rocket taking off',
    'an owl sitting on a closed book',
    'a light bulb with a pencil tip as its base',
    'a school backpack with a pencil sticking out',
    'stairs made of three books with a small flag on top',
    'a desk globe on a curved stand',
    'an open book with a small rocket rising from it',
  ],
  photo: [
    'a camera seen from the front with a big round lens',
    'a camera aperture made of six curved blades',
    'two overlapping photo prints with a mountain on the front one',
    'a film roll with a strip pulled out',
    'a camera on a three-legged tripod',
    'a studio spotlight with four flaps on a stand',
    'an old folding camera with bellows',
    'a picture frame with a bird inside',
    'a viewfinder frame of four corner marks around an eye-shaped lens',
  ],
  flower: [
    'a bouquet of three tulips wrapped in a paper cone',
    'a single large rose seen from the side with one leaf',
    'a round vase with three tall stems of different heights',
    'a watering can pouring drops over a sprout',
    'a daisy with thick petals seen from the front',
    'a pair of garden shears next to a cut stem',
    'a potted plant with broad monstera leaves',
    'a branch of cotton balls bending in an arc',
    'a peony flower opening above two broad leaves',
  ],
  pet: [
    'a sitting dog with floppy ears seen from the side',
    'a cat curling its tail around itself',
    'a paw print with a bone below it',
    'a dog and a cat sitting back to back',
    'a food bowl with a bone lying across it',
    'a dog kennel with a dog head looking out',
    'a cat face with whiskers and one folded ear',
    'a bath tub with bubbles and a dog head above the rim',
    'a round pet collar with a tag hanging down',
  ],
  car: [
    'a compact car seen from the front with two round headlights',
    'a tire with thick tread and a five-spoke wheel',
    'a wrench crossing a spark plug',
    'a steering wheel with a road running through its center',
    'a car on a lift with a gear below it',
    'an oil can with a long spout and one drop',
    'a car under a curved arc of water with foam bubbles',
    'a car battery with two round terminals',
    'a car battery with two terminals and a lightning bolt',
  ],
  interior: [
    'an armchair with a floor lamp bending over it',
    'a pendant lamp above a small round table',
    'a paint roller leaving one wide stripe',
    'a chair made of a few straight wooden boards',
    'a window with curtains opened to both sides',
    'a wallpaper roll half unrolled with a simple pattern',
    'a sofa with two cushions and thin legs',
    'a staircase seen from the side with a door at the top',
    'a hammer crossing a wood plane',
  ],
  build: [
    'a hard hat with a thick ridge over the middle',
    'a tower crane lifting one square block',
    'an excavator arm with a toothed bucket',
    'a brick wall with one brick being placed on top',
    'a trowel spreading a thick layer of mortar',
    'a short steel girder with three big bolts',
    'a house frame of beams under a pitched roof',
    'a concrete mixer drum tilted on its stand',
    'a spirit level lying on two stacked blocks',
  ],
  electric: [
    'a light bulb with a lightning bolt inside',
    'a power plug with its cord making one loop',
    'a wall socket with two round holes and a plug beside it',
    'a utility pole with three wires',
    'an electric drill with a thick drill bit',
    'a solar panel tilted on a stand',
    'a screwdriver crossing a pair of pliers',
    'a switch lever on a small square panel',
    'a battery with a bolt cut through its middle',
  ],
  estate: [
    'a house with a chimney and a big door',
    'a house key whose bow is shaped like a house',
    'three apartment towers of different heights',
    'a front door half open with a potted tree beside it',
    'a house on a folded paper floor plan',
    'two rooftops overlapping like mountains',
    'a house under a big magnifying glass',
    'a pair of doors with round handles under an arch',
    'a tall building with rows of wide windows and a street tree',
  ],
  law: [
    'a balance scale with two deep pans',
    "a judge's gavel on its round block",
    'a fountain pen nib with a line of ink',
    'a classical column with a wide capital',
    'a rising bar chart with one thick arrow',
    'an umbrella over a stack of coins',
    'a briefcase with a round lock',
    'a folded document with a round wax seal',
    'a tall lighthouse with one wide beam',
  ],
  design: [
    'a pencil crossing a ruler with plain marks',
    'a color fan of five long swatches',
    'a pen tool nib drawing a smooth curve with two handles',
    'a color wheel made of six wedges',
    'a stack of three paper sheets with a folded corner',
    'a printing roller rolling out one wide band of ink',
    'a pair of scissors cutting a dotted line around a shape',
    'a magnifying glass over a grid of dots',
    'a cube unfolding into flat squares',
  ],
  it: [
    'a laptop with a cursor arrow on its screen',
    'a computer chip with thick pins on four sides',
    'a chat bubble made of connected dots',
    'a small robot head with two round eyes and an antenna',
    'a cloud with two cables plugged in from below',
    'a smartphone with a gear behind it',
    'a folder with a padlock on the front',
    'two angled brackets around a small gear',
    'a wireless router with three signal arcs',
  ],
  travel: [
    'a paper airplane leaving a looping trail',
    'a suitcase with two straps and a tag',
    'a hot air balloon with wide stripes',
    'a tent under a tall pine tree',
    'a compass with a thick needle and plain dial',
    'an airplane window with a wing outside',
    'a camper van with a surfboard on the roof',
    'a hiking boot on a rocky step',
    'a small sailboat between two islands',
  ],
  fashion: [
    'a dress on a clothes hanger',
    'a sewing machine seen from the side',
    'a spool of thread with a needle and a loop',
    'a handbag with a curved handle and a clasp',
    'a high heel shoe seen from the side',
    'a shirt collar with a necktie',
    'a wide brimmed hat with a band',
    'a big four-hole button with a needle passing through it',
    "a tailor's dress form on a stand",
  ],
  farm: [
    'two carrots with their green tops tied together',
    'a tractor seen from the side with a big rear wheel',
    'an apple cut in half showing two seeds',
    'a wooden crate filled with round vegetables',
    'a bunch of grapes with a curling vine',
    'an ear of corn with its husk pulled back',
    'a field with curved furrows and a small barn',
    'a sack tied with a rope and rice ears bending out of it',
    'a hen standing beside two eggs',
  ],
  sea: [
    'a whole fish curving like an arc with big scales',
    'a crab with two raised claws',
    'a shrimp curled into a circle shape',
    'an octopus with thick curling arms',
    'a fishing boat on two thick waves',
    'an open scallop shell with a pearl',
    'an anchor with a rope wound around it',
    'a fish hook with a small fish beside it',
    'a squid diving downward with trailing arms',
  ],
  delivery: [
    'a small truck with speed lines behind it',
    'a delivery scooter with a box on the back',
    'an open cardboard box with an arrow rising out of it',
    'a parcel tied with string and carrying two small wings',
    'a map pin standing on a folded map',
    'a push cart loaded with three boxes',
    'a forklift lifting one box',
    'a winding road leading to a box',
    'a cargo ship loaded with square containers',
  ],
  clean: [
    'a bucket full of foam with a sponge on the rim',
    'a broom sweeping a curved trail',
    'a stack of folded cloths with one soap bar on top',
    'a washing machine with a round door and a wave inside',
    'a mop standing next to a wet floor puddle',
    'a squeegee clearing a stripe on a window',
    'a stack of three folded towels',
    'a vacuum cleaner with its hose making a loop',
    'a window pane with a squeegee and three big soap bubbles',
  ],
  care: [
    'a heart resting in a woven basket',
    'a rocking chair with a folded blanket',
    'a teapot and two warm cups close together',
    'a warm knitted blanket folded over a rocking chair',
    'two birds sitting close together in a nest',
    'a wheelchair with a heart on its back',
    'a walking cane leaning on a park bench',
    'a lantern with a steady flame',
    'a big tree sheltering a small bench',
  ],
  shop: [
    'a storefront with a striped awning and a door',
    'a shopping bag with a tag hanging from the handle',
    'a gift box with its lid lifted',
    'a shopping basket filled with three round goods',
    'a price tag with a string loop',
    'a market scale with a round tray on top',
    'a shopping cart rolling to the right',
    'a shelf with three jars of different shapes',
    'a door bell hanging above a small counter',
  ],
};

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

const WARM_TRADES = /^(cafe|bakery|food|bar|flower|pet|farm|art|care|shop)$/;
const COOL_TRADES = /^(dental|clinic|sea|clean|travel|electric|it)$/;

/** '알아서'일 때의 색 — 업종과 분위기에 어울리는 네 가지. 상호마다 차례를 바꿔 씁니다 */
export function autoTones(mood: string, trade: string): Exclude<LogoTone, 'auto'>[] {
  if (/따뜻|친근|포근/.test(mood)) return ['warm', 'red', 'green', 'pink'];
  if (/고급|차분|신뢰/.test(mood)) return ['dark', 'gold', 'purple', 'mono'];
  // 어느 업종이나 파랗게 보이지 않게(영민님 12-25) 업종마다 첫 색을 다르게
  if (/^(hair|beauty)$/.test(trade)) return ['pink', 'purple', 'gold', 'dark'];
  if (trade === 'fitness') return ['red', 'green', 'gold', 'cool'];
  if (WARM_TRADES.test(trade)) return ['warm', 'gold', 'green', 'pink'];
  return COOL_TRADES.test(trade) ? ['cool', 'green', 'gold', 'purple'] : ['dark', 'gold', 'red', 'cool'];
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

/** 1~3은 문장을 고치기 전에 뽑은 81장의 번호 — 그 그림도 버리지 않고 쓰므로 이름이 겹치지 않게 4부터 */
const FIRST_NO = 4;

/** turn = 업종 차례. 같은 느낌이라도 업종마다 다른 배치·테두리에서 시작합니다 */
function plate(set: string, no: number, at: number, ideas: string[], turn: number): LogoPlate {
  const { id, prompt, frames } = LOOKS[at];
  const place = frames ? frames[(no + turn) % frames.length] : COMPOSITIONS[(at + no * 2 + turn) % COMPOSITIONS.length];
  const colors = id === 'reverse' ? REVERSE_COLORS : `${COLORS} ${NO_WHITE_PAINT}`;
  return {
    id: `${set}-${id}-${FIRST_NO + no}`,
    set,
    look: id as PlateLook,
    prompt: `${FRAME}. Subject: ${ideas[(at + no * 3) % ideas.length]}. Layout: ${place}. Style: ${prompt}. ${colors} ${RULES}${id === 'brush' ? '' : ` ${NO_TEXTURE}`}`,
  };
}

/** 뽑을 그림 모두 — 업종마다 아홉 그림 × 세 느낌, 상호의 뜻마다 아홉 그림. 자주 오는 업종이 앞에 옵니다 */
export function logoPlates(): LogoPlate[] {
  const trades = [...LOGO_COMMON_TRADES, ...Object.keys(LOGO_IDEAS).filter((id) => !LOGO_COMMON_TRADES.includes(id))];
  return [
    ...trades.flatMap((trade, turn) => [0, 1, 2].flatMap((no) => LOOKS.map((_, at) => plate(trade, no, at, LOGO_IDEAS[trade], turn)))),
    ...LOGO_MEANINGS.flatMap(({ id, ideas }, turn) => LOOKS.map((_, at) => plate(id, 0, at, ideas, turn))),
  ];
}
