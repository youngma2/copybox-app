/**
 * 3060(로컬 AI) 연결 형식 — 카피박스 DB 모양 ↔ 3060이 읽는 모양
 *
 * 원본 형식: work-log 03_3060_로컬AI/카피박스_작업형식.md (3060 0.16.91, 12-18)
 * 카피박스 문서: docs/ai-proof-pc-api.md
 *
 * 이 파일은 순수 함수만 둡니다(R2·DB 없음) → scripts/verify-pc-format.mjs 로 바로 시험합니다.
 */

import { CARD_MOOD_OPTIONS } from '../../src/config/card-mood';

/* ------------------------------------------------------------------ */
/* DB → 3060 작업(job)                                                  */
/* ------------------------------------------------------------------ */

export interface ClaimedRow {
  job_id: string;
  kind: 'make_previews' | 'make_print_pdf';
  mode: 'manual' | 'auto' | null;
  note: string | null;
  attempt: number;
  round: number;
  customer: { id: string; name: string | null; phone: string | null };
  order: {
    order_id: string;
    order_number: string;
    card_size: string | null;
    card_paper: string | null;
    card_print: string | null;
    card_qty: number | null;
    card_text: string | null;
    card_info: Record<string, unknown> | null;
  };
  files: { id: string; role: string; name: string; size: number | null; storage_path: string }[];
  chosen: { version: number | null; variant: number | null; draft: string | null } | null;
}

/** 한 번에 만드는 시안 장수 — 앱 src/config/ai-proof.ts previewCount 와 같은 값 */
export const PREVIEW_COUNT = 4;
/** 3060이 받는 로고: png/jpg 5MB까지 */
export const LOGO_MAX_BYTES = 5 * 1024 * 1024;

/** 명함 판형 (재단 크기, mm) — 앱 src/config/business-card.ts 와 같은 값 */
const CARD_MM: Record<string, { w: number; h: number }> = {
  standard: { w: 90, h: 50 },
  mini: { w: 86, h: 52 },
};

const str = (value: unknown, max = 200): string => (typeof value === 'string' ? value.trim().slice(0, max) : '');

/** 업종 글(자유 입력) → 3060 업종 목록. 못 찾으면 '' + industry_text 로 넘김 */
const INDUSTRY_WORDS: [string, RegExp][] = [
  ['cafe', /카페|커피|베이커리|제과|빵|디저트|찻집/],
  ['beauty', /미용|헤어|네일|뷰티|피부|에스테틱|속눈썹|왁싱|메이크업/],
  ['clinic', /병원|의원|치과|한의원|약국|클리닉|의료|정형|소아과|안과/],
  ['food', /식당|음식|요리|치킨|고기|분식|한식|중식|일식|양식|주점|술집|반찬|횟집|피자|족발/],
  ['academy', /학원|교습|과외|교육|공부방|어학|레슨|코딩/],
  ['travel', /여행|투어|관광|항공|숙박|펜션|호텔/],
  ['build', /건설|인테리어|시공|설비|공사|전기|도배|타일|철물|목공|리모델링/],
  ['office', /사무|회계|세무|법무|법률|컨설팅|부동산|보험|인쇄|복사|디자인|마케팅|무역|IT|회사/i],
];

export function industryOf(text: string): string {
  for (const [id, pattern] of INDUSTRY_WORDS) if (pattern.test(text)) return id;
  return '';
}

/** 분위기(드롭박스 5종 또는 직접 입력) → 3060 분위기 (최대 2개, 첫 번째가 배치·글꼴) */
const MOOD_WORDS: [string, RegExp][] = [
  ['clean', /깔끔|정돈|심플|단정/],
  ['trust', /차분|신뢰|믿음|전문/],
  ['warm', /따뜻|친근|포근|부드러/],
  ['luxury', /고급|모던|세련|럭셔리|우아/],
  ['bold', /화려|개성|강렬|눈에 띄/],
  ['cute', /발랄|귀여|톡톡|밝은/],
  ['nature', /자연|내추럴|친환경|숲|식물/],
];

/** 앞에 적은 글에서 찾은 분위기가 먼저 — 손님이 고른 분위기가 첫 번째가 되게 */
export function moodsOf(...texts: string[]): string[] {
  const found = texts.flatMap((text) => MOOD_WORDS.filter(([, pattern]) => pattern.test(text)).map(([id]) => id));
  return [...new Set(found)].slice(0, 2);
}

/** 고른 분위기의 화면 설명 (3060 글 AI가 참고만 함). 직접 적은 분위기는 적은 그대로 */
export function moodTextOf(mood: string): string {
  const option = CARD_MOOD_OPTIONS.find((row) => row.label === mood);
  return (option ? `${option.label}. ${option.hint}` : mood).slice(0, 200);
}

const COLOR_WORDS: [string, RegExp][] = [
  ['brown', /갈색|브라운|베이지|커피색/],
  ['blue', /파랑|파란|남색|네이비|블루|하늘색|코발트/],
  ['green', /초록|녹색|그린|민트|올리브/],
  ['red', /빨강|빨간|레드|와인|버건디/],
  ['black', /검정|검은|블랙|먹색/],
  ['yellow', /노랑|노란|옐로|머스타드/],
];

export function colorOf(text: string): string {
  for (const [id, pattern] of COLOR_WORDS) if (pattern.test(text)) return id;
  return '';
}

export function groupOf(text: string): string {
  if (/가운데|중앙/.test(text)) return 'center';
  if (/왼쪽|좌측/.test(text)) return 'left';
  if (/오른쪽|우측/.test(text)) return 'right';
  return '';
}

/** 3060이 받는 로고 파일 (png/jpg, 5MB 이하) 중 첫 번째 */
export function pickLogoFile(files: ClaimedRow['files']) {
  return (
    files.find(
      (file) => file.role === 'logo' && /\.(png|jpe?g)$/i.test(file.name) && (file.size ?? 0) > 0 && (file.size ?? 0) <= LOGO_MAX_BYTES,
    ) ?? null
  );
}

/** 앱 src/config/business-card.ts CardPhotoBase 와 같은 값 */
const PHOTO_BASES = ['white', 'printed', 'paper', 'unknown'] as const;
/** 손님이 고른 추천 뒷면 그림 (작업 크기 600dpi) */
export function pickBackFile(files: ClaimedRow['files']) {
  return files.find((file) => file.role === 'back' && /\.(png|jpe?g)$/i.test(file.name)) ?? null;
}

type ExtraContact = { kind?: unknown; value?: unknown };

/** 진짜 정보 칸 — 비어 있는 칸은 넣지 않음(= 명함에서 빠짐) */
export function fieldsOf(info: Record<string, unknown>): Record<string, string> {
  const fields: Record<string, string> = {};
  const put = (key: string, value: unknown, max = 120) => {
    const text = str(value, max);
    if (text) fields[key] = text;
  };
  put('name', info.name, 40);
  put('title', info.title, 40);
  put('company', info.company, 60);
  put('phone', info.phone, 40);
  put('email', info.email, 80);
  put('address', info.address, 120);
  const english = str(info.englishName, 80);
  if (english) {
    const [nameEn, titleEn] = english.split('/').map((part) => part.trim());
    if (nameEn) fields.name_en = nameEn;
    if (titleEn) fields.title_en = titleEn;
  }
  const extras: string[] = [];
  const label: Record<string, string> = { phone: 'T', fax: 'F', email: 'E', mobile: 'M' };
  for (const row of (Array.isArray(info.extraContacts) ? info.extraContacts : []) as ExtraContact[]) {
    const kind = typeof row?.kind === 'string' ? row.kind : '';
    const value = str(row?.value, 80);
    if (!value) continue;
    if (kind === 'mobile' && !fields.mobile) fields.mobile = value;
    else if (kind === 'email' && !fields.email) fields.email = value;
    else extras.push(`${label[kind] ?? ''} ${value}`.trim());
  }
  if (extras.length) fields.extra = extras.join(' · ').slice(0, 200);
  return fields;
}

/** DB에서 가져온 작업 → 3060 형식 작업 */
export function buildPcJob(
  row: ClaimedRow,
  logoUrl: string | null,
  files: { role: string; name: string; url: string }[],
  backUrl: string | null = null,
) {
  const info = (row.order.card_info ?? {}) as Record<string, unknown>;
  const size = CARD_MM[row.order.card_size ?? ''] ?? CARD_MM.standard;
  const common = {
    job_id: row.job_id,
    order_number: row.order.order_number,
    // ① 손님번호(customers.id)로 3060 손님 폴더·장부를 맞춤. 이름·연락처는 보기용
    customer: { id: row.customer.id, name: row.customer.name ?? '', phone: row.customer.phone ?? '' },
    // 아래는 3060이 아직 안 읽는 덧붙임 칸 (3060은 모르는 칸을 버림)
    attempt: row.attempt,
    card: {
      size: row.order.card_size ?? 'standard',
      w: size.w,
      h: size.h,
      paper: row.order.card_paper,
      print: row.order.card_print,
      qty: row.order.card_qty,
    },
    // 손님이 고른 뒷면 — 있으면 뒷면 전체를 이 그림 그대로 (3060에 읽어 달라고 요청한 새 칸)
    back_url: backUrl,
  };

  if (row.kind === 'make_previews') {
    const free = [str(info.manualRequest, 500), str(row.note, 500)].filter(Boolean).join(' ');
    const mood = str(info.mood);
    const industryText = str(info.industry, 40);
    const sides = row.order.card_print === 'double4' ? 2 : 1;
    const items: string[] = [];
    if (logoUrl || files.some((file) => file.role === 'logo')) items.push('logo');
    if (str(info.englishName)) items.push('en');
    if (sides === 2) items.push('back');
    const fileUse = info.fileUse === 'edit' ? ('edit' as const) : null;
    return {
      ...common,
      // 3060이 아직 안 읽는 덧붙임 칸 — 올린 명함 파일(files 의 role 'body')에서 적은 정보만 바꾸기
      file_use: fileUse,
      ...(fileUse ? { fields: fieldsOf(info) } : {}),
      // 3060이 아직 안 읽는 덧붙임 칸 — 지금 쓰는 명함 사진(role 'sample')의 바탕
      photo_base: PHOTO_BASES.find((base) => base === info.photoBase) ?? null,
      type: 'previews' as const,
      logo_url: logoUrl,
      hint: {
        industry: industryOf(`${industryText} ${str(info.brandDescription)}`),
        industry_text: industryText,
        moods: moodsOf(mood, `${str(info.brandDescription)} ${free}`),
        mood_text: moodTextOf(mood),
        color: colorOf(free),
        orient: /세로/.test(free) ? 'portrait' : 'landscape',
        sides,
        items,
        group: groupOf(free),
        count: PREVIEW_COUNT,
        ai_background: true,
      },
      round: row.round,
      mode: row.mode ?? 'auto',
      note: free || null,
      files,
    };
  }

  // 손님이 고른 시안을 진짜 정보로 확정 → 3060 안에 시안용·인쇄소 접수용 PDF (카피박스엔 안 올림)
  const fields = fieldsOf(info);
  return {
    ...common,
    type: 'confirm' as const,
    draft: row.chosen?.draft ?? null,
    chosen: row.chosen ? { version: row.chosen.version, variant: row.chosen.variant } : null,
    fields,
    keep: Object.keys(fields),
  };
}

/* ------------------------------------------------------------------ */
/* 3060 → 시안 그림 올리기 (/pc/jobs/previews)                            */
/* ------------------------------------------------------------------ */

export const PREVIEW_MAX_COUNT = 12;
/** 한 장 최대 크기 (바이트) — 3060은 450KB 이하로 맞춰 올림, 조금 여유를 둠 */
export const PREVIEW_MAX_BYTES = 600 * 1024;

export class FormatError extends Error {}

/** 사진 명함용 앞면 그림 (/pc/jobs/card-image) — 긴 쪽 픽셀은 앱 src/lib/photo-card.ts 의 LONG_PX 와 같습니다 */
export const CARD_PICTURE_LONG_PX = 800;
export const CARD_PICTURE_MAX_BYTES = 4 * 1024 * 1024;

/** 받을 수 없는 그림이면 이유 */
export function cardPictureProblem(bytes: Uint8Array): string | null {
  if (bytes.length > CARD_PICTURE_MAX_BYTES) return '그림이 너무 커요 (4MB 이하).';
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length < 33 || signature.some((byte, at) => bytes[at] !== byte)) return 'PNG 그림을 본문에 그대로 보내 주세요.';
  const view = new DataView(bytes.buffer, bytes.byteOffset);
  if (Math.max(view.getUint32(16), view.getUint32(20)) !== CARD_PICTURE_LONG_PX) return `긴 쪽이 ${CARD_PICTURE_LONG_PX}픽셀이어야 해요.`;
  return null;
}

export interface ParsedImage {
  bytes: Uint8Array;
  contentType: string;
  ext: string;
}

export interface ParsedDraft {
  no: number;
  front: ParsedImage;
  back: ParsedImage | null;
  meta: Record<string, unknown>;
}

export interface ParsedUpload {
  jobId: string;
  orderNumber: string;
  type: 'previews' | 'redrawn' | 'ready';
  round: number;
  drafts: ParsedDraft[];
}

export function decodeDataUrl(value: unknown, label: string): ParsedImage {
  const text = typeof value === 'string' ? value : '';
  const match = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\s]+)$/.exec(text);
  if (!match) throw new FormatError(`${label} 그림 형식이 맞지 않아요 (JPG·PNG·WEBP data URL).`);
  const base64 = match[2].replace(/\s+/g, '');
  if ((base64.length * 3) / 4 > PREVIEW_MAX_BYTES + 4) throw new FormatError(`${label} 그림이 너무 커요 (450KB 이하로 줄여 주세요).`);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  if (bytes.length === 0 || bytes.length > PREVIEW_MAX_BYTES) throw new FormatError(`${label} 그림 크기가 맞지 않아요.`);
  const kind = match[1] === 'jpg' ? 'jpeg' : match[1];
  return { bytes, contentType: `image/${kind}`, ext: kind === 'jpeg' ? 'jpg' : kind };
}

const num01 = (value: unknown): number => {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  return Math.min(1, Math.max(0, Math.round(n * 10000) / 10000));
};

function cleanMarks(value: unknown): { text: string; x: number; y: number; w: number; h: number; k: string }[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 40).map((row) => {
    const mark = (row ?? {}) as Record<string, unknown>;
    return { text: str(mark.text, 60), x: num01(mark.x), y: num01(mark.y), w: num01(mark.w), h: num01(mark.h), k: str(mark.k, 20) };
  });
}

function cleanTextMap(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out: Record<string, string> = {};
  for (const [key, text] of Object.entries(value as Record<string, unknown>).slice(0, 30)) {
    if (/^[a-z_]{1,20}$/.test(key) && typeof text === 'string') out[key] = text.slice(0, 80);
  }
  return out;
}

const cleanList = (value: unknown, max = 20): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string').map((v) => v.slice(0, 40)).slice(0, max) : [];

export function parseUpload(body: Record<string, unknown>): ParsedUpload {
  const jobId = str(body.job_id ?? body.jobId, 80);
  if (!/^[0-9a-f-]{36}$/i.test(jobId)) throw new FormatError('작업 번호(job_id)가 필요해요.');
  const orderNumber = str(body.order_number, 40);
  const type = body.type === 'ready' || body.type === 'redrawn' ? body.type : body.type === 'previews' || body.type === undefined ? 'previews' : null;
  if (!type) throw new FormatError("type은 'previews'·'redrawn'·'ready' 중 하나예요.");
  const round = typeof body.round === 'number' && Number.isFinite(body.round) ? Math.min(99, Math.max(1, Math.floor(body.round))) : 1;
  const list = Array.isArray(body.drafts) ? body.drafts : [];
  if (list.length < 1 || list.length > PREVIEW_MAX_COUNT) throw new FormatError(`시안은 1~${PREVIEW_MAX_COUNT}장만 올릴 수 있어요.`);
  if (type === 'ready' && list.length !== 1) throw new FormatError('확정(ready)은 고른 시안 한 장만 올려 주세요.');
  if (type === 'ready' && cleanList(body.left).length > 0) throw new FormatError('아직 가짜 글자가 남은 칸이 있어요 (left). 확정할 수 없어요.');

  // 시안 전체에 공통인 정보 (가짜 글자·칸 이름·판형)
  const shared = {
    type,
    round,
    fake: cleanTextMap(body.fake),
    labels: cleanTextMap(body.labels),
    sides: body.sides === 2 ? 2 : 1,
    orient: body.orient === 'portrait' ? 'portrait' : 'landscape',
    w: typeof body.w === 'number' ? Math.min(400, Math.max(10, body.w)) : null,
    h: typeof body.h === 'number' ? Math.min(400, Math.max(10, body.h)) : null,
    left: cleanList(body.left),
    left_labels: cleanList(body.left_labels),
  };

  const drafts = list.map((item, index): ParsedDraft => {
    const row = (item ?? {}) as Record<string, unknown>;
    const label = `${index + 1}번 시안`;
    const draft = str(row.draft, 20);
    if (draft && !/^[\w:.-]+$/.test(draft)) throw new FormatError(`${label} draft 번호 형식이 맞지 않아요.`);
    const no = typeof row.no === 'number' && Number.isFinite(row.no) ? Math.min(99, Math.max(1, Math.floor(row.no))) : index + 1;
    return {
      no,
      front: decodeDataUrl(row.front, `${label} 앞면`),
      back: row.back ? decodeDataUrl(row.back, `${label} 뒷면`) : null,
      meta: {
        ...shared,
        draft: draft || null,
        no,
        layout: str(row.layout, 80),
        safe: row.safe !== false,
        marks: cleanMarks(row.marks),
        back_marks: cleanMarks(row.back_marks),
      },
    };
  });
  return { jobId, orderNumber, type, round, drafts };
}
