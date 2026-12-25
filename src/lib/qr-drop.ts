/** QR로 휴대폰 파일 받기 — 파일 Worker(/drop/*)와 주고받기. 받는 쪽(PC)과 휴대폰이 같이 씁니다. */
import { FILES_API_URL } from '../config/files';
import { isDropKind, WEB_DROP, type DropKind } from '../config/qr-drop';
import { hashParam } from './hash';

export class DropError extends Error {
  constructor(message: string, public status = 0) {
    super(message);
  }
}

const OFFLINE = '인터넷 연결을 확인하고 다시 해 주세요.';

async function post(path: string, key: string | null, body: unknown = {}): Promise<Response> {
  const response = await fetch(`${FILES_API_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) },
    body: JSON.stringify(body),
  }).catch(() => {
    throw new DropError(OFFLINE);
  });
  if (!response.ok) {
    const said = (await response.json().catch(() => null)) as { error?: string } | null;
    // 500번대는 안쪽 오류 글이라 그대로 보여 주지 않습니다.
    throw new DropError((response.status < 500 && said?.error) || '잠시 뒤 다시 해 주세요.', response.status);
  }
  return response;
}

const call = async <T>(path: string, key: string | null, body?: unknown) => (await post(path, key, body)).json() as Promise<T>;

const DEMO = 'demo.';
const pageUrl = (phoneKey: string, page: 'u' | 'p' = 'u') => `${window.location.origin}${window.location.pathname}#/${page}?k=${phoneKey}`;

/* ── 받는 쪽 ── */

export interface DropBox {
  key: string;
  no: number;
  url: string;
  /** 파일 서버가 아직 없는 시험 운영 — QR과 휴대폰 화면만 보입니다 */
  demo: boolean;
}

export interface DropNews {
  live: boolean;
  opened: boolean;
  sending: number | null;
  files: { id: string; name: string }[];
}

export async function openDrop(kind: DropKind): Promise<DropBox> {
  if (!FILES_API_URL) {
    const no = 1 + Math.floor(Math.random() * 99);
    return { key: '', no, url: pageUrl(`${DEMO}${kind}.${no}`), demo: true };
  }
  const box = await call<{ key: string; phoneKey: string; no: number }>('/drop/open', null, { kind });
  return { key: box.key, no: box.no, url: pageUrl(box.phoneKey), demo: false };
}

export const pollDrop = (box: DropBox) => call<DropNews>('/drop/poll', box.key);

export async function fetchDropFile(box: DropBox, file: DropNews['files'][number]): Promise<File> {
  const response = await post('/drop/file', box.key, { fileId: file.id });
  const blob = await response.blob().catch(() => {
    throw new DropError(OFFLINE);
  });
  return new File([blob], file.name, { type: TYPES[extensionOf(file.name)] ?? '' });
}

export const doneDrop = (box: DropBox, fileId: string, reason: string | null) => call('/drop/done', box.key, { fileId, ok: reason === null, reason });
export const closeDrop = (box: DropBox) => (box.demo ? Promise.resolve() : call('/drop/close', box.key).catch(() => undefined));

/* ── 거꾸로 휴대폰에 주기 (사진 명함) ── */

/** 사진을 잠깐 올려 두고 휴대폰이 열 주소를 받습니다. 다 쓰면 closeDrop 으로 닫아야 바로 지워집니다. */
export async function openGive(file: File): Promise<DropBox> {
  const url = (key: string) => pageUrl(key, 'p');
  if (!FILES_API_URL) return { key: '', no: 0, url: url('demo'), demo: true };
  const opened = await call<{ key: string; phoneKey: string }>('/drop/give/open', null);
  const box = { key: opened.key, no: 0, url: url(opened.phoneKey), demo: false };
  try {
    await upload('/drop/give/upload', box.key, file);
  } catch (error) {
    void closeDrop(box);
    throw error;
  }
  return box;
}

/** 휴대폰 — 올려 둔 사진을 가져옵니다. */
export async function takeGiven(key: string): Promise<File> {
  if (!FILES_API_URL || !key) throw new DropError(key === 'demo' ? '아직 문을 열기 전이라 사진을 받을 수 없어요.' : 'QR 시간이 지났어요.', 410);
  const { files } = await call<{ files: { id: string; name: string }[] }>('/drop/give/status', key);
  if (files.length === 0) throw new DropError('사진을 찾지 못했어요.', 404);
  const response = await post('/drop/give/file', key, { fileId: files[0].id });
  return new File([await response.blob()], files[0].name, { type: 'image/png' });
}

/* ── 휴대폰 ── */

export interface PhoneBox {
  state: 'open' | 'closed' | 'expired';
  kind: DropKind;
  no: number;
  exts: string[];
  maxBytes: number;
  maxFiles: number;
  files: { id: string; state: 'uploading' | 'ready' | 'ok' | 'bad'; reason: string | null }[];
  demo?: boolean;
}

export const phoneKeyFromHash = (hash: string) => hashParam('k', hash) ?? '';

export async function phoneStatus(key: string): Promise<PhoneBox> {
  if (key.startsWith(DEMO)) {
    const [, kind, no] = key.split('.');
    if (isDropKind(kind)) return { state: 'open', kind, no: Number(no) || 1, exts: WEB_DROP.exts[kind], maxBytes: WEB_DROP.maxBytes, maxFiles: WEB_DROP.maxFiles, files: [], demo: true };
  }
  if (!FILES_API_URL || !key) throw new DropError('QR 시간이 지났어요.', 410);
  return call<PhoneBox>('/drop/phone/status', key);
}

export const phoneProgress = (key: string, percent: number | null) => call('/drop/phone/progress', key, { percent }).catch(() => undefined);

export const phoneUpload = (key: string, file: File, onProgress: (ratio: number) => void) => upload('/drop/phone/upload', key, file, onProgress);

async function upload(path: string, key: string, file: File, onProgress?: (ratio: number) => void): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer()).catch(() => {
    throw new DropError('파일을 읽지 못했어요. 다시 골라 주세요.');
  });
  const sha256 = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return new Promise((resolve, reject) => {
    // 올린 만큼을 알 수 있는 것은 XMLHttpRequest 뿐입니다.
    const request = new XMLHttpRequest();
    request.open('POST', `${FILES_API_URL}${path}`);
    request.setRequestHeader('Authorization', `Bearer ${key}`);
    request.setRequestHeader('X-File-Name', encodeURIComponent(file.name));
    request.setRequestHeader('X-File-Sha256', sha256);
    request.setRequestHeader('Content-Type', 'application/octet-stream');
    request.upload.onprogress = (event) => event.lengthComputable && onProgress?.(event.loaded / event.total);
    request.onerror = () => reject(new DropError(OFFLINE));
    request.onload = () => {
      let said: { id?: string; error?: string } = {};
      try {
        said = JSON.parse(request.responseText);
      } catch {
        /* 아래 기본 안내로 알립니다. */
      }
      if (request.status === 200 && said.id) resolve(said.id);
      else reject(new DropError((request.status < 500 && said.error) || '보내지 못했어요. 다시 보내 주세요.', request.status));
    };
    request.send(file);
  });
}

/* ── 파일 형식 ── */

export const TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
  heif: 'image/heif',
  svg: 'image/svg+xml',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  psd: 'image/vnd.adobe.photoshop',
  pdf: 'application/pdf',
  ai: 'application/postscript',
  eps: 'application/postscript',
};

export const extensionOf = (name: string) => (name.includes('.') ? name.split('.').pop()!.toLowerCase() : '');
