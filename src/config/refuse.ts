/**
 * 받지 않는 명함 (2026-12-26 영민님 "법에 무조건 안 걸리는 것만 해").
 * 근거: 성매매처벌법 제20조(광고물을 만든 쪽도 처벌), 대부업법 제9조·제9조의2, 자동차관리법 제57조의2, 건설산업기본법 제11조.
 * 등록한 곳만 광고할 수 있는 업종은 우리가 등록을 확인해야 해서 받지 않습니다.
 */
export const REFUSED_CARDS: { label: string; words: RegExp }[] = [
  { label: '대부업·일수', words: /대부(?!도|분)|일수 ?(대출|방)|^일수$|사채|급전/ },
  { label: '유흥업소·마사지', words: /유흥|룸 ?살롱|마사지|안마|출장 ?샵|키스 ?방|노래빠/ },
  { label: '성매매·도박', words: /성매매|조건 ?만남|도박|카지노|토토/ },
  { label: '중고차 매매·폐차', words: /중고 ?차|폐차/ },
  { label: '철거', words: /철거/ },
];

export const REFUSE_TITLE = '이런 명함은 만들지 않아요';
export const REFUSE_NOTE = '주문하셔도 만들지 않고 모두 환불해 드려요.';

/** 업종 칸이나 상호가 받지 않는 업종으로 보이면 그 이름 — 막지는 않고 결제 전에 알립니다 */
export const refusedCard = (industry: string, company: string) =>
  REFUSED_CARDS.find(({ words }) => words.test(industry.trim()) || words.test(company.trim()))?.label ?? null;
