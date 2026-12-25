/** 로고 그림을 재고 견주는 도구 */

export function newCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('이 브라우저에서는 그림을 다룰 수 없어요.');
  context.imageSmoothingQuality = 'high';
  return { canvas, context };
}

/** 비교하는 칸 — 획 하나 크기. 전체 평균으로 보면 숫자 하나 바뀐 것을 놓칩니다 */
const CELL = 4;
/** 둘레의 밝고 어두운 차이를 보는 칸 */
const TILE = 8;
/** 칸의 평균이 둘레 차이의 이만큼 넘게 달라지면 모양이 바뀐 것. 또렷해지기만 하면 밝아진 곳과 어두워진 곳이 서로 지워져 작게 나옵니다 */
const CHANGED = 0.22;
/** 색은 JPG가 밝기보다 훨씬 거칠게 저장해 더 봐줍니다 */
const RECOLORED = 0.45;
/** 밝기, 빨강, 초록, 파랑 차례로 봅니다 */
const VIEWS: [number, number, number][] = [[0.299, 0.587, 0.114], [1, 0, 0], [0, 1, 0], [0, 0, 1]];
/** JPG 얼룩을 지운 정도의 차이는 봐줍니다 */
const NOISE = 24;

/** 원래 크기로 — 반씩 줄여야 브라우저마다 결과가 같습니다. 회색 위에 얹어 투명한 곳이 채워지거나 흰색이 지워진 것도 압니다 */
function shrunk(source: HTMLCanvasElement | HTMLImageElement, width: number, height: number) {
  let [w, h] = source instanceof HTMLImageElement ? [source.naturalWidth, source.naturalHeight] : [source.width, source.height];
  let from: CanvasImageSource = source;
  for (;;) {
    const last = w / 2 <= width || h / 2 <= height;
    [w, h] = last ? [width, height] : [w / 2, h / 2];
    const { canvas, context } = newCanvas(w, h);
    context.fillStyle = '#808080';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(from, 0, 0, canvas.width, canvas.height);
    if (last) return context.getImageData(0, 0, canvas.width, canvas.height).data;
    from = canvas;
  }
}

/**
 * 확대 AI가 글자·숫자나 모양을 바꿔 그렸으면 false. 원래 크기로 줄여 획 하나 크기의 칸마다 비교합니다.
 * 글자 높이가 14px쯤보다 작으면 원래 그림도 흐려 놓칠 수 있으므로, 화면에서 글자를 확인해 달라고 함께 알립니다.
 */
export function sameShape(before: HTMLCanvasElement, after: HTMLImageElement | HTMLCanvasElement): boolean {
  const { width, height } = before;
  const ratio = (after instanceof HTMLImageElement ? after.naturalWidth / after.naturalHeight : after.width / after.height) / (width / height);
  if (Math.abs(ratio - 1) > 0.03) return false;
  const [a, b] = [shrunk(before, width, height), shrunk(after, width, height)];
  const [columns, rows] = [Math.ceil(width / TILE), Math.ceil(height / TILE)];
  const line = width + 1;
  for (const [red, green, blue] of VIEWS) {
    const share = red < 1 && green < 1 && blue < 1 ? CHANGED : RECOLORED;
    const low = new Uint8Array(columns * rows).fill(255);
    const high = new Uint8Array(columns * rows);
    // 왼쪽 위부터 더한 표 — 칸의 합을 네 값으로 바로 구합니다
    const table = new Float64Array(line * (height + 1));
    for (let y = 0; y < height; y += 1) {
      let sum = 0;
      for (let x = 0; x < width; x += 1) {
        const at = (y * width + x) * 4;
        const tile = Math.floor(y / TILE) * columns + Math.floor(x / TILE);
        const value = a[at] * red + a[at + 1] * green + a[at + 2] * blue;
        low[tile] = Math.min(low[tile], value);
        high[tile] = Math.max(high[tile], value);
        sum += value - (b[at] * red + b[at + 1] * green + b[at + 2] * blue);
        table[(y + 1) * line + x + 1] = table[y * line + x + 1] + sum;
      }
    }
    const limits = low.map((_, tile) => {
      const [column, row] = [tile % columns, Math.floor(tile / columns)];
      let [min, max] = [255, 0];
      for (let r = Math.max(0, row - 1); r <= Math.min(rows - 1, row + 1); r += 1) {
        for (let c = Math.max(0, column - 1); c <= Math.min(columns - 1, column + 1); c += 1) {
          min = Math.min(min, low[r * columns + c]);
          max = Math.max(max, high[r * columns + c]);
        }
      }
      return Math.max(NOISE, (max - min) * share);
    });
    for (let y = 0; y + CELL <= height; y += 1) {
      for (let x = 0; x + CELL <= width; x += 1) {
        const sum = table[(y + CELL) * line + x + CELL] - table[y * line + x + CELL] - table[(y + CELL) * line + x] + table[y * line + x];
        const tile = Math.floor((y + CELL / 2) / TILE) * columns + Math.floor((x + CELL / 2) / TILE);
        if (Math.abs(sum) / (CELL * CELL) > limits[tile]) return false;
      }
    }
  }
  return true;
}
