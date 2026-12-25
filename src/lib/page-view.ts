/** 컬러 쪽을 그려서 보여 주기 — 색이 있는 곳 표시와 흑백으로 뽑은 모습 (파일은 브라우저 안에서만 읽습니다) */
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { openPdfDocument } from './pdfjs';
import { isColorPixel } from './pdf';

export interface PageMark {
  /** 그림 크기에 대한 비율 (0~1) */
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface PageView {
  ratio: number;
  color: string;
  gray: string;
  marks: PageMark[];
}

const CELL = 12;

/** 색이 있는 칸끼리 이어 네모로 묶습니다. */
function findMarks({ data, width, height }: ImageData): PageMark[] {
  const columns = Math.ceil(width / CELL);
  const lines = Math.ceil(height / CELL);
  const count = new Uint16Array(columns * lines);
  for (let at = 0, index = 0; at < data.length; at += 4, index += 1) {
    if (isColorPixel(data[at], data[at + 1], data[at + 2])) {
      count[Math.floor(Math.floor(index / width) / CELL) * columns + Math.floor((index % width) / CELL)] += 1;
    }
  }
  const marks: PageMark[] = [];
  for (let start = 0; start < count.length; start += 1) {
    if (count[start] < 2) continue;
    const queue = [start];
    count[start] = 0;
    let [left, right, top, bottom] = [columns, 0, lines, 0];
    while (queue.length) {
      const cell = queue.pop()!;
      const [x, y] = [cell % columns, Math.floor(cell / columns)];
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      // 글자 사이 빈칸도 한 덩어리로 보이게 두 칸 건너까지 잇습니다.
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          const [nx, ny] = [x + dx, y + dy];
          const next = ny * columns + nx;
          if (nx >= 0 && nx < columns && ny >= 0 && ny < lines && count[next] >= 2) {
            count[next] = 0;
            queue.push(next);
          }
        }
      }
    }
    marks.push({
      left: (left * CELL) / width,
      top: (top * CELL) / height,
      width: Math.min(1, ((right - left + 1) * CELL) / width),
      height: Math.min(1, ((bottom - top + 1) * CELL) / height),
    });
  }
  return marks;
}

/** 여러 파일을 이어 붙인 쪽 번호로 그림을 꺼냅니다. 한 번 그린 쪽은 다시 그리지 않습니다. */
export class PageViewer {
  private docs = new Map<File, Promise<PDFDocumentProxy>>();
  private views = new Map<number, Promise<PageView>>();
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly files: { raw: File; pages: number }[]) {}

  view(page: number): Promise<PageView> {
    let made = this.views.get(page);
    if (!made) {
      // 폰에서도 버티게 한 번에 한 쪽씩 그립니다.
      made = this.queue.then(() => this.draw(page));
      this.queue = made.catch(() => undefined);
      this.views.set(page, made);
    }
    return made;
  }

  close() {
    this.docs.forEach((doc) => void doc.then((opened) => opened.destroy()).catch(() => undefined));
    this.docs.clear();
  }

  private async draw(number: number): Promise<PageView> {
    let page = number;
    const file = this.files.find((item) => (page <= item.pages ? true : ((page -= item.pages), false)));
    if (!file) throw new Error('쪽을 찾지 못했어요.');
    let doc = this.docs.get(file.raw);
    if (!doc) {
      doc = file.raw.arrayBuffer().then((buffer) => openPdfDocument(new Uint8Array(buffer)));
      this.docs.set(file.raw, doc);
    }
    const source = await (await doc).getPage(page);
    const viewport = source.getViewport({ scale: 760 / source.getViewport({ scale: 1 }).width });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('그림을 그리지 못했어요.');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    await source.render({ canvasContext: context, viewport, background: '#ffffff' }).promise;
    source.cleanup();
    const image = context.getImageData(0, 0, canvas.width, canvas.height);
    const marks = findMarks(image);
    const color = canvas.toDataURL('image/jpeg', 0.85);
    const { data } = image;
    for (let at = 0; at < data.length; at += 4) {
      data[at] = data[at + 1] = data[at + 2] = (data[at] * 30 + data[at + 1] * 59 + data[at + 2] * 11) / 100;
    }
    context.putImageData(image, 0, 0);
    const view = { ratio: canvas.width / canvas.height, color, gray: canvas.toDataURL('image/jpeg', 0.85), marks };
    canvas.width = 0;
    return view;
  }
}
