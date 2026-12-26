/**
 * 명함 제작 설정 (설정·규칙층)
 *
 * 전문 인쇄소에서 쓰는 대표 규격 2종만 씁니다.
 *   · 90 × 50 mm (표준)      — 작업 92 × 52 mm
 *   · 86 × 52 mm (카드형/미니) — 작업 88 × 54 mm
 * 두 규격 모두 재단 사이즈에 사방 1mm(가로·세로 총 2mm) 재단 여유를 더한 작업 사이즈로 인쇄합니다.
 * (성원애드피아 접수 기준 · 로컬 AI 시안 공장과 같은 공용 기준 — work-log 03_3060_로컬AI/성원애드피아_작업가이드.md)
 *
 * · 용지는 제지사 정식 품명으로 적고, 평량(g/㎡)과 질감은 카피박스가 직접 쓴 설명만 씁니다.
 *   (다른 인쇄소의 문구·사진은 가져오지 않습니다.)
 * · 판매가는 `용지 기준가(단면 4도) + 인쇄 면 차액`으로 계산합니다. 두 표만 고치면 전체 금액이 바뀝니다.
 * · 직접 촬영한 샘플북 사진은 `public/samples/card-paper/{용지 id}.jpg` 규칙으로 넣으면
 *   해당 용지 카드에 사진이 표시되고, 없으면 사진 칸이 숨겨집니다.
 *
 * ⚠ 금액을 바꾸면 supabase/schema_batch24.sql 의 copybox_validate_new_order()·schema_batch11.sql 의 copybox_binding_price() 숫자도 같이 고쳐야 합니다
 *   (DB가 새 주문 금액을 다시 계산해 검증하므로, 둘이 다르면 주문이 거절됩니다).
 */

import { clamp } from './pricing';
import type { CardBackId } from './card-back';
import type { CardLicense } from './license';
import type { AiProofMode, CardMake, CardProofSource, ExtraContact } from './ai-proof';
import type { CardDesign } from '../lib/card-design';

/** 용지 id — 제지사 품명 기준 */
export type CardPaper = 'snow250' | 'snow300' | 'banu250' | 'arte310' | 'randevu240';

/** 인쇄 인쇄 면 — 컬러 2종만 (단면 컬러 / 양면 컬러) */
export type CardPrintMode = 'single4' | 'double4';

/** 명함 재단 규격 — 대표 2종만 제공합니다. */
export type CardSize = 'standard' | 'mini';

/** 시안 확인 상태 — 주문 상태(5단계)와 별도로 관리합니다.
 *
 *   not_requested     시안 준비 중(접수 직후)
 *   design_requested  (예전 방식) 시안 요청서를 만들어 둠
 *   pending_review    시안을 받아 두고 사장님이 확인하는 중(고객에게는 아직 비공개)
 *   requested         사장님 [확인] 후 고객 시안 확인 링크가 열린 상태
 *   revision_requested 고객 수정 요청 접수
 *   confirmed         고객 시안 확정(OK) — 이때부터 인쇄 가능
 */
export type CardProofStatus =
  | 'not_requested'
  | 'design_requested'
  | 'pending_review'
  | 'requested'
  | 'revision_requested'
  | 'confirmed';

/** 명함에 넣을 고객 정보 */
export interface CardInfo {
  name: string;
  title: string;
  company: string;
  /** 영문명·영문 직함 — '영문명 입력'을 체크했을 때만 씁니다 */
  englishName: string;
  /** 업종 — 시안 방향을 잡을 때 씁니다 */
  industry: string;
  /** 회사·브랜드에 대한 대략적인 설명 */
  brandDescription: string;
  /** 원하는 명함 분위기 (드롭박스 5종 또는 직접 입력) */
  mood: string;
  phone: string;
  email: string;
  address: string;
  /** 시안 방식 — 새 주문은 ai. designer 또는 빈 값은 예전 주문(매장이 시안 파일을 올리던 방식) */
  proofSource?: CardProofSource;
  /** AI 시안을 받는 방법 */
  aiMode?: AiProofMode;
  /** 화면에서만 쓰는 값 — 명함 만드는 방법. 주문에는 넣지 않습니다 */
  make?: CardMake;
  /** AI 시안을 글로 정할 때 — 배경 색·무늬·배치를 고객이 직접 적은 내용 */
  manualRequest?: string;
  /** [+ 추가]로 넣은 연락처 줄 (전화 2개 등) */
  extraContacts?: ExtraContact[];
  /** 완성된 명함 파일을 올렸을 때만 — 그대로 인쇄 / 적은 정보만 바꾸기 */
  fileUse?: CardFileUse;
  /** [직접 제작]·[템플릿 고르기]로 만든 명함 — 인쇄 PDF는 body 파일로 같이 올립니다(fileUse 는 print). 다시 주문할 때 이어서 고칩니다. */
  design?: CardDesign;
  /** 지금 쓰는 명함 사진을 올렸을 때만 — 바탕 색 */
  photoBase?: CardPhotoBase;
  /** 추천 뒷면 — 단면 손님이 [이 뒷면 넣기]를 누른 것. 그림은 role 'back' 파일로 같이 올립니다 */
  backDesign?: CardBackId;
  /** 등록번호가 필요한 업종(중고차 매매·폐차·철거)의 번호와 확인 */
  license?: CardLicense;
}

/** 완성된 명함 파일로 무엇을 할지 (12-25 영민님)
 *  print 는 AI 시안을 만들지 않아 시안 횟수를 쓰지 않고, 매장이 올린 시안을 손님이 확정합니다. edit 는 AI 시안과 같은 순서(1회 차감)입니다. */
export type CardFileUse = 'print' | 'edit';
export const CARD_FILE_USE: Record<CardFileUse, { label: string; hint: string }> = {
  print: { label: '이대로 인쇄', hint: '올린 파일 그대로 인쇄해요.' },
  edit: { label: '내 정보만 바꾸기', hint: '디자인은 그대로 두고 적어 주신 정보만 바꿔 드려요. 인쇄 전에 시안으로 확인하실 수 있어요.' },
};

/** 주문에 적는 이름 — '이대로 인쇄' / '내 정보만 바꾸기' / '직접 꾸민 명함' / '템플릿으로 만든 명함' */
export function cardFileUseLabel(info: Pick<CardInfo, 'fileUse' | 'design'>): string | null {
  if (info.design) return info.design.made === 'template' ? '템플릿으로 만든 명함' : '직접 꾸민 명함';
  return info.fileUse ? CARD_FILE_USE[info.fileUse].label : null;
}

/** 명함 사진의 바탕 — 사진만으로는 인쇄한 색인지 종이 색인지 알 수 없어 손님께 여쭙니다 (12-25 영민님) */
export type CardPhotoBase = 'white' | 'printed' | 'paper' | 'unknown';
export const CARD_PHOTO_BASE_LABEL: Record<CardPhotoBase, string> = {
  white: '흰 바탕이에요',
  printed: '색을 인쇄했어요',
  paper: '종이 색이에요',
  unknown: '잘 모르겠어요',
};
/** 파는 용지에 색지가 없어(백색·아이보리·베이지만) 색은 인쇄로 맞춥니다 */
export const CARD_PHOTO_BASE_NOTE = '색을 인쇄해서 맞춰요. 종이 질감은 사진과 다를 수 있어요.';

/** 입력 예시로만 쓰는 더미 정보 — 실제 고객·사장님 정보가 아닙니다. */
export const CARD_DUMMY: CardInfo = {
  name: '홍길동',
  title: '대표',
  company: '카피박스',
  englishName: 'Gil-dong Hong / CEO',
  industry: '인쇄·복사',
  brandDescription: '일산에서 복사·출력·제본을 하는 동네 인쇄소',
  mood: '깔끔·정돈된 분위기',
  phone: '010-0000-0000',
  email: 'hong@example.com',
  address: '경기도 고양시 일산동구 중앙로 1234',
};

export const EMPTY_CARD_INFO: CardInfo = {
  name: '',
  title: '',
  company: '',
  englishName: '',
  industry: '',
  brandDescription: '',
  mood: '',
  phone: '',
  email: '',
  address: '',
};

/** 원하는 명함 분위기 — 드롭박스 5종 + 직접 입력 */
export const CARD_MOOD_OPTIONS: { id: string; label: string; hint: string }[] = [
  { id: 'clean', label: '깔끔·정돈된 분위기', hint: '정보가 가지런하고 여백이 넉넉한 명함' },
  { id: 'calm', label: '차분·신뢰감 있는 분위기', hint: '짙은 색과 단정한 글씨로 믿음을 주는 명함' },
  { id: 'warm', label: '따뜻·친근한 분위기', hint: '부드러운 색과 둥근 느낌으로 편안한 명함' },
  { id: 'premium', label: '고급·모던한 분위기', hint: '여백과 굵은 제목으로 고급스러운 명함' },
  { id: 'bold', label: '화려·개성 있는 분위기', hint: '강한 색·큰 로고로 눈에 띄는 명함' },
];
export const CARD_MOOD_CUSTOM = '직접 입력';
export interface CardSizeOption {
  id: CardSize;
  /** 재단 가로·세로 (mm) */
  widthMm: number;
  heightMm: number;
  /** 재단 여유 (mm, 한쪽) — 작업 사이즈는 재단 + 여유×2 (사방 1mm) */
  bleedMm: number;
  workWidthMm: number;
  workHeightMm: number;
  /** 옵션 버튼 큰 글씨 */
  short: string;
  /** 옵션 버튼 작은 글씨 */
  caption: string;
  label: string;
  /** 인쇄소에 넘기는 규격 한 줄 */
  printSpecLine: string;
}

/** 대표 규격 2종 — 이 두 가지만 선택할 수 있습니다. */
export const CARD_SIZE_OPTIONS: CardSizeOption[] = [
  {
    id: 'standard',
    widthMm: 90,
    heightMm: 50,
    bleedMm: 1,
    workWidthMm: 92,
    workHeightMm: 52,
    short: '90 × 50 mm',
    caption: '표준',
    label: '명함 90 × 50 mm (표준)',
    printSpecLine: '92×52mm 작업 / 90×50mm 재단 / CMYK',
  },
  {
    id: 'mini',
    widthMm: 86,
    heightMm: 52,
    bleedMm: 1,
    workWidthMm: 88,
    workHeightMm: 54,
    short: '86 × 52 mm',
    caption: '카드형 · 미니',
    label: '명함 86 × 52 mm (카드형/미니)',
    printSpecLine: '88×54mm 작업 / 86×52mm 재단 / CMYK',
  },
];

export function cardSizeOption(id: CardSize | string | null | undefined): CardSizeOption {
  return CARD_SIZE_OPTIONS.find((option) => option.id === id) ?? CARD_SIZE_OPTIONS[0];
}

export function isCardSize(value: unknown): value is CardSize {
  return CARD_SIZE_OPTIONS.some((option) => option.id === value);
}

/** 1묶음 = 200매 */
export const CARD_SHEETS_PER_UNIT = 200;
export const CARD_MIN_UNITS = 1;
export const CARD_MAX_UNITS = 20;

/**
 * 바탕 전체에 색을 채워도 되는 면 (영민님 2026-12-26). 용지를 더하면 시안 PC에도 먼저 알려야 합니다.
 *  - both: 아트지·스노우지 — 앞뒤 모두
 *  - one: 표면이 부드러운 수입지(아르떼·반누보 화이트·스노우화이트) — 양면이면 한 면만
 *  - none: 종이 색이나 결이 살아야 하는 용지 — 미색지(랑데뷰), 요철(띤또레또·휘라레), 펄지(스타드림). 작은 포인트 색만
 */
export type PaperFill = 'both' | 'one' | 'none';

export interface CardPaperOption {
  id: CardPaper;
  /** 제지사 정식 품명 */
  name: string;
  /** 좁은 카드에 쓰는 짧은 이름 */
  short: string;
  /** 평량 g/㎡ */
  gsm: number;
  /** 질감 설명 (카피박스 자체 문구) */
  texture: string;
  /** 그림 옆에 붙이는 아주 짧은 질감 설명 */
  feel: string;
  /** 그림에 칠하는 종이 색 */
  color: string;
  /** 바탕을 색으로 채워도 되는 면 */
  fill: PaperFill;
  /** 어울리는 용도 */
  best: string;
  /** 단면 4도(컬러) 200매 기준가 (원) */
  price: number;
  /** 직접 촬영한 샘플북 사진 경로 — 비어 있으면 사진 칸을 숨김 */
  photoUrl: string | null;
}

export const CARD_PAPER_OPTIONS: CardPaperOption[] = [
  {
    id: 'snow250',
    name: '스노우지 250g',
    short: '스노우지 250g',
    gsm: 250,
    texture: '표면이 고르고 매끈한 무광 백색지 · 잉크가 번짐 없이 또렷하게 앉습니다.',
    feel: '매끈한 무광',
    color: '#FFFFFF',
    fill: 'both',
    best: '사진·로고가 들어가는 기본 명함',
    price: 15000,
    photoUrl: null,
  },
  {
    id: 'snow300',
    name: '스노우지 300g',
    short: '스노우지 300g',
    gsm: 300,
    texture: '스노우지 250g과 같은 질감에 두께를 더해 손에 잡히는 느낌이 단단합니다.',
    feel: '도톰한 무광',
    color: '#FFFFFF',
    fill: 'both',
    best: '기본 명함을 조금 더 두껍게',
    price: 17000,
    photoUrl: null,
  },
  {
    id: 'banu250',
    name: '반누보 화이트 250g',
    short: '반누보 화이트',
    gsm: 250,
    texture: '살짝 아이보리 기운이 도는 자연스러운 백색 · 손끝에 닿는 결이 은은합니다.',
    feel: '은은한 결',
    color: '#FFFDF5',
    fill: 'one',
    best: '차분한 톤을 좋아하는 분',
    price: 20000,
    photoUrl: null,
  },
  {
    id: 'arte310',
    name: '아르떼 울트라화이트 310g',
    short: '아르떼 울트라화이트',
    gsm: 310,
    texture: '비침이 적은 두툼한 백색 무광지 · 컬러 사진을 넣어도 색이 맑게 올라옵니다.',
    feel: '두툼한 무광',
    color: '#FFFFFF',
    fill: 'one',
    best: '컬러 인쇄가 많은 명함',
    price: 24000,
    photoUrl: null,
  },
  {
    id: 'randevu240',
    name: '랑데뷰 내추럴 240g',
    short: '랑데뷰 내추럴',
    gsm: 240,
    texture: '재생펄프 특유의 부드러운 베이지 톤 · 잔결이 살아 있어 손맛이 좋습니다.',
    feel: '부드러운 베이지',
    color: '#FBF7F0',
    fill: 'none',
    best: '따뜻하고 자연스러운 분위기',
    price: 23000,
    photoUrl: null,
  },
];

export interface CardPrintOption {
  id: CardPrintMode;
  /** 단가표·주문서 표기 */
  label: string;
  /** 좁은 화면 표기 */
  short: string;
  sides: 'single' | 'double';
  colors: 1 | 4;
  /** 용지 기준가(단면 4도)에 더하는 차액 (원 / 200매) */
  priceDelta: number;
}

/** 인쇄 옵션은 컬러 2종만 — 단면 컬러 / 양면 컬러 */
export const CARD_PRINT_OPTIONS: CardPrintOption[] = [
  {
    id: 'single4',
    label: '단면 컬러',
    short: '단면 컬러',
    sides: 'single',
    colors: 4,
    priceDelta: 0,
  },
  {
    id: 'double4',
    label: '양면 컬러',
    short: '양면 컬러',
    sides: 'double',
    colors: 4,
    priceDelta: 6000,
  },
];

/** 시안 확인 · 출고 기준 */
export const CARD_PROOF = {
  /** 시안 수정 가능 횟수 — 예전 방식 주문만. 새 주문은 AI_PROOF.credits(총 3회) */
  maxRevisions: 2,
  /** 확정 후 출고까지 영업일 */
  leadBusinessDays: 3,
  leadMinDays: 2,
  leadLabel: '시안 확정 후 영업일 2~3일 출고',
  leadShort: '시안 확정 후 2~3일 출고',
  requiresProof: true,
  revisionNotice: '※ 시안 수정은 최대 2회까지 가능합니다 (2회 초과 수정 불가)',
  confirmWarning:
    '시안 받는 횟수가 정해져 있으니 오타·연락처·배치를 확인하신 뒤 확정 버튼을 눌러 주세요. 시안 확정 후에는 즉시 인쇄가 진행되어 수정·취소·환불이 불가합니다.',
  confirmNote: '시안 확정 전에는 인쇄가 시작되지 않습니다. 확정 시각과 확정 시안은 그대로 보관됩니다.',
} as const;

export const CARD_PROOF_STATUS_LABEL: Record<CardProofStatus, string> = {
  not_requested: '시안 준비 중',
  design_requested: '시안 제작 요청',
  pending_review: '시안 확인 중(사장님)',
  requested: '시안 확인 요청',
  revision_requested: '수정 요청 접수',
  confirmed: '시안 확정',
};

export const CARD_PROOF_STATUS_TONE: Record<CardProofStatus, string> = {
  not_requested: 'bg-ink-50 text-ink-500 border-ink-200',
  design_requested: 'bg-brand-50 text-brand-700 border-brand-200',
  pending_review: 'bg-violet-50 text-violet-700 border-violet-200',
  requested: 'bg-amber-50 text-amber-700 border-amber-200',
  revision_requested: 'bg-rose-50 text-rose-700 border-rose-200',
  confirmed: 'bg-mint/10 text-mint border-mint/30',
};

export const CARD_OPEN_BADGE = '오픈 특가';

export function cardPaperOption(id: CardPaper | string | null | undefined): CardPaperOption {
  return CARD_PAPER_OPTIONS.find((option) => option.id === id) ?? CARD_PAPER_OPTIONS[0];
}

export function isCardPaper(value: unknown): value is CardPaper {
  return CARD_PAPER_OPTIONS.some((option) => option.id === value);
}

export function cardPrintOption(id: CardPrintMode | string | null | undefined): CardPrintOption {
  return CARD_PRINT_OPTIONS.find((option) => option.id === id) ?? CARD_PRINT_OPTIONS[0];
}

export function isCardPrintMode(value: unknown): value is CardPrintMode {
  return CARD_PRINT_OPTIONS.some((option) => option.id === value);
}

/** "스노우지 250g" 처럼 평량까지 붙인 품명 */
export function cardSheetLabel(paper: CardPaper | string | null | undefined): string {
  return cardPaperOption(paper).name;
}

/** 화면에 보일 종이 색(흰 종이는 null)과, 바탕을 채워도 되는 면 */
export function paperLook(paper: CardPaper | string | null | undefined): { sheet: string | null; fill: PaperFill } {
  const option = cardPaperOption(paper);
  return { sheet: option.color === '#FFFFFF' ? null : option.color, fill: option.fill };
}

/** 200매 1묶음 판매가 = 용지 기준가 + 인쇄 면 차액 */
export function cardUnitPrice(paper: CardPaper | string | null | undefined, print: CardPrintMode | string | null | undefined): number {
  return Math.max(0, cardPaperOption(paper).price + cardPrintOption(print).priceDelta);
}

/** 샘플북 사진 주소 — 직접 찍은 사진을 public/samples/card-paper/ 에 넣고 photoUrl 에 경로를 적습니다. */
export function cardPaperPhotoUrl(option: CardPaperOption): string | null {
  if (!option.photoUrl) return null;
  if (/^(https?:|data:|\/)/.test(option.photoUrl)) return option.photoUrl;
  return `${import.meta.env.BASE_URL}${option.photoUrl.replace(/^\.?\//, '')}`;
}

export function cardUnits(value: number): number {
  return clamp(value, CARD_MIN_UNITS, CARD_MAX_UNITS);
}

/** "0/2회" ~ "2/2회" */
export function revisionCounterLabel(count: number): string {
  const used = Math.max(0, Math.min(CARD_PROOF.maxRevisions, Math.floor(count)));
  return `${used}/${CARD_PROOF.maxRevisions}회`;
}

export function canRequestRevision(count: number): boolean {
  return count < CARD_PROOF.maxRevisions;
}
