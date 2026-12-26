/** 운영 서버 주소 (설정·규칙층) — 다른 파일을 불러오지 않습니다. 결제처럼 저장소보다 먼저 읽히는 코드도 쓰기 때문입니다. */
export const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
export const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();
export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
