/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  /** 카피박스 파일 Worker 주소 (Cloudflare R2 업로드·다운로드) */
  readonly VITE_FILES_API_URL?: string;
  /** 토스페이먼츠 클라이언트 키 (test_ck_·live_ck_). 비우면 문서 공개 시험용 키. 시크릿 키는 넣지 마세요 */
  readonly VITE_TOSS_CLIENT_KEY?: string;
  /** 시안 모드에서 첫 주문 할인 화면을 켜 보기 ('1') — 운영은 DB 에서 켭니다 */
  readonly VITE_FIRST_ORDER_DEMO?: string;
  /** 시안 모드에서 [문자 보내기] 화면을 켜 보기 ('1') — 진짜로 보내지 않습니다. 운영은 Worker READY_SMS 로 켭니다 */
  readonly VITE_SMS_DEMO?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
