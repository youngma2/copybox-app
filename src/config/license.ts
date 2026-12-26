/**
 * 등록번호가 필요한 명함 (2026-12-26 영민님 "체크 받고 작업하고 그 등록번호 입력하는 칸을 만들어야겠다").
 * 등록한 업체만 광고할 수 있는 업종입니다 — 자동차관리법 제57조의2, 건설산업기본법 제11조.
 * 번호가 진짜 등록된 번호인지는 우리가 조회하지 않습니다. 전국 공통 번호 양식을 공식 자료에서 찾지 못해
 * (시·군·구가 매김) 다른 번호를 잘못 적은 것만 걸러 냅니다.
 */
export type LicenseTrade = 'usedcar' | 'scrap' | 'demolish';

export interface CardLicense {
  trade?: LicenseTrade;
  number: string;
  /** [필수] 확인 시각 — 저장할 때 DB 시각으로 바꿔 적습니다 (schema_batch42.sql) */
  agreedAt?: string;
  version?: string;
}

interface LicenseRow {
  id: LicenseTrade;
  label: string;
  /** 업종이나 상호에서 찾는 말 — 템플릿 업종(card-templates.ts CARD_TRADES)도 이것을 씁니다 */
  words: RegExp;
  /** 명함에 번호와 함께 적는 이름 */
  mark: string;
  /** 번호가 적혀 있는 서류 */
  paper: string;
}

export const LICENSE_TRADES: LicenseRow[] = [
  { id: 'usedcar', label: '중고차 매매', words: /중고 ?((자동|화물|승용|수입|외제) ?)?차|중고 ?트럭|자동차 ?매매/, mark: '자동차매매업 등록', paper: '자동차관리사업 등록증' },
  { id: 'scrap', label: '폐차', words: /폐차|해체 ?재활용|(자동)?차량? ?해체/, mark: '자동차해체재활용업 등록', paper: '자동차관리사업 등록증' },
  { id: 'demolish', label: '철거', words: /철거|해체 ?공사|(건물|건축물|구조물|시설물) ?해체/, mark: '건설업 등록', paper: '건설업 등록증' },
];

/** 문구를 고치면 날짜도 바꿉니다. 고른 업종·번호와 함께 주문에 남습니다. */
export const LICENSE_VERSION = '2026-12-26';
export const licenseLabel = (item: string) => `필요한 등록이나 허가를 받은 업체이며, ${item}에 적은 내용의 책임은 주문한 사람에게 있습니다.`;
export const LICENSE_AGREE_ERROR = '등록 업체 확인에 체크해 주세요.';

export const licenseWords = (trade: LicenseTrade): RegExp => LICENSE_TRADES.find((row) => row.id === trade)!.words;

export const licenseRow = (trade: LicenseTrade | undefined) => LICENSE_TRADES.find((row) => row.id === trade) ?? null;

/** 업종 칸, 없으면 상호에서 찾은 업종. 둘 다 아니면 처음 화면에서 고른 업종 */
export function licenseTrade(industry: string, company: string, picked?: LicenseTrade): LicenseTrade | null {
  const find = (text: string) => LICENSE_TRADES.find((row) => row.words.test(text))?.id;
  return find(industry) ?? find(company) ?? licenseRow(picked)?.id ?? null;
}

/** 번호에서 고칠 점. 괜찮으면 null */
export function licenseNumberIssue(value: string): string | null {
  const number = value.trim();
  if (!number) return '등록번호를 적어 주세요.';
  if (/^\d{3}-?\d{2}-?\d{5}$/.test(number)) return '사업자등록번호 같아요. 등록증에 적힌 등록번호를 적어 주세요.';
  if (/^(0\d{1,2}-?\d{3,4}|1[568]\d{2})-?\d{4}$/.test(number)) return '전화번호 같아요. 등록증에 적힌 등록번호를 적어 주세요.';
  if (!/\d/.test(number) || !/^[0-9A-Za-z가-힣\s().·,-]{2,40}$/.test(number)) return '등록증에 적힌 번호를 그대로 적어 주세요.';
  return null;
}

/** 명함과 주문서에 적는 글 — 업종 이름을 함께 적은 번호는 그대로 */
export function licenseText(license: CardLicense | undefined): string {
  const number = license?.number.trim() ?? '';
  const row = licenseRow(license?.trade);
  if (!number || !row) return '';
  return /등록|허가|업/.test(number) ? number : `${row.mark} ${number}`;
}
