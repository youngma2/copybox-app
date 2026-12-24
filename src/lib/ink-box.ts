export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 이만큼 밝으면 흰 종이로 봅니다 (JPG 얼룩까지) */
const WHITE = 244;

/** 여백을 뺀 그림 자리 — 바탕이 투명하면 투명한 둘레를, 흰 종이가 깔려 있으면 흰 둘레를 뺍니다. 비어 있으면 null */
export function inkBox(context: CanvasRenderingContext2D): Box | null {
  const { width, height } = context.canvas;
  const { data } = context.getImageData(0, 0, width, height);
  const corners = [0, width - 1, (height - 1) * width, height * width - 1];
  const whitePaper = corners.every((index) => data[index * 4 + 3] > 250);
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = (y * width + x) * 4;
      if (data[at + 3] < 8) continue;
      if (whitePaper && Math.min(data[at], data[at + 1], data[at + 2]) > WHITE) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  return right < 0 ? null : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}
