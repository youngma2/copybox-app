/** 사이트와 같이 쓰는 설정 파일(src/config)이 Vite 값을 읽는 부분의 타입 */
interface ImportMeta {
  readonly env: { readonly BASE_URL: string };
}
