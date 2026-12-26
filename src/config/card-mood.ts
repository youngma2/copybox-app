/** 원하는 명함 분위기 — 드롭박스 5종 + 직접 입력. 설명(hint)은 매장 PC에도 함께 보냅니다(worker/src/pc-format.ts) */
export const CARD_MOOD_OPTIONS: { id: string; label: string; hint: string }[] = [
  { id: 'clean', label: '깔끔·정돈된 분위기', hint: '정보가 가지런하고 여백이 넉넉한 명함' },
  { id: 'calm', label: '차분·신뢰감 있는 분위기', hint: '짙은 색과 단정한 글씨로 믿음을 주는 명함' },
  { id: 'warm', label: '따뜻·친근한 분위기', hint: '부드러운 색과 둥근 느낌으로 편안한 명함' },
  { id: 'premium', label: '고급·모던한 분위기', hint: '여백과 굵은 제목으로 고급스러운 명함' },
  { id: 'bold', label: '화려·개성 있는 분위기', hint: '강한 색·큰 로고로 눈에 띄는 명함' },
];
export const CARD_MOOD_CUSTOM = '직접 입력';
