/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  /** 카피박스 파일 Worker 주소 (Cloudflare R2 업로드·다운로드) */
  readonly VITE_FILES_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
