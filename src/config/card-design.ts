/**
 * 명함 [직접 만들기] 편집 화면 설정 — 글꼴·색·크기 기준은 이 파일만 고치면 됩니다.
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
export const DESIGN_ERROR = '명함을 꾸미고 [다 했어요]를 눌러 주세요.';

/** 모두 SIL Open Font License 1.1 (인쇄·상업용 가능). 고지: public/licenses/logo-fonts-icons.txt */
export const CARD_FONTS = {
  gothic: { label: '고딕', pkg: 'noto-sans-kr', weights: [400, 700] },
  batang: { label: '바탕', pkg: 'gowun-batang', weights: [400, 700] },
  myeongjo: { label: '명조', pkg: 'song-myung', weights: [400] },
  round: { label: '둥근', pkg: 'jua', weights: [400] },
  square: { label: '네모', pkg: 'do-hyeon', weights: [400] },
  heavy: { label: '굵은 제목', pkg: 'black-han-sans', weights: [400] },
  brush: { label: '손글씨', pkg: 'nanum-brush-script', weights: [400] },
} as const satisfies Record<string, { label: string; pkg: string; weights: readonly number[] }>;
export type CardFont = keyof typeof CARD_FONTS;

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
