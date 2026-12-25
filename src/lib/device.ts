/** 손가락으로 쓰는 폰·태블릿인지 — PC에서는 사진첩·카메라 버튼도 파일 고르는 창만 열어서 말을 다르게 씁니다. */
export function isTouchDevice(): boolean {
  return window.matchMedia('(hover: none) and (pointer: coarse)').matches;
}
