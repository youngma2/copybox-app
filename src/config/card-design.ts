/**
 * 명함 편집 화면 설정 — 글꼴·색·크기 기준은 이 파일만 고치면 됩니다.
 * 자리와 크기는 모두 mm, 원점은 재단선 왼쪽 위입니다 (docs/card-design-format.md).
 */

/** 재단선 안쪽 이만큼은 비워 두는 게 안전합니다 (mm) — 3060 편집 툴과 같은 값 */
export const SAFE_MM = 3;
export const MM_PER_PT = 25.4 / 72;
export const TEXT_PT = { min: 4, max: 60, small: 5 } as const;
export const LOGO_MM = { min: 4, max: 90 } as const;
/** 로고가 이보다 거칠면 흐릴 수 있다고 알립니다 (막지 않음) */
export const LOGO_SOFT_DPI = 200;
export const TEXT_MAX = 200;
export const ITEM_MAX = 40;
export const HISTORY_MAX = 60;
/** 등록번호가 필요한 업종인데 손님이 번호를 뺐을 때 */
export const LICENSE_GONE = '이 업종은 명함에 등록번호가 있어야 해요. [글자·로고 넣기]에서 등록번호를 넣어 주세요.';
export const DESIGN_ERROR = '명함을 꾸미고 [다 했어요]를 눌러 주세요.';

export interface CardFontSpec {
  label: string;
  /** @fontsource 패키지 이름 */
  pkg: string;
  weights: readonly number[];
  /** 이 글꼴에 없는 글자(한자·한글 등)를 대신 그릴 글꼴 — 앞에서부터 찾습니다 */
  instead: readonly string[];
  /** 획이 굵은 글꼴은 대신 그리는 글자도 굵게 */
  heavy?: boolean;
}

/**
 * 느낌이 서로 다른 대표 글꼴만 둡니다. 로고 만들기와 같은 패키지를 씁니다.
 * 모두 SIL Open Font License 1.1 (인쇄·상업용 가능). 고지: public/licenses/logo-fonts-icons.txt
 */
export const CARD_FONTS = {
  gothic: { label: '반듯한', pkg: 'noto-sans-kr', weights: [400, 700], instead: ['myeongjo'] },
  myeongjo: { label: '명조', pkg: 'noto-serif-kr', weights: [400, 700], instead: ['gothic'] },
  heavy: { label: '굵은', pkg: 'black-han-sans', weights: [400], instead: ['gothic'], heavy: true },
  round: { label: '둥근', pkg: 'jua', weights: [400], instead: ['gothic'], heavy: true },
  modern: { label: '모던한', pkg: 'gugi', weights: [400], instead: ['gothic'] },
  sign: { label: '옛날 간판', pkg: 'yeon-sung', weights: [400], instead: ['myeongjo', 'gothic'] },
  hand: { label: '손글씨', pkg: 'gaegu', weights: [400, 700], instead: ['gothic'] },
  brush: { label: '붓글씨', pkg: 'nanum-brush-script', weights: [400], instead: ['brushHanja', 'myeongjo', 'gothic'] },
  brushHanja: { label: '붓', pkg: 'yuji-syuku', weights: [400], instead: ['brush', 'myeongjo', 'gothic'] },
  playfair: { label: '우아한', pkg: 'playfair-display', weights: [400, 700], instead: ['myeongjo', 'gothic'] },
  cinzel: { label: '고전', pkg: 'cinzel', weights: [400, 700], instead: ['myeongjo', 'gothic'] },
  bebas: { label: '길쭉한', pkg: 'bebas-neue', weights: [400], instead: ['gothic'], heavy: true },
  anton: { label: '두꺼운', pkg: 'anton', weights: [400], instead: ['heavy', 'gothic'], heavy: true },
  josefin: { label: '가벼운', pkg: 'josefin-sans', weights: [400, 700], instead: ['gothic'] },
  pacifico: { label: '필기체', pkg: 'pacifico', weights: [400], instead: ['gothic'] },
} as const satisfies Record<string, CardFontSpec>;
export type CardFont = keyof typeof CARD_FONTS;

/** 글꼴 고르는 화면의 묶음 — 보기 글자와 글꼴 */
export const CARD_FONT_GROUPS: { id: string; label: string; sample: string; fonts: CardFont[] }[] = [
  { id: 'hangul', label: '한글', sample: '명함', fonts: ['gothic', 'myeongjo', 'heavy', 'round', 'modern', 'sign', 'hand', 'brush'] },
  { id: 'latin', label: '영어', sample: 'Card', fonts: ['playfair', 'cinzel', 'bebas', 'anton', 'josefin', 'pacifico'] },
  { id: 'hanja', label: '한자', sample: '名銜', fonts: ['gothic', 'myeongjo', 'brushHanja'] },
];

export interface NamedColor {
  hex: string;
  label: string;
}

/** 포인트 색 — 인쇄해도 또렷한 진한 색 */
export const ACCENT_COLORS: NamedColor[] = [
  { hex: '#1B2B5E', label: '남색' },
  { hex: '#141414', label: '검정' },
  { hex: '#1E4FD8', label: '파랑' },
  { hex: '#0F6E7C', label: '청록' },
  { hex: '#1F6B45', label: '초록' },
  { hex: '#B8262C', label: '빨강' },
  { hex: '#D2561A', label: '주황' },
  { hex: '#5E3A22', label: '갈색' },
  { hex: '#56358A', label: '보라' },
  { hex: '#C2447A', label: '분홍' },
];

/** 전화번호가 큰 템플릿에만 있는 색 */
export const CALL_COLOR_NAMES: Record<string, string> = { '#14213D': '짙은 남색', '#D8431A': '다홍', '#17479E': '짙은 파랑', '#13603A': '짙은 초록', '#1F1D1A': '검정', '#0B5D4A': '청록' };

export const PAPER_COLORS: NamedColor[] = [
  { hex: '#FFFFFF', label: '흰색' },
  { hex: '#FBF6EA', label: '크림색' },
  { hex: '#F1F2F4', label: '연회색' },
  { hex: '#EAF2FB', label: '연하늘색' },
  { hex: '#EDF5EA', label: '연두색' },
  { hex: '#FBECEE', label: '연분홍색' },
];

export const TEXT_COLORS: NamedColor[] = [
  { hex: '#1E1E1E', label: '검정' },
  { hex: '#5A5F69', label: '회색' },
  { hex: '#FFFFFF', label: '흰색' },
  { hex: '#B98A2F', label: '금색' },
  ...ACCENT_COLORS.filter((row) => row.hex !== '#141414'),
];
