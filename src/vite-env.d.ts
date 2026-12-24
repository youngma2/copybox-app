/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  /** 카피박스 파일 Worker 주소 (Cloudflare R2 업로드·다운로드) */
  readonly VITE_FILES_API_URL?: string;
  /** 시안 모드에서 첫 주문 할인 화면을 켜 보기 ('1') — 운영은 DB 에서 켭니다 */
  readonly VITE_FIRST_ORDER_DEMO?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
