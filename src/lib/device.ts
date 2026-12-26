/** 손가락으로 쓰는 폰·태블릿인지 — PC에서는 사진첩·카메라 버튼도 파일 고르는 창만 열어서 말을 다르게 씁니다. */
export function isTouchDevice(): boolean {
  return window.matchMedia('(hover: none) and (pointer: coarse)').matches;
}

/** 아이폰·아이패드 — 내려받은 그림이 사진첩이 아니라 파일 앱으로 가서, 저장 방법을 다르게 씁니다. */
export function isAppleTouch(): boolean {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
}
