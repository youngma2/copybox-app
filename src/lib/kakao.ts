import { STORE } from '../config/store';

/** 카톡 문의를 받는 요일·시간 한 줄 — days: 0 일요일 … 6 토요일, 시각은 한국 시간 'HH:MM' (close 가 되면 닫힘) */
export interface KakaoHours {
  days: number[];
  open: string;
  close: string;
}

/** 지금 카톡 문의를 받는 시간인지. 손님 기기의 시간대와 상관없이 한국 시간으로 봅니다. */
export function isKakaoOpen(
  now: Date = new Date(),
  hours: KakaoHours[] | null = STORE.kakaoHours,
  closedDates: string[] = STORE.kakaoClosedDates,
): boolean {
  if (!hours) return false;
  const seoul = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  const [date, time] = [seoul.toISOString().slice(0, 10), seoul.toISOString().slice(11, 16)];
  if (closedDates.includes(date)) return false;
  return hours.some((row) => row.days.includes(seoul.getUTCDay()) && row.open <= time && time < row.close);
}
