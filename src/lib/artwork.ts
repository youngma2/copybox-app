/**
 * 디자인 파일(PDF · PDF로 읽히는 AI · SVG)을 손님 기기 안에서 투명 배경 PNG로 바꿉니다.
 *  - 파일은 밖으로 보내지 않습니다. 원본은 주문할 때 그림과 같이 올립니다.
 *  - 둘레 여백은 잘라 내고, 긴 쪽 2000px로 그립니다.
 *  - SVG 안의 스크립트·바깥 주소는 지우고, 그림(<img>)으로만 엽니다.
 */
import type { PDFPageProxy } from 'pdfjs-dist';
import { inkBox, type Box } from './ink-box';
import { loadPdfjs } from './pdfjs';

const OUTPUT_EDGE = 2000;
/** 여백을 찾을 때 그려 보는 크기 */
const PROBE_EDGE = 800;
const TIMEOUT_MS = 30_000;

const USE_PICTURE = '사진이나 PNG로 올려 주세요.';
const CANNOT_CONVERT = `이 파일은 여기서 그림으로 바꿀 수 없어요. ${USE_PICTURE}`;

/** 손님에게 그대로 보여 줄 수 있는 안내 */
class ArtworkError extends Error {}

/** box(원본 좌표)만 긴 쪽 edge 픽셀로 그립니다 */
type Draw = (box: Box, edge: number) => Promise<HTMLCanvasElement>;

interface Artwork {
  page: Box;
  /** 사진 한 장만 들어 있는 파일이면 그 사진의 긴 쪽 픽셀. 선으로 그린 파일은 아무리 키워도 또렷하므로 Infinity */
  pixels: number;
  draw: Draw;
  close: () => void;
}

function newCanvas(box: Box, edge: number) {
  const scale = edge / Math.max(box.width, box.height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(box.width * scale));
  canvas.height = Math.max(1, Math.round(box.height * scale));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new ArtworkError(CANNOT_CONVERT);
  return { canvas, context, scale };
}

type Pdfjs = Awaited<ReturnType<typeof loadPdfjs>>;

async function pdfPixels(pdfjs: Pdfjs, page: PDFPageProxy): Promise<number> {
  const { OPS } = pdfjs;
  const { fnArray, argsArray } = await page.getOperatorList();
  const vector = new Set<number>([OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke, OPS.shadingFill, OPS.showText]);
  const fill = new Set<number>([OPS.fill, OPS.eoFill]);
  let pixels = 0;
  let fills = 0;
  for (const [index, op] of fnArray.entries()) {
    if (vector.has(op)) return Infinity;
    // 사진 뒤에 까는 흰 종이 하나까지는 봐줍니다.
    if (fill.has(op) && (fills += 1) > 1) return Infinity;
    const args = argsArray[index];
    if (op === OPS.paintImageXObject) pixels = Math.max(pixels, args[1], args[2]);
    if (op === OPS.paintInlineImageXObject) pixels = Math.max(pixels, args[0].width, args[0].height);
  }
  return pixels || Infinity;
}

async function openPdf(file: File): Promise<Artwork> {
  const pdfjs = await loadPdfjs();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise.catch((caught) => {
    throw new ArtworkError(caught?.name === 'PasswordException' ? `비밀번호가 걸린 파일이라 열 수 없어요. ${USE_PICTURE}` : CANNOT_CONVERT);
  });
  const close = () => void doc.destroy();
  try {
    if (doc.numPages > 1) throw new ArtworkError(`${doc.numPages}쪽짜리 파일이에요. 로고만 있는 한 쪽짜리 파일이나 사진, PNG로 올려 주세요.`);
    const page = await doc.getPage(1);
    // PDF 없이 저장한 AI 파일은 로고 대신 이 안내 글만 들어 있습니다.
    const text = (await page.getTextContent()).items.map((item) => ('str' in item ? item.str : '')).join(' ');
    if (/saved\s+without\s+PDF\s+Content/i.test(text)) throw new ArtworkError(CANNOT_CONVERT);
    const { width, height } = page.getViewport({ scale: 1 });
    return {
      page: { x: 0, y: 0, width, height },
      pixels: await pdfPixels(pdfjs, page),
      close,
      async draw(box, edge) {
        const { canvas, context, scale } = newCanvas(box, edge);
        const viewport = page.getViewport({ scale, offsetX: -box.x * scale, offsetY: -box.y * scale });
        await page.render({ canvasContext: context, viewport, background: 'rgba(0,0,0,0)' }).promise;
        return canvas;
      },
    };
  } catch (caught) {
    close();
    throw caught;
  }
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const SVG_DROP = new Set(['script', 'foreignobject', 'iframe', 'object', 'embed', 'audio', 'video']);
/** 파일 안에 들어 있는 그림만 — 바깥 주소와 SVG 속 SVG는 뺍니다 */
const INSIDE = /^\s*(#|data:image\/(png|jpe?g|gif|webp)[;,])/i;

function cleanCss(css: string): string {
  return css
    .replace(/@import[^;]*(;|$)/gi, '')
    .replace(/url\(\s*(['"]?)(.*?)\1\s*\)/gi, (whole, _quote, target: string) => (INSIDE.test(target) ? whole : 'none'));
}

/** SVG에서 실행되거나 바깥을 부르는 것을 지웁니다 */
export function cleanSvg(text: string): SVGSVGElement | null {
  const root = new DOMParser().parseFromString(text, 'image/svg+xml').documentElement;
  if (root.localName !== 'svg' || root.namespaceURI !== SVG_NS || root.querySelector('parsererror')) return null;
  for (const element of [root, ...root.querySelectorAll('*')]) {
    if (SVG_DROP.has(element.localName.toLowerCase())) {
      element.remove();
      continue;
    }
    for (const { name, localName, value } of [...element.attributes]) {
      if (/^on/i.test(localName)) element.removeAttribute(name);
      else if (/^(href|src)$/i.test(localName) && !INSIDE.test(value)) element.removeAttribute(name);
      else if (/url\(/i.test(value)) element.setAttribute(name, cleanCss(value));
    }
    if (element.localName === 'style') element.textContent = cleanCss(element.textContent ?? '');
  }
  return root as unknown as SVGSVGElement;
}

async function svgPixels(svg: SVGSVGElement): Promise<number> {
  if (svg.querySelector('path, rect, circle, ellipse, line, polyline, polygon, text')) return Infinity;
  const edges = await Promise.all(
    [...svg.querySelectorAll('image')].map(async (element) => {
      const image = new Image();
      image.src = element.getAttribute('href') ?? element.getAttributeNS('http://www.w3.org/1999/xlink', 'href') ?? '';
      return image.decode().then(() => Math.max(image.naturalWidth, image.naturalHeight), () => 0);
    }),
  );
  return Math.max(0, ...edges) || Infinity;
}

async function openSvg(file: File): Promise<Artwork> {
  const svg = cleanSvg(await file.text());
  if (!svg) throw new ArtworkError(CANNOT_CONVERT);
  const view = (svg.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
  const [x, y, width, height] = view.length === 4 ? view : [0, 0, parseFloat(svg.getAttribute('width') ?? ''), parseFloat(svg.getAttribute('height') ?? '')];
  if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) throw new ArtworkError(CANNOT_CONVERT);
  svg.removeAttribute('preserveAspectRatio');
  return {
    page: { x, y, width, height },
    pixels: await svgPixels(svg),
    close: () => undefined,
    async draw(box, edge) {
      const { canvas, context } = newCanvas(box, edge);
      svg.setAttribute('viewBox', `${box.x} ${box.y} ${box.width} ${box.height}`);
      svg.setAttribute('width', String(canvas.width));
      svg.setAttribute('height', String(canvas.height));
      const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }));
      try {
        const image = new Image();
        image.src = url;
        await image.decode();
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
      } finally {
        URL.revokeObjectURL(url);
      }
      return canvas;
    },
  };
}

export interface ConvertedArtwork {
  file: File;
  /** 로고 부분의 실제 긴 쪽 픽셀 (선으로 그린 파일은 Infinity) */
  pixels: number;
}

async function convert(file: File, maxBytes: number): Promise<ConvertedArtwork> {
  // 이름이 아니라 내용으로 봅니다 — AI 파일도 대부분 안은 PDF입니다.
  const head = await file.slice(0, 1024).text();
  const artwork = head.includes('%PDF-') ? await openPdf(file) : /^\uFEFF?\s*</.test(head) ? await openSvg(file) : null;
  if (!artwork) throw new ArtworkError(CANNOT_CONVERT);
  try {
    const { page } = artwork;
    const probe = await artwork.draw(page, PROBE_EDGE);
    const ink = inkBox(probe.getContext('2d')!);
    if (!ink) throw new ArtworkError(`파일에서 그림을 찾지 못했어요. ${USE_PICTURE}`);
    // 가장자리가 깎이지 않게 한 칸씩 넉넉히
    const unit = page.width / probe.width;
    const box = { x: page.x + (ink.x - 1) * unit, y: page.y + (ink.y - 1) * unit, width: (ink.width + 2) * unit, height: (ink.height + 2) * unit };
    for (let edge = OUTPUT_EDGE; edge > 600; edge *= 0.75) {
      const canvas = await artwork.draw(box, edge);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (blob && blob.size <= maxBytes) {
        const name = file.name.replace(/\.[^.]*$/, '') || 'logo';
        return { file: new File([blob], `${name}.png`, { type: 'image/png' }), pixels: artwork.pixels };
      }
    }
    throw new ArtworkError(CANNOT_CONVERT);
  } finally {
    artwork.close();
  }
}

export async function artworkToPng(file: File, maxBytes: number): Promise<ConvertedArtwork> {
  let timer = 0;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = window.setTimeout(() => reject(new ArtworkError(`파일이 복잡해서 여는 데 너무 오래 걸려요. ${USE_PICTURE}`)), TIMEOUT_MS);
  });
  try {
    return await Promise.race([convert(file, maxBytes), timeout]);
  } catch (caught) {
    throw caught instanceof ArtworkError ? caught : new Error(CANNOT_CONVERT);
  } finally {
    window.clearTimeout(timer);
  }
}
