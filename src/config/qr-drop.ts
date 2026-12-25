/**
 * QR로 휴대폰 파일 받기 (설정·규칙층) — 사이트와 파일 Worker(worker/src/drop.ts)가 같이 씁니다.
 *
 * 한 파일 10MB, 화면에 '가게 PC'·'손님'이라는 말은 쓰지 않기, 버튼 이름은 'QR로 받기' (12-25 영민님).
 */

/** 받는 칸 — 휴대폰 화면 제목과 고르는 버튼이 달라집니다. 3060이 여는 QR도 같은 이름을 씁니다. */
export type DropKind = 'logo' | 'photo' | 'image' | 'draft';

export type DropSource = 'camera' | 'album' | 'files';

export const DROP_KINDS: Record<DropKind, { title: string; sources: DropSource[] }> = {
  logo: { title: '로고 보내기', sources: ['album', 'files'] },
  photo: { title: '명함 사진 보내기', sources: ['camera', 'album'] },
  image: { title: '그림 보내기', sources: ['album', 'files'] },
  draft: { title: '완성된 파일 보내기', sources: ['files', 'album'] },
};

export const isDropKind = (value: unknown): value is DropKind => typeof value === 'string' && value in DROP_KINDS;

/** 홈페이지 칸이 여는 QR. 한 칸에는 파일이 하나씩 들어갑니다. PC에서 못 여는 HEIC는 휴대폰이 JPG로 바꿔 보냅니다. */
export const WEB_DROP = {
  maxBytes: 10 * 1024 * 1024,
  maxFiles: 1,
  minutes: 15,
  exts: {
    logo: ['jpg', 'jpeg', 'png', 'webp', 'pdf', 'ai', 'svg'],
    photo: ['jpg', 'jpeg', 'png', 'webp'],
    image: ['jpg', 'jpeg', 'png', 'webp'],
    draft: ['pdf', 'ai', 'eps', 'psd', 'svg', 'jpg', 'jpeg', 'png', 'tif', 'tiff'],
  } satisfies Record<DropKind, string[]>,
};

/**
 * 거꾸로 PC에서 휴대폰으로 — 사진 명함을 QR로 받습니다(#/p?k=열쇠).
 * PC에서 창을 닫거나 시간이 지나면 바로 지웁니다.
 */
export const PHONE_GIVE = { kind: 'card', exts: ['png'], maxBytes: 10 * 1024 * 1024, maxFiles: 1, minutes: 15 };

/** 휴대폰이 보내는 중이라는 소식이 이만큼 끊기면 그만둔 것으로 봅니다. */
export const SENDING_STALE_MS = 60_000;
