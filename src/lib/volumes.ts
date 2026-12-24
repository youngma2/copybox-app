/**
 * 여러 권으로 나눌 때 어디서 나누는지 — 본문 쪽수(파일을 올린 순서대로 합쳐 센 쪽) 기준입니다.
 * 주문에는 마지막 권을 뺀 각 권의 끝쪽(volumeEnds)만 남깁니다. 표지는 1권에 들어갑니다.
 * 제본비는 어디서 나눠도 권수로만 정해지므로(고르게 나눈 금액) 여기서는 금액을 계산하지 않습니다.
 */
import { BINDING_BOOK_MAX, coverSheets, sheetsOf, type BindingOption, type Book } from '../config/pricing';

export interface SplitOptions {
  /** 한 권 최대를 넘어도 나누지 않고 [한 권으로 만들기] */
  singleVolume: boolean;
  /** 손님이 고친 권마다 끝쪽 (마지막 권 제외) — null 이면 고르게 나눔 */
  volumeEnds: number[] | null;
  /** 어디서 나눌지 자유 메모 */
  volumeNote: string;
}

export const DEFAULT_SPLIT: SplitOptions = { singleVolume: false, volumeEnds: null, volumeNote: '' };

export interface VolumeRange {
  from: number;
  to: number;
  /** 종이 장수 (1권은 표지 포함) */
  sheets: number;
  /** 양면인데 마지막 장의 뒷면이 비는지 (맨 끝 권은 원래 끝이라 빼고) */
  blankBack: boolean;
}

/** 고르게 나눈 끝쪽 — 한 권 장수(sheetsPerVolume)만큼씩 앞 권부터 채웁니다. */
export function evenVolumeEnds(book: Book, volumes: number, sheetsPerVolume: number): number[] {
  const perSheet = book.sides === 'double' ? 2 : 1;
  return Array.from({ length: volumes - 1 }, (_, index) => ((index + 1) * sheetsPerVolume - coverSheets(book)) * perSheet);
}

export function volumeRanges(book: Book, ends: number[]): VolumeRange[] {
  return [...ends, book.pages].map((to, index, all) => {
    const from = index === 0 ? 1 : all[index - 1] + 1;
    const pages = to - from + 1;
    return {
      from,
      to,
      sheets: sheetsOf(pages, book.sides) + (index === 0 ? coverSheets(book) : 0),
      blankBack: book.sides === 'double' && index < all.length - 1 && pages % 2 !== 0,
    };
  });
}

/** 이대로는 만들 수 없는 나눔이면 이유 한 줄, 괜찮으면 null */
export function volumeError(ranges: VolumeRange[], binding: BindingOption): string | null {
  const last = ranges[ranges.length - 1].to;
  for (const [index, range] of ranges.entries()) {
    const name = `${index + 1}권`;
    if (index < ranges.length - 1) {
      if (range.to < range.from) return `${name}이 끝나는 쪽을 ${range.from}쪽부터 ${last - 1}쪽 사이로 적어 주세요.`;
      if (range.to >= last) return `전체가 ${last}쪽이에요. ${name}은 ${last - 1}쪽보다 앞에서 끝나야 뒤에 묶을 쪽이 남아요.`;
    }
    if (range.sheets > binding.ringMax) {
      return `${name}이 ${range.sheets}장이라 ${binding.label}에 들어가지 않아요. 한 권에 ${binding.ringMax}장까지 되게 나눠 주세요.`;
    }
  }
  return null;
}

/** 만들 수는 있지만 알려 둘 점 — 두꺼운 권, 뒷면이 비는 권 */
export function volumeTips(ranges: VolumeRange[]): string[] {
  return ranges.flatMap((range, index) => [
    ...(range.sheets > BINDING_BOOK_MAX
      ? [`${index + 1}권이 ${range.sheets}장이라 두껍고 무거워요. ${BINDING_BOOK_MAX}장까지가 넘기기 편해요.`]
      : []),
    ...(range.blankBack
      ? [`${index + 1}권 마지막 장은 뒷면이 비어요. ${range.to + 1}쪽에서 끝내면 비지 않아요.`]
      : []),
  ]);
}

/** "1권 1~162쪽 / 2권 163~400쪽" */
export function volumeRangesText(book: Book, ends: number[]): string {
  return volumeRanges(book, ends)
    .map((range, index) => `${index + 1}권 ${range.from}~${range.to}쪽`)
    .join(' / ');
}

export function asVolumeEnds(value: unknown): number[] | null {
  return Array.isArray(value) && value.length > 0 && value.every((item) => Number.isInteger(item)) ? (value as number[]) : null;
}

/** 나눌 곳 메모는 요청사항 맨 앞에 붙여 남깁니다 (요청사항과 함께 보이고, 함께 파기됩니다). */
export function withVolumeNote(request: string, note: string): string {
  return [note.trim() && `나눌 곳 메모: ${note.trim()}`, request.trim()].filter(Boolean).join(' · ');
}
