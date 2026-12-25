import type { Face } from '../lib/logo-draw';
import type { LogoIconId } from '../lib/logo-icons';

/**
 * 간단 로고 만들기 설정
 * - 영민님 결정 12-25: 한 번에 3개, [다른 로고 보기] 두 번 더 → 모두 3번 · 최대 9개
 * - 3개는 늘 성격이 다르게: 글자만 / 첫 글자 기호 / 업종 그림 (모양은 src/lib/logo-maker.ts)
 */
export const LOGO_MAKER = {
  perRound: 3,
  /** 처음 보여 주는 것까지 합친 횟수 — 시안 횟수(3번)와는 따로입니다 */
  rounds: 3,
  nameMax: 20,
  /** 완성 파일 긴 변 픽셀 — 명함에 40mm로 넣어도 1,200dpi가 넘습니다 */
  outputPx: 2000,
  previewPx: 640,
} as const;

/**
 * AI가 그린 로고 (영민님 결정 2026-12-25)
 * - 그림은 3060이 업종별로 미리 뽑아 둔 것 가운데 잘 나온 것만 쓰고, 상호 글씨는 앱이 진짜 글꼴로 넣습니다 → 한글이 틀리지 않고 기다리지 않음.
 * - 처음 + 두 번 더, 업종·느낌·색을 바꿔 다시 봐도 한 번으로 셉니다(영민님: 횟수가 있어야 함). 시안 횟수(3번)와는 따로입니다.
 * - 추천 로고(best)는 여섯: 고를 것이 많아야 어떤 그림이 좋은지 더 잘 알 수 있음(영민님 2026-12-26). 그중 둘(fresh)은 덜 보인 그림.
 */
export const LOGO_AI = { perRound: 3, rounds: 3, best: 6, fresh: 2 } as const;

/** 작은 로고 보정 — 확대 AI 한 번에 몇 초, 묻는 간격 10초까지. 파일마다 한 번만, 횟수는 보이지 않습니다(영민님 2026-12-25) */
export const LOGO_ENHANCE = { waitSeconds: 30, pollMs: 2_000, timeoutMs: 90_000 } as const;

export const LOGO_FACE_LABEL: Record<Face, string> = {
  sans: '반듯한',
  heavy: '굵은',
  round: '둥근',
  serif: '단정한',
  modern: '모던한',
  sign: '옛날 간판',
  hand: '손글씨',
  brush: '붓글씨',
  enClassic: '고전',
  enRoman: '품격 있는',
  enTall: '길쭉한',
  enSlim: '세련된',
  enScript: '흘림',
  hanSans: '반듯한',
  hanSerif: '단정한',
  hanBrush: '붓글씨',
};

export interface LogoColor {
  id: string;
  label: string;
  /** 글자와 큰 모양 — 인쇄해도 또렷한 진한 색만 */
  main: string;
  /** 곁들이는 색. main 과 같으면 한 가지 색 로고 */
  accent: string;
}

export const LOGO_COLORS: LogoColor[] = [
  { id: 'navy', label: '남색과 금색', main: '#1B2B5E', accent: '#D9A441' },
  { id: 'black', label: '검정 한 가지', main: '#141414', accent: '#141414' },
  { id: 'blue', label: '파랑과 하늘색', main: '#1E4FD8', accent: '#6DB9F0' },
  { id: 'green', label: '초록과 연두', main: '#1F6B45', accent: '#9CC25B' },
  { id: 'red', label: '빨강과 살구색', main: '#B8262C', accent: '#F0A878' },
  { id: 'orange', label: '주황과 노랑', main: '#D2561A', accent: '#F5BE41' },
  { id: 'brown', label: '갈색과 베이지', main: '#5E3A22', accent: '#D3A06B' },
  { id: 'purple', label: '보라와 분홍', main: '#56358A', accent: '#E79ABD' },
  { id: 'mint', label: '청록과 민트', main: '#0F5E66', accent: '#7FD1BE' },
];

export const LOGO_NOTICE = '준비된 그림과 글꼴로 만들어 다른 가게 로고와 비슷할 수 있어요. 상표로 등록하실 거면 먼저 따로 확인해 주세요.';

export interface LogoTrade {
  id: string;
  label: string;
  /** 업종 칸과 상호에서 찾는 말 */
  words: RegExp;
  icons: [LogoIconId, LogoIconId, LogoIconId, ...LogoIconId[]];
}

/** 업종 그림 — 위에서부터 먼저 맞는 것을 씁니다. 이름을 가려도 그 업종이 떠오르는 그림만(영민님 12-25). */
export const LOGO_TRADES: LogoTrade[] = [
  { id: 'bakery', label: '빵·과자', words: /빵|베이커리|제과|과자|디저트|케이크|쿠키|떡|bakery|cake|dessert/i, icons: ['bread', 'cookie', 'cake', 'grains'] },
  { id: 'cafe', label: '카페', words: /카페|커피|찻집|다방|로스터|cafe|coffee|roast/i, icons: ['coffee', 'coffee-bean', 'tea-bag'] },
  { id: 'bar', label: '술집', words: /주점|술집|호프|맥주|와인|이자카야|pub|beer|wine|\bbar\b/i, icons: ['beer-stein', 'wine', 'martini'] },
  { id: 'food', label: '음식점', words: /식당|음식|요리|치킨|고기|갈비|분식|한식|중식|일식|양식|반찬|횟집|피자|족발|국밥|국수|김밥|도시락|kitchen|food|pizza/i, icons: ['fork-knife', 'bowl-steam', 'cooking-pot', 'bowl-food'] },
  { id: 'hair', label: '미용', words: /미용|헤어|이발|바버|hair|barber/i, icons: ['scissors', 'hair-dryer', 'comb'] },
  { id: 'nail', label: '네일', words: /네일|손톱|\bnail/i, icons: ['nail-hand', 'nail-polish', 'nail-paint'] },
  { id: 'beauty', label: '피부·메이크업', words: /뷰티|피부|에스테틱|속눈썹|왁싱|메이크업|화장품|향수|beauty|skin/i, icons: ['lipstick', 'cream-jar', 'compact'] },
  { id: 'dental', label: '치과', words: /치과|dental/i, icons: ['tooth', 'toothbrush', 'toothpaste'] },
  { id: 'clinic', label: '병원·약국', words: /병원|의원|약국|클리닉|의료|정형|소아과|한의|요양|간호|clinic|pharm/i, icons: ['stethoscope', 'bandaids', 'heartbeat', 'pill'] },
  { id: 'fitness', label: '운동', words: /필라테스|요가|헬스|피트니스|체육|태권도|운동|골프|수영|축구|짐\b|pilates|yoga|fitness|gym/i, icons: ['person-simple-tai-chi', 'barbell', 'person-simple-run', 'sneaker-move'] },
  { id: 'music', label: '음악', words: /음악|피아노|기타 ?교실|보컬|악기|밴드|music|piano/i, icons: ['music-notes', 'piano-keys', 'guitar'] },
  { id: 'art', label: '미술·공방', words: /미술|공방|화실|도예|캘리|공예|art\b|craft/i, icons: ['palette', 'paint-brush', 'pencil'] },
  { id: 'academy', label: '학원·교육', words: /학원|교습|과외|교육|공부방|어학|레슨|코딩|독서|서점|책방|어린이집|유치원|academy|school|edu|book/i, icons: ['book-open', 'graduation-cap', 'pencil'] },
  { id: 'photo', label: '사진', words: /사진|스튜디오 ?촬영|촬영|영상|photo|film/i, icons: ['camera', 'aperture', 'image'] },
  { id: 'flower', label: '꽃·식물', words: /꽃|플라워|화원|식물|조경|원예|flower|garden/i, icons: ['flower-tulip', 'plant', 'flower'] },
  { id: 'pet', label: '반려동물', words: /동물|애견|반려|펫|강아지|고양이|\bpet\b|dog|cat\b/i, icons: ['paw-print', 'dog', 'cat'] },
  { id: 'car', label: '자동차', words: /자동차|카센터|정비|세차|중고차|렌터카|타이어|운전|motor|\bcar\b|auto/i, icons: ['car', 'steering-wheel', 'wrench'] },
  { id: 'interior', label: '인테리어', words: /인테리어|가구|도배|조명|리모델링|interior|furniture/i, icons: ['armchair', 'lamp', 'paint-roller'] },
  { id: 'build', label: '건설·설비', words: /건설|시공|설비|공사|타일|철물|목공|건축|토목|배관|construct|build/i, icons: ['hard-hat', 'crane', 'hammer', 'ruler'] },
  { id: 'electric', label: '전기', words: /전기|전력|에너지|태양광|electric|energy/i, icons: ['lightning', 'plug', 'lightbulb'] },
  { id: 'estate', label: '부동산', words: /부동산|공인중개|분양|임대|estate|realty/i, icons: ['house-line', 'buildings', 'key'] },
  { id: 'law', label: '세무·법무', words: /세무|회계|법무|법률|변호사|노무|특허|보험|금융|컨설팅|tax|law|consult/i, icons: ['scales', 'chart-line-up', 'calculator', 'briefcase'] },
  { id: 'design', label: '디자인·광고', words: /디자인|광고|마케팅|인쇄|출판|복사|design|print|market/i, icons: ['pencil-ruler', 'megaphone', 'printer'] },
  { id: 'game', label: 'PC방·게임', words: /(pc|피시|피씨) ?방|게임|오락실|e스포츠|esports|\bgame/i, icons: ['desktop', 'game-controller', 'mouse-simple'] },
  { id: 'it', label: '컴퓨터·IT', words: /컴퓨터|소프트웨어|개발|전산|통신|휴대폰|앱|\bIT\b|soft|tech|digital/i, icons: ['desktop', 'code', 'cpu'] },
  { id: 'travel', label: '여행·숙박', words: /여행|투어|관광|항공|숙박|펜션|호텔|캠핑|민박|travel|tour|hotel|stay/i, icons: ['airplane-tilt', 'suitcase', 'mountains', 'tent'] },
  { id: 'fashion', label: '옷·잡화', words: /의류|옷|패션|수선|신발|가방|잡화|보석|쥬얼리|주얼리|안경|fashion|cloth|jewel/i, icons: ['t-shirt', 'coat-hanger', 'needle', 'handbag'] },
  { id: 'farm', label: '농산물', words: /농장|농산|과일|채소|농원|정미|쌀|축산|farm|fruit/i, icons: ['leaf', 'carrot', 'grains', 'orange'] },
  { id: 'sea', label: '수산물', words: /수산|생선|해물|활어|횟감|sea ?food|fish/i, icons: ['fish', 'shrimp', 'anchor'] },
  { id: 'delivery', label: '운송·이사', words: /택배|배달|운송|물류|이사|화물|퀵|logis|delivery/i, icons: ['truck', 'package', 'motorcycle'] },
  { id: 'clean', label: '청소·세탁', words: /청소|세탁|방역|클린|빨래|clean|laundry/i, icons: ['broom', 'washing-machine', 'spray-bottle'] },
  { id: 'care', label: '복지·교회', words: /교회|복지|돌봄|봉사|상담|육아|care/i, icons: ['hand-heart', 'church', 'baby'] },
  { id: 'shop', label: '가게·그 밖', words: /상회|마트|슈퍼|편의점|상점|쇼핑|선물|문구|shop|store|mart/i, icons: ['storefront', 'shopping-bag', 'gift'] },
];

/** 업종을 모를 때 — 어디에나 무난한 그림 */
export const LOGO_ANY_ICONS: LogoIconId[] = ['star', 'leaf', 'diamond', 'sun', 'mountains', 'crown', 'sparkle', 'tree'];
