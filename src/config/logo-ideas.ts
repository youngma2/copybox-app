/**
 * 업종마다 여러 갈래 — 같은 업종이라도 매일 똑같은 로고가 나오지 않게(영민님 2026-12-25).
 * 갈래는 물건만이 아니라 하는 일(게임)·장점(빠름)·가게 성격(바버샵, 친환경)처럼 그 업종에서 떠오르는 것으로 나눕니다.
 * 갈래마다 그림, 분위기(그림 AI에 시키는 말), 어울리는 배색 둘. 손님에게 보이는 세 장은 서로 다른 갈래, 다른 계열의 색으로 나옵니다.
 *
 * 지금 적힌 것은 초안입니다. 하루에 한 업종씩 조사한 뒤(work-log 06_카피박스/로고그림) 고치고 LOGO_STUDIED 에 넣어야 그림을 뽑을 수 있습니다.
 *  - 뽑은 뒤에는 갈래와 그림의 차례를 바꾸거나 지우지 않고 뒤에 붙이기만 합니다. 번호가 어긋납니다(logo-prompts.ts idOf). 그림은 갈래마다 열 가지까지.
 *  - 다른 업종에도 어울리는 장식(월계수·별·해·잎·리본·하트)은 그 갈래에 꼭 맞을 때만, 그 업종 물건과 합쳐서 적습니다.
 *  - 눈에 보이는 물건으로만 적습니다. 막연한 도형이나 무늬 없는 공은 엉뚱한 그림이 됩니다(3060 시험 12-25). 사람·손은 쓰지 않습니다.
 *  - 가게 이름을 가려도 그 업종인 줄 바로 떠올라야 합니다(영민님 12-25, 미용실의 양·꽃). 친환경·고급 같은 가게 성격도 그 업종 물건을 그리고, 성격은 색과 분위기로만 드러냅니다.
 *  - 이름이 있는 물건 하나를 크게. 곁들인 작은 물건은 빠지거나 딴 물건이 되고, 비유(무엇처럼 생긴 무엇)와 물건에 붙인 얼굴은 엉뚱하게 나옵니다(3060 미용실 10장 12-25). 웃는 얼굴은 동물에만.
 *  - 글자·숫자가 붙기 쉬운 물건(계산기, 꼬리표, 약병, 저울)은 blank·plain 을 붙입니다. 분위기에는 색·물건을 부르는 말(golden, smoky, natural)을 쓰지 않습니다.
 *  - 더하기 모양 십자는 쓰지 않습니다. 빨강으로 칠하면 적십자 표장과 닮습니다.
 *  - 남의 가게·상표·게임 캐릭터·인증 마크를 닮게 하는 말은 넣지 않습니다. 분위기에는 가게나 색을 적지 않습니다(간판 글자나 다른 색이 그려집니다).
 */
import type { PlateTone } from './logo-prompts';

export interface LogoKind {
  label: string;
  feel: string;
  tones: [PlateTone, PlateTone];
  ideas: string[];
}

/** 조사를 마쳐 그림을 뽑아도 되는 업종 */
export const LOGO_STUDIED: string[] = [];

export const LOGO_KINDS: Record<string, LogoKind[]> = {
  cafe: [
    { label: '로스터리', feel: 'crafted, serious and warm', tones: ['mocha', 'ember'], ideas: ['a wooden coffee grinder with a crank handle and a small drawer', 'an espresso portafilter seen from the side with two drops falling into a tiny cup', 'three coffee beans tumbling into an open cup'] },
    { label: '모던 카페', feel: 'modern, calm and minimal', tones: ['mono', 'slate'], ideas: ['a pour-over coffee dripper on top of a round glass server', 'a takeaway coffee cup with a ridged paper sleeve and a lid', 'a long-spouted gooseneck kettle pouring one curved stream of water'] },
    { label: '동네·디저트 카페', feel: 'cheerful, sweet and cozy', tones: ['coral', 'mint'], ideas: ['a latte cup seen from above with a feather-shaped milk pattern', 'a coffee cup with a wide saucer and one thick curl of steam', 'a tall iced drink with a straw and three big ice cubes'] },
    { label: '한옥·찻집', feel: 'quiet, traditional and earthy', tones: ['forest', 'brick'], ideas: ['a low teapot with a side handle and one small tea bowl', 'a bamboo tea whisk standing upright', 'a tea bowl on a low wooden table under a curved tiled eave'] },
  ],
  bakery: [
    { label: '프랑스풍 빵집', feel: 'elegant, delicate and refined', tones: ['blackgold', 'dark'], ideas: ['a croissant sitting on a striped paper bag', 'three long baguettes standing in a basket', 'a brioche bun with a round top in a fluted baking tin'] },
    { label: '천연 발효·건강빵', feel: 'honest, rustic and simple', tones: ['forest', 'mocha'], ideas: ['a wooden bread board with a round scored loaf and a bread knife', 'a small arched stone oven with one loaf inside', 'a flour sack tied with string next to a wooden scoop'] },
    { label: '동네 빵집', feel: 'friendly, warm and familiar', tones: ['warm', 'red'], ideas: ['a tall loaf of sliced bread with two slices leaning forward', 'a twisted pretzel with a few big salt grains', 'a mixing bowl of dough with a whisk standing in it'] },
    { label: '케이크·쿠키', feel: 'sweet, dainty and playful', tones: ['pink', 'mint'], ideas: ['a cupcake with a tall swirl of cream in a pleated paper cup', 'a wooden rolling pin lying across a folded sheet of dough', 'a two-layer cake on a footed stand with one slice cut out'] },
  ],
  food: [
    { label: '한식·백반', feel: 'hearty, homely and traditional', tones: ['brick', 'forest'], ideas: ['a clay stew pot with two side handles and a lid lifted by steam', 'a round rice bowl and a soup bowl side by side on a small tray', 'a stone mortar with a pestle and a red pepper'] },
    { label: '고기·구이', feel: 'bold, hearty and strong', tones: ['ember', 'red'], ideas: ['a grill grate with two slices of meat and small flames below', 'a thick steak with a T-shaped bone', 'a gas flame under a wide cooking pot'] },
    { label: '분식·면', feel: 'lively, casual and fun', tones: ['coral', 'sky'], ideas: ['a bowl of noodles with chopsticks lifting a loop of noodles', 'a steaming bamboo basket with three dumplings', 'a fried chicken drumstick leaning on a paper bucket'] },
    { label: '양식·다이닝', feel: 'elegant, composed and upscale', tones: ['blackgold', 'wine'], ideas: ['a domed serving cloche lifted slightly above a plate', 'a wide plate with a fork and a knife on both sides', 'a fork with pasta twirled around it above a wide plate'] },
  ],
  bar: [
    { label: '호프·맥주', feel: 'lively, relaxed and hearty', tones: ['gold', 'warm'], ideas: ['a beer mug with thick foam running over the rim', 'two beer glasses clinking with a splash between them', 'a cone of hops above a tall beer glass'] },
    { label: '와인바', feel: 'elegant, slow and intimate', tones: ['wine', 'mono'], ideas: ['a wine bottle and a wine glass standing side by side', 'a corkscrew with a cork on its tip', 'a wooden barrel with a small tap and one drop'] },
    { label: '칵테일·위스키', feel: 'dark, stylish and moody', tones: ['blackgold', 'purple'], ideas: ['a cocktail glass with an olive on a stick', 'a cocktail shaker tilted over a short glass', 'a short whisky glass with one large square ice cube'] },
    { label: '전통주·주점', feel: 'earthy, traditional and warm', tones: ['brick', 'forest'], ideas: ['a traditional rice wine kettle and a shallow round bowl', 'a tall clay jar with a cloth-tied lid and a wooden ladle', 'a round gourd bottle with a cord around its waist'] },
  ],
  hair: [
    { label: '바버샵', feel: 'sturdy, classic and masculine', tones: ['blackgold', 'slate'], ideas: ['a barber pole with diagonal stripes', 'a straight razor half open above a shaving brush', 'a hair clipper with a wide comb attachment'] },
    { label: '고급 살롱', feel: 'refined, slender and luxurious', tones: ['mocha', 'mono'], ideas: ['a rectangular salon mirror with a row of round bulbs along its top', 'a long flowing lock of hair curling into a spiral', 'a slim salon armchair with a round base in front of an arched mirror'] },
    { label: '동네 미용실', feel: 'cheerful, friendly and neat', tones: ['coral', 'sky'], ideas: ['a pair of open scissors crossing a comb', 'a hair dryer blowing three thick wavy lines', 'three hair rollers with one curl wrapped around the middle one'] },
    { label: '두피·염색 전문', feel: 'fresh, clean and expert', tones: ['forest', 'purple'], ideas: ['a pump bottle beside a round scalp massage brush', 'a small bowl of hair dye with a flat brush resting across it', 'a round hair brush with one long curl of hair wrapped around it'] },
  ],
  nail: [
    { label: '젤네일', feel: 'glossy, playful and dainty', tones: ['pink', 'sky'], ideas: ['a nail polish bottle with its brush lifted out', 'a row of five almond-shaped nail tips in rising heights', 'three nail polish bottles of different heights'] },
    { label: '네일아트', feel: 'artistic, detailed and trendy', tones: ['purple', 'coral'], ideas: ['a fan of five long nail tips with stripes and dots', 'one large almond-shaped nail tip with a thin art brush beside it', 'a nail polish brush drawing one thick curved stroke'] },
    { label: '고급 네일샵', feel: 'refined, slender and luxurious', tones: ['mocha', 'mono'], ideas: ['a tall slim nail polish bottle with a faceted cap', 'two crossed nail polish brushes', 'three nail tips under a slim arch'] },
    { label: '손발 관리', feel: 'clean, gentle and tidy', tones: ['mint', 'red'], ideas: ['a nail clipper beside one nail tip', 'a nail file crossing a small nail polish bottle', 'a cuticle nipper opened above a nail tip'] },
  ],
  beauty: [
    { label: '피부 관리', feel: 'pure, calm and clinical', tones: ['mint', 'slate'], ideas: ['a dropper bottle with one large drop falling', 'a small cream jar with a swirl of cream on top', 'a facial roller with a thick handle'] },
    { label: '메이크업·화장품', feel: 'glamorous, confident and chic', tones: ['red', 'mono'], ideas: ['a tall lipstick with its cap standing next to it', 'a round compact mirror opened like a shell', 'a makeup brush sweeping one thick curved stroke'] },
    { label: '속눈썹·왁싱', feel: 'delicate, neat and precise', tones: ['purple', 'coral'], ideas: ['a closed eye with long curled lashes', 'a slim pair of tweezers holding one curved lash', 'an eyelash curler opened wide'] },
    { label: '스파·향', feel: 'serene, soft and unhurried', tones: ['forest', 'mocha'], ideas: ['a folded towel with a smooth round stone on top', 'a perfume bottle with a round stopper', 'an aroma oil burner with a small candle below'] },
  ],
  dental: [
    { label: '동네 치과', feel: 'clean, trustworthy and calm', tones: ['sky', 'mint'], ideas: ['a clean molar tooth with two roots and a small shine mark', 'a toothbrush with a wave of toothpaste on the bristles', 'a tooth resting on a smiling curved line'] },
    { label: '어린이 치과', feel: 'cheerful, round and playful', tones: ['coral', 'green'], ideas: ['a tooth wearing a small round cap', 'a tube of toothpaste squeezed into a curl', 'a toothbrush standing in a small round cup'] },
    { label: '교정·심미', feel: 'polished, precise and elegant', tones: ['mocha', 'purple'], ideas: ['a row of three teeth with a brace wire and square brackets', 'a dental mirror leaning on a tooth', 'a tooth framed by an oval table mirror'] },
    { label: '임플란트', feel: 'solid, expert and dependable', tones: ['dark', 'gold'], ideas: ['a dental implant screw below a tooth crown', 'a tooth inside a simple shield', 'a tooth standing on a short classical column'] },
  ],
  clinic: [
    { label: '의원', feel: 'trustworthy, clean and calm', tones: ['sky', 'slate'], ideas: ['a doctor bag with a wide clasp and a curved handle', 'a clipboard with a thick heartbeat line', 'a stethoscope coiled into one loop'] },
    { label: '약국', feel: 'fresh, helpful and bright', tones: ['green', 'coral'], ideas: ['a capsule pill split in two colors with small beads inside', 'a mortar and pestle with a sprig of herb', 'a blank medicine bottle with a dosing spoon'] },
    { label: '한의원', feel: 'traditional, deep and earthy', tones: ['mocha', 'forest'], ideas: ['a chest of small herb drawers with round knobs', 'a clay herb pot with a long handle and rising steam', 'a paper pouch of herbs tied with string'] },
    { label: '정형·재활', feel: 'strong, balanced and precise', tones: ['cool', 'gold'], ideas: ['a padded treatment table with a round bolster on top', 'a single crutch standing upright', 'an adhesive bandage crossing another bandage'] },
  ],
  fitness: [
    { label: '헬스장', feel: 'powerful, heavy and bold', tones: ['red', 'ember'], ideas: ['a dumbbell with thick hexagonal ends tilted diagonally', 'a barbell bending slightly under two big round plates on each side', 'a kettlebell with a wide handle and a flat base'] },
    { label: '필라테스·요가', feel: 'soft, balanced and graceful', tones: ['mocha', 'forest'], ideas: ['a rolled-up exercise mat with its spiral end showing', 'a large exercise ball with ridged bands on an unrolled mat', 'a round exercise ring with two padded grips leaning on a rolled mat'] },
    { label: '격투·태권도', feel: 'fierce, disciplined and sharp', tones: ['mono', 'gold'], ideas: ['a boxing glove punching to the right', 'a folded martial arts uniform with a knotted belt on top', 'a hanging punching bag on a short chain'] },
    { label: '골프·구기·달리기', feel: 'fresh, fast and sporty', tones: ['green', 'sky'], ideas: ['a running shoe with speed lines behind it', 'a golf flag in a hole with a golf ball beside it', 'a badminton racket with a shuttlecock flying off'] },
  ],
  music: [
    { label: '피아노', feel: 'graceful, classical and calm', tones: ['mono', 'wine'], ideas: ['a grand piano seen from the side with its lid open', 'two joined music notes standing on piano keys', 'a metronome with its arm swinging to one side'] },
    { label: '밴드·실용음악', feel: 'loud, energetic and rebellious', tones: ['red', 'purple'], ideas: ['a snare drum with two crossed drumsticks', 'an electric guitar with two pointed horns tilted diagonally', 'a studio microphone with a thick round grille'] },
    { label: '현악·관현악', feel: 'noble, rich and refined', tones: ['mocha', 'gold'], ideas: ['a violin crossing its bow', 'a trumpet with a curling line of sound', 'a cello standing beside a music stand'] },
    { label: '취미·어린이', feel: 'sunny, light and playful', tones: ['coral', 'sky'], ideas: ['an acoustic guitar leaning diagonally with a sound wave from its hole', 'a pair of headphones around a music note', 'a small xylophone with two mallets'] },
  ],
  art: [
    { label: '화실·입시', feel: 'serious, skilled and expressive', tones: ['mono', 'red'], ideas: ['an easel holding a canvas with a mountain picture', 'a wide paint brush leaving one bold curved stroke', 'a pencil whose shaving peels off in a spiral'] },
    { label: '어린이 미술', feel: 'bright, messy and joyful', tones: ['coral', 'sky'], ideas: ['three crayons fanned out from one point', 'a paint tube squeezing out a curl of paint', 'a painter palette with five paint drops and a thumb hole'] },
    { label: '도예·공예', feel: 'earthy, tactile and quiet', tones: ['brick', 'forest'], ideas: ["a potter's vase on a round turning wheel", 'a ball of yarn with two thick knitting needles', 'a clay pot beside a wooden carving tool'] },
    { label: '가죽·목공방', feel: 'rugged, precise and crafted', tones: ['mocha', 'slate'], ideas: ['a wood plane pushing out one curled shaving', 'a chisel and a wooden mallet crossed', 'a leather wallet with thick stitches and an awl'] },
  ],
  academy: [
    { label: '입시·보습', feel: 'focused, reliable and strong', tones: ['dark', 'gold'], ideas: ['a graduation cap resting on two stacked books', 'stairs made of three books with a small flag on top', 'an open book with one page turning up'] },
    { label: '영어·어학', feel: 'open, bright and confident', tones: ['sky', 'red'], ideas: ['a desk globe on a curved stand', 'two overlapping speech bubbles above an open book', 'a headset with a microphone around a closed book'] },
    { label: '유아·초등', feel: 'cheerful, round and curious', tones: ['coral', 'green'], ideas: ['a school backpack with a pencil sticking out', 'a pencil and a ruler standing in a cup', 'three toy building blocks stacked as a small tower'] },
    { label: '과학·코딩', feel: 'clever, modern and inventive', tones: ['purple', 'mint'], ideas: ['a laptop with two angled brackets on its screen', 'a laboratory flask with three bubbles', 'a small wheeled robot carrying a book'] },
  ],
  photo: [
    { label: '사진관', feel: 'friendly, neat and trustworthy', tones: ['slate', 'warm'], ideas: ['a camera seen from the front with a big round lens', 'two overlapping photo prints with a mountain on the front one', 'a camera with a flash on top seen from the side'] },
    { label: '스튜디오', feel: 'sleek, bright and professional', tones: ['mono', 'coral'], ideas: ['a studio spotlight with four flaps on a stand', 'a camera on a three-legged tripod', 'an open white umbrella light above a stool'] },
    { label: '필름·감성', feel: 'nostalgic, soft and analog', tones: ['mocha', 'forest'], ideas: ['a film roll with a strip pulled out', 'an old folding camera with bellows', 'an instant camera with a photo sliding out'] },
    { label: '영상 제작', feel: 'dynamic, sharp and modern', tones: ['purple', 'red'], ideas: ['a blank film clapperboard slightly open', 'a camera aperture made of six curved blades', 'a movie camera with two round reels on top'] },
  ],
  flower: [
    { label: '꽃다발·선물', feel: 'romantic, soft and generous', tones: ['pink', 'coral'], ideas: ['a bouquet of three tulips wrapped in a paper cone', 'a single large rose seen from the side with one leaf', 'a round flower box filled with three big blossoms'] },
    { label: '유럽풍 플라워', feel: 'elegant, airy and artistic', tones: ['mocha', 'purple'], ideas: ['a round vase with three tall stems of different heights', 'a branch of cotton balls bending in an arc', 'a peony flower opening above its stem'] },
    { label: '식물·화분', feel: 'fresh, lush and calm', tones: ['forest', 'gold'], ideas: ['a potted plant with broad monstera leaves', 'a round cactus in a square pot', 'a hanging planter with two trailing vines'] },
    { label: '조경·원예', feel: 'sturdy, honest and practical', tones: ['brick', 'dark'], ideas: ['a pair of garden shears next to a cut stem', 'a watering can pouring drops over a sprout', 'a garden trowel stuck in a mound of soil with one sprout'] },
  ],
  pet: [
    { label: '애견 미용', feel: 'fluffy, neat and adorable', tones: ['pink', 'mint'], ideas: ['a fluffy poodle with a round trimmed head', 'a bath tub with bubbles and a dog head above the rim', 'a grooming comb beside a fluffy dog tail'] },
    { label: '동물병원', feel: 'caring, clean and dependable', tones: ['sky', 'green'], ideas: ['a stethoscope curved around a paw print', 'a dog and a cat sitting back to back', 'a dog wearing a cone collar'] },
    { label: '용품·간식', feel: 'happy, bouncy and colorful', tones: ['coral', 'gold'], ideas: ['a paw print with a bone below it', 'a food bowl with a bone lying across it', 'a round pet collar with a plain round tag'] },
    { label: '호텔·유치원', feel: 'cozy, safe and playful', tones: ['mocha', 'dark'], ideas: ['a dog kennel with a dog head looking out', 'a cat curling its tail around itself', 'a sitting dog with floppy ears seen from the side'] },
  ],
  car: [
    { label: '정비소', feel: 'tough, practical and dependable', tones: ['red', 'dark'], ideas: ['a wrench crossing a spark plug', 'a car on a lift with a gear below it', 'an oil can with a long spout and one drop'] },
    { label: '세차·광택', feel: 'clean, fresh and sleek', tones: ['sky', 'mono'], ideas: ['a car under a curved arc of water with foam bubbles', 'a thick wash sponge on the roof of a small car', 'a pressure washer gun spraying a wide fan of water'] },
    { label: '타이어·배터리', feel: 'heavy, bold and industrial', tones: ['ember', 'gold'], ideas: ['a tire with thick tread and a five-spoke wheel', 'a car battery with two terminals and a lightning bolt', 'a stack of three tires'] },
    { label: '중고차·렌터카', feel: 'smart, honest and smooth', tones: ['slate', 'green'], ideas: ['a compact car seen from the front with two round headlights', 'a steering wheel with a road running through its center', 'a car key fob with a small car hanging from it'] },
  ],
  interior: [
    { label: '모던 인테리어', feel: 'minimal, spacious and modern', tones: ['mono', 'slate'], ideas: ['an armchair with a floor lamp bending over it', 'a pendant lamp above a small round table', 'a sofa below a blank framed picture'] },
    { label: '원목 가구', feel: 'warm, solid and crafted', tones: ['mocha', 'forest'], ideas: ['a chair made of a few straight wooden boards', 'a hammer crossing a wood plane', 'a wooden dresser with three drawers on short legs'] },
    { label: '도배·페인트', feel: 'neat, bright and practical', tones: ['coral', 'sky'], ideas: ['a paint roller leaving one wide stripe', 'a wallpaper roll half unrolled with a simple pattern', 'a paint bucket with a brush lying across the top'] },
    { label: '홈 스타일링', feel: 'cozy, stylish and gentle', tones: ['wine', 'mint'], ideas: ['a window with curtains opened to both sides', 'a sofa with two cushions and thin legs', 'an arched mirror beside a tall vase'] },
  ],
  build: [
    { label: '종합 건설', feel: 'massive, reliable and ambitious', tones: ['dark', 'gold'], ideas: ['a tower crane lifting one square block', 'an excavator arm with a toothed bucket', 'a short steel girder with three big bolts'] },
    { label: '주택·목조', feel: 'warm, solid and honest', tones: ['mocha', 'forest'], ideas: ['a house frame of beams under a pitched roof', 'a spirit level lying on two stacked blocks', 'a saw resting on a wooden beam'] },
    { label: '설비·배관', feel: 'precise, clean and technical', tones: ['cool', 'slate'], ideas: ['a bent pipe with a round valve wheel', 'a pipe wrench gripping a short pipe', 'a faucet with one large drop'] },
    { label: '타일·미장', feel: 'rugged, skilled and earthy', tones: ['brick', 'ember'], ideas: ['a trowel spreading a thick layer of mortar', 'a brick wall with one brick being placed on top', 'a hard hat with a thick ridge over the middle'] },
  ],
  electric: [
    { label: '전기 공사', feel: 'energetic, safe and professional', tones: ['gold', 'ember'], ideas: ['a power plug with its cord making one loop', 'a utility pole with three wires', 'a pair of pliers cutting a thick cable'] },
    { label: '조명', feel: 'bright, warm and stylish', tones: ['blackgold', 'coral'], ideas: ['a desk lamp with a cone shade', 'a ceiling lamp with three round shades', 'a switch lever on a small square panel'] },
    { label: '태양광·에너지', feel: 'clean, forward-looking and calm', tones: ['green', 'sky'], ideas: ['a solar panel tilted on a stand', 'a wind turbine with three broad blades on a low hill', 'a battery with a bolt cut through its middle'] },
    { label: '가전·수리', feel: 'handy, neat and technical', tones: ['slate', 'mint'], ideas: ['a wall socket with two round holes and a plug beside it', 'an electric drill with a thick drill bit', 'an air conditioner with three curved lines of air'] },
  ],
  estate: [
    { label: '아파트·동네 중개', feel: 'friendly, bright and trustworthy', tones: ['sky', 'green'], ideas: ['three apartment towers of different heights', 'a house under a big magnifying glass', 'a house key whose bow is shaped like a house'] },
    { label: '고급 주택', feel: 'luxurious, calm and exclusive', tones: ['blackgold', 'wine'], ideas: ['a pair of doors with round handles under an arch', 'a villa with a flat roof and a long pool in front', 'two pitched rooftops of different heights'] },
    { label: '상가·빌딩', feel: 'sharp, confident and urban', tones: ['slate', 'red'], ideas: ['a tall building with rows of wide windows and a street tree', 'two angular towers joined by a bridge', 'a corner building with a shop window on the ground floor'] },
    { label: '토지·전원주택', feel: 'open, simple and earthy', tones: ['forest', 'brick'], ideas: ['a house with a chimney and a big door', 'a house on a folded paper floor plan', 'a wooden survey stake in a field with a small house behind'] },
  ],
  law: [
    { label: '법률', feel: 'authoritative, balanced and dignified', tones: ['dark', 'wine'], ideas: ['a balance scale with two deep pans', "a judge's gavel on its round block", 'a gavel lying on a thick closed book'] },
    { label: '세무·회계', feel: 'orderly, clear and dependable', tones: ['green', 'slate'], ideas: ['a rising bar chart with one thick arrow', 'a calculator with blank round buttons', 'an abacus with thick beads'] },
    { label: '보험·금융', feel: 'protective, warm and stable', tones: ['sky', 'gold'], ideas: ['an umbrella over a stack of coins', 'an umbrella over a small house', 'a safe with a plain round knob and its door ajar'] },
    { label: '컨설팅·특허', feel: 'sharp, modern and insightful', tones: ['mono', 'purple'], ideas: ['a fountain pen nib with a line of ink', 'a folded document with a round wax seal', 'a briefcase with a round lock'] },
  ],
  design: [
    { label: '디자인 스튜디오', feel: 'minimal, clever and precise', tones: ['mono', 'coral'], ideas: ['a pen tool nib drawing a smooth curve with two handles', 'a pencil crossing a ruler with plain marks', 'a drawing tablet with a pen lying on it'] },
    { label: '인쇄·출판', feel: 'steady, crafted and dependable', tones: ['sky', 'brick'], ideas: ['a printing roller rolling out one wide band of ink', 'a stack of three paper sheets with a folded corner', 'a rubber stamp with a round handle'] },
    { label: '광고·마케팅', feel: 'loud, bold and energetic', tones: ['red', 'purple'], ideas: ['a megaphone with three thick sound waves', 'a blank leaflet with a megaphone in front', 'a billboard on two posts with a blank panel'] },
    { label: '색·굿즈', feel: 'colorful, fun and youthful', tones: ['mint', 'gold'], ideas: ['a color fan of five long swatches', 'a color wheel made of six wedges', 'a round blank sticker peeling off its sheet'] },
  ],
  it: [
    { label: '소프트웨어', feel: 'sleek, smart and modern', tones: ['purple', 'mono'], ideas: ['two angled brackets around a small gear', 'a laptop with a cursor arrow on its screen', 'a chat bubble with three big round dots'] },
    { label: '컴퓨터·휴대폰 수리', feel: 'handy, quick and friendly', tones: ['coral', 'sky'], ideas: ['a smartphone with a gear behind it', 'a desktop monitor with a wrench leaning on it', 'a cracked phone with a bandage on its corner'] },
    { label: '통신·보안', feel: 'secure, solid and technical', tones: ['dark', 'green'], ideas: ['a folder with a padlock on the front', 'a wireless router with three signal arcs', 'a security camera on a wall bracket'] },
    { label: '인공지능·하드웨어', feel: 'futuristic, precise and inventive', tones: ['ember', 'cool'], ideas: ['a computer chip with thick pins on four sides', 'a small robot head with two round eyes and an antenna', 'a cloud with two cables plugged in from below'] },
  ],
  game: [
    { label: '컴퓨터', feel: 'solid, clear and modern', tones: ['dark', 'mono'], ideas: ['a wide monitor with a blank screen on a stand', 'a headset resting on its stand', 'a computer mouse with its cable making one loop'] },
    { label: '게임', feel: 'playful, bold and adventurous', tones: ['purple', 'red'], ideas: ['a game controller with two sticks and four round buttons', 'a game controller with a headset above it', 'an arcade joystick on a square box'] },
    { label: '빠른 속도', feel: 'fast, sharp and energetic', tones: ['ember', 'gold'], ideas: ['a computer mouse with three thick speed lines behind it', 'a monitor with a lightning bolt on its screen', 'a blank keyboard with a lightning bolt above it'] },
    { label: '쾌적·친환경', feel: 'fresh, clean and comfortable', tones: ['forest', 'mint'], ideas: ['a monitor with a small sprout growing from its top edge', 'a high-backed gaming chair beside a potted plant', 'a monitor with two leaves growing from its stand'] },
  ],
  travel: [
    { label: '여행사', feel: 'adventurous, bright and free', tones: ['sky', 'coral'], ideas: ['an airplane circling a globe', 'a suitcase with two straps', 'a blank passport with a small airplane on its cover'] },
    { label: '펜션·민박', feel: 'cozy, simple and restful', tones: ['forest', 'mocha'], ideas: ['a wooden cabin with a chimney between two pine trees', 'a hammock tied between two trees', 'a wooden cabin with a deck beside a lake'] },
    { label: '호텔', feel: 'luxurious, quiet and polished', tones: ['blackgold', 'dark'], ideas: ['a reception bell on a round base', 'a room key with a long plain tag', 'a bed with a tall headboard and two pillows'] },
    { label: '캠핑·등산', feel: 'rugged, outdoorsy and warm', tones: ['ember', 'green'], ideas: ['a tent under a tall pine tree', 'a hiking boot on a rocky step', 'a camper van with a surfboard on the roof'] },
  ],
  fashion: [
    { label: '의류', feel: 'chic, confident and simple', tones: ['mono', 'coral'], ideas: ['a dress on a clothes hanger', 'a shirt collar with a necktie', 'a wide brimmed hat with a band'] },
    { label: '수선·맞춤', feel: 'classic, skilled and careful', tones: ['slate', 'brick'], ideas: ['a sewing machine seen from the side', 'a spool of thread with a needle and a loop', "a tailor's dress form on a stand"] },
    { label: '주얼리·안경', feel: 'precious, delicate and luxurious', tones: ['blackgold', 'purple'], ideas: ['a ring with one large cut gem', 'a pair of thick round glasses', 'a necklace with a drop-shaped pendant'] },
    { label: '신발·가방', feel: 'sturdy, stylish and crafted', tones: ['mocha', 'green'], ideas: ['a handbag with a curved handle and a clasp', 'a high heel shoe seen from the side', 'a canvas sneaker with thick laces'] },
  ],
  farm: [
    { label: '채소·유기농', feel: 'fresh, simple and honest', tones: ['green', 'mocha'], ideas: ['two carrots with their green tops tied together', 'a wooden crate filled with round vegetables', 'a head of cabbage with curling outer layers'] },
    { label: '과수원', feel: 'cheerful, bright and sweet', tones: ['red', 'purple'], ideas: ['an apple cut in half showing two seeds', 'a bunch of grapes with a curling vine', 'a round pear beside a woven basket'] },
    { label: '쌀·곡물', feel: 'traditional, rich and generous', tones: ['gold', 'brick'], ideas: ['a sack tied with a rope and rice ears bending out of it', 'an ear of corn with its husk pulled back', 'a field with curved furrows and a small barn'] },
    { label: '축산·양봉', feel: 'hearty, rustic and dependable', tones: ['ember', 'sky'], ideas: ['a hen standing beside two eggs', 'a milk can next to a cow head with short horns', 'a beehive with one large bee'] },
  ],
  sea: [
    { label: '횟집', feel: 'fresh, sharp and lively', tones: ['sky', 'red'], ideas: ['a whole fish curving like an arc with big scales', 'a squid diving downward with trailing arms', 'a fish on a wooden board with a long knife'] },
    { label: '조개·게', feel: 'fresh, bold and hearty', tones: ['coral', 'dark'], ideas: ['a crab with two raised claws', 'a wide scallop shell with thick ridges', 'one large clam slightly open'] },
    { label: '건어물', feel: 'traditional, sturdy and honest', tones: ['mocha', 'forest'], ideas: ['three small fish hanging from one rope', 'a shrimp curled into a circle shape', 'a woven tray with two dried fish'] },
    { label: '어선·유통', feel: 'strong, seaworthy and dependable', tones: ['slate', 'gold'], ideas: ['a fishing boat on two thick waves', 'an anchor with a rope wound around it', 'a fishing net holding three fish'] },
  ],
  delivery: [
    { label: '택배·퀵', feel: 'fast, sharp and energetic', tones: ['red', 'sky'], ideas: ['a small truck with speed lines behind it', 'a delivery scooter with a box on the back', 'a parcel tied with string and carrying two small wings'] },
    { label: '이사', feel: 'careful, friendly and sturdy', tones: ['green', 'warm'], ideas: ['a push cart loaded with three boxes', 'an open cardboard box with an arrow rising out of it', 'a small moving truck with its back door open'] },
    { label: '화물·물류', feel: 'heavy, industrial and dependable', tones: ['ember', 'dark'], ideas: ['a forklift lifting one box', 'a cargo ship loaded with square containers', 'a long trailer truck seen from the side'] },
    { label: '퀵커머스·지도', feel: 'smart, light and modern', tones: ['purple', 'mint'], ideas: ['a map pin standing on a folded map', 'a map pin with a box inside', 'a grocery bag with a long bread and a leafy vegetable on top'] },
  ],
  clean: [
    { label: '집 청소', feel: 'fresh, cheerful and tidy', tones: ['mint', 'coral'], ideas: ['a bucket full of foam with a sponge on the rim', 'a broom sweeping a curved trail', 'a vacuum cleaner with its hose making a loop'] },
    { label: '세탁소', feel: 'crisp, neat and careful', tones: ['sky', 'purple'], ideas: ['a washing machine with a round door and a wave inside', 'a steam iron with a puff of steam', 'a folded shirt with one soap bar on top'] },
    { label: '유리·건물', feel: 'clear, professional and bright', tones: ['slate', 'green'], ideas: ['a window pane with a squeegee and three big soap bubbles', 'a mop standing next to a wet floor puddle', 'a bucket with a squeegee standing in it'] },
    { label: '방역·특수', feel: 'protective, strong and technical', tones: ['dark', 'ember'], ideas: ['a pressure sprayer tank with a long nozzle', 'a spray bottle in front of a shield', 'a pair of thick rubber gloves crossed over a brush'] },
  ],
  care: [
    { label: '돌봄·복지', feel: 'gentle, warm and safe', tones: ['coral', 'green'], ideas: ['a house with a heart on its door', 'a rocking chair with a heart-shaped cushion', 'a lunch box with a heart on its lid'] },
    { label: '교회', feel: 'peaceful, bright and reverent', tones: ['dark', 'gold'], ideas: ['a small church with a tall steeple', 'a dove carrying a small branch', 'an open bible with a simple cross rising behind it'] },
    { label: '상담·마음', feel: 'calm, soft and attentive', tones: ['purple', 'mint'], ideas: ['two speech bubbles with a heart inside one', 'two armchairs facing each other with a speech bubble above', 'a couch with a speech bubble above it'] },
    { label: '육아·어르신', feel: 'kind, homely and reassuring', tones: ['mocha', 'sky'], ideas: ['a baby stroller with large round wheels', 'a walking cane leaning on a park bench', 'a wheelchair with a heart on its back'] },
  ],
  shop: [
    { label: '동네 가게', feel: 'friendly, lively and familiar', tones: ['red', 'green'], ideas: ['a storefront with a striped awning and a door', 'a shopping basket filled with three round goods', 'a market scale with a blank round face and a tray on top'] },
    { label: '편집숍·소품', feel: 'stylish, calm and curated', tones: ['mocha', 'mono'], ideas: ['a shelf with three jars of different shapes', 'a paper shopping bag with a tag hanging from the handle', 'a candle in a glass jar beside a matchbox'] },
    { label: '선물·문구', feel: 'cute, bright and thoughtful', tones: ['pink', 'sky'], ideas: ['a gift box with its lid lifted', 'a pencil case with two pencils and a ruler sticking out', 'an envelope with a round sticker'] },
    { label: '도매·온라인', feel: 'smart, quick and efficient', tones: ['dark', 'ember'], ideas: ['a shopping cart rolling to the right', 'a blank price tag with a string loop', 'a stack of three flat boxes with a checkmark on the top one'] },
  ],
};
