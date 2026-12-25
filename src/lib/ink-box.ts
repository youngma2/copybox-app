export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 이만큼 밝으면 흰 종이로 봅니다 (JPG 얼룩까지) */
const WHITE = 244;

/**
 * 여백을 뺀 그림 자리 — 바탕이 투명하면 투명한 둘레를, 흰 종이가 깔려 있으면 흰 둘레를 뺍니다. 비어 있으면 null
 * paper 를 주면 흰색 대신 그 색 바탕의 둘레를 뺍니다.
 */
export function inkBox(context: CanvasRenderingContext2D, paper?: readonly [number, number, number]): Box | null {
  const { width, height } = context.canvas;
  const { data } = context.getImageData(0, 0, width, height);
  const corners = [0, width - 1, (height - 1) * width, height * width - 1];
  const solidPaper = corners.every((index) => data[index * 4 + 3] > 250);
  const isPaper = (at: number) =>
    paper
      ? Math.max(Math.abs(data[at] - paper[0]), Math.abs(data[at + 1] - paper[1]), Math.abs(data[at + 2] - paper[2])) < 32
      : Math.min(data[at], data[at + 1], data[at + 2]) > WHITE;
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = (y * width + x) * 4;
      if (data[at + 3] < 8) continue;
      if (solidPaper && isPaper(at)) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  return right < 0 ? null : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}
