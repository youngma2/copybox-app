/**
 * 명함 인쇄 파일을 내보내기 전 마지막 검사 — 만든 PDF를 다시 열어 실제로 찍힐 잉크를 잽니다.
 * 잘못 나가면 인쇄 사고라(영민님 12-26 1순위), 어긋나면 파일을 내보내지 않습니다.
 *  1. 네 잉크 합이 한도 이하 (면·선 색과 로고의 모든 점)  2. 모든 색이 CMYK
 *  3. 검정은 먹 하나, 또는 먹 + C 10~20%  4. 진한 먹은 넓은 면에만, 넓은 네모 면은 반드시 진한 먹  5. 글자는 외곽선
 */
import { PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { PROOF_PRINT_SPEC, WIDE_BLACK_MM } from '../config/ai-proof';

type Matrix = [number, number, number, number, number, number];
type Ink = [number, number, number, number];

const PT = 72 / 25.4;
const times = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3],
  m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3],
  m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5],
];

/** 면 하나의 색이 검정 규칙에 맞는지. short: 짧은 쪽(mm), box: 바탕·띠로 그린 네모 */
function blackProblem([c, m, y, k]: Ink, short: number, box: boolean): string | null {
  if (k < 0.999) return null;
  if (m > 0.001 || y > 0.001) return '검정에 다른 색이 섞임';
  if (c > 0.001) {
    if (c < 0.0999 || c > 0.2001) return '진한 먹의 C가 10~20%가 아님';
    // 물결 같은 모양은 칸보다 조금 작게 그려지므로 여유를 둡니다.
    return short >= WIDE_BLACK_MM * 0.7 ? null : '작은 글자·선에 진한 먹';
  }
  return box && short >= WIDE_BLACK_MM - 0.01 ? '넓은 검정이 먹 하나' : null;
}

function readPage(text: string, limit: number, problems: Set<string>) {
  let matrix: Matrix = [1, 0, 0, 1, 0, 0];
  let fill: Ink = [0, 0, 0, 1];
  const saved: { matrix: Matrix; fill: Ink }[] = [];
  let stack: number[] = [];
  let xs: number[] = [];
  let ys: number[] = [];
  let curved = false;
  const inks = (): Ink => stack.slice(-4) as Ink;
  const measure = (ink: Ink) => {
    if (ink.reduce((sum, value) => sum + value, 0) * 100 > limit + 0.1) problems.add('잉크 총량이 한도를 넘음');
  };
  const points = () => {
    for (let at = 0; at + 1 < stack.length; at += 2) {
      xs.push(stack[at] * matrix[0] + stack[at + 1] * matrix[2] + matrix[4]);
      ys.push(stack[at] * matrix[1] + stack[at + 1] * matrix[3] + matrix[5]);
    }
  };
  for (const token of text.split(/\s+/)) {
    if (token === '') continue;
    const value = Number(token);
    if (!Number.isNaN(value)) { stack.push(value); continue; }
    switch (token) {
      case 'q': saved.push({ matrix, fill }); break;
      case 'Q': { const last = saved.pop(); if (last) ({ matrix, fill } = last); break; }
      case 'cm': matrix = times(stack.slice(-6) as Matrix, matrix); break;
      case 'k': fill = inks(); measure(fill); break;
      case 'K': measure(inks()); break;
      case 'm': case 'l': points(); break;
      case 'c': case 'v': case 'y': points(); curved = true; break;
      case 'f': case 'F': case 'f*': case 'B': case 'B*': case 'b': case 'b*': {
        if (xs.length > 0) {
          // 글자와 그림은 위아래를 뒤집어 그리므로(matrix[3] < 0) '■' 같은 글자를 바탕으로 잘못 보지 않습니다.
          // 글자 하나하나에 점이 많아 Math.min(...xs) 대신 돌며 셉니다.
          const span = (list: number[]) => list.reduce((most, at) => Math.max(most, at), -Infinity) - list.reduce((least, at) => Math.min(least, at), Infinity);
          const problem = blackProblem(fill, Math.min(span(xs), span(ys)) / PT, !curved && xs.length <= 5 && matrix[3] > 0);
          if (problem) problems.add(problem);
        }
        xs = []; ys = []; curved = false;
        break;
      }
      case 'n': xs = []; ys = []; curved = false; break;
      case 'rg': case 'RG': case 'g': case 'G': case 'cs': case 'CS': case 'sc': case 'SC': case 'scn': case 'SCN': case 'sh': problems.add('CMYK가 아닌 색'); break;
      case 'Tj': case 'TJ': case "'": case '"': problems.add('외곽선이 아닌 글자'); break;
      default: break;
    }
    stack = [];
  }
}

/** 어긋난 점들. 비어 있으면 내보내도 됩니다 */
export async function checkCardPrint(bytes: Uint8Array): Promise<string[]> {
  const limit = PROOF_PRINT_SPEC.maxInkPercent;
  const problems = new Set<string>();
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
  const image = PDFName.of('Image');
  for (const [, object] of pdf.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream)) continue;
    const data = decodePDFRawStream(object).decode();
    if (object.dict.get(PDFName.of('Subtype')) !== image) {
      readPage(new TextDecoder('latin1').decode(data), limit, problems);
      continue;
    }
    const space = object.dict.get(PDFName.of('ColorSpace'));
    if (space === PDFName.of('DeviceGray')) continue; // 투명한 곳 표시
    if (space !== PDFName.of('DeviceCMYK')) { problems.add('CMYK가 아닌 그림'); continue; }
    const most = ((limit + 0.1) / 100) * 255;
    for (let at = 0; at < data.length; at += 4) {
      if (data[at] + data[at + 1] + data[at + 2] + data[at + 3] > most) { problems.add('그림의 잉크 총량이 한도를 넘음'); break; }
    }
  }
  return [...problems];
}
