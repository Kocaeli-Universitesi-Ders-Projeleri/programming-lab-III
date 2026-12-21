import sharp from 'sharp';
import type { DocumentExtractionResult, ExtractionSegment } from '@kou/shared';

type Observation = 'EMPTY' | 'CONTENT_PRESENT';
type Piece = NonNullable<ExtractionSegment['location']['pieces']>[number];
const labelKey = (text: string) => text.toLocaleLowerCase('tr-TR').normalize('NFKD').replace(/\p{M}|[^a-zı]/gu, '').replace(/ı/g, 'i');

export async function inspectSignatureArea(bytes: Buffer, segments: ExtractionSegment[], horizontalSearch = 20): Promise<Observation | undefined> {
  const labels: Piece[][] = [];
  for (const segment of segments) {
    const pieces = segment.location.pieces ?? [];
    for (let start = 0; start < pieces.length; start++) {
      if (!labelKey(pieces[start]!.text).startsWith('imza')) continue;
      for (let length = 1; length <= 3 && start + length <= pieces.length; length++) {
        const candidate = pieces.slice(start, start + length);
        if (labelKey(candidate.map(piece => piece.text).join('')) === 'imzakase') {
          labels.push(candidate);
          break;
        }
      }
    }
  }
  if (labels.length !== 1) return;
  const label = labels[0]!;
  const { data, info: { width, height } } = await sharp(bytes, { limitInputPixels: 16000000, failOn: 'warning' })
    .rotate().flatten({ background: '#fff' }).resize({ width: 2400, height: 3200, fit: 'inside', withoutEnlargement: true })
    .greyscale().raw().toBuffer({ resolveWithObject: true });
  const x1 = Math.floor(Math.min(...label.map(piece => piece.x)));
  const x2 = Math.ceil(Math.max(...label.map(piece => piece.x + piece.width)));
  const y1 = Math.floor(Math.min(...label.map(piece => piece.y)));
  const y2 = Math.ceil(Math.max(...label.map(piece => piece.y + piece.height)));
  const size = y2 - y1;
  if (size < 8 || x1 < 0 || x2 >= width || y1 < size || y2 + size >= height) return;
  const dark = (x: number, y: number) => data[y * width + x]! < 140;
  const line = (position: number, start: number, end: number, vertical: boolean) => {
    let count = 0;
    for (let offset = start; offset < end; offset++) {
      if (vertical ? dark(position, offset) : dark(offset, position)) count++;
    }
    return count >= (end - start) * 0.90;
  };
  const edge = (start: number, bound: number, direction: 1 | -1, matches: (value: number) => boolean) => {
    for (let value = start; direction === 1 ? value < bound : value > bound; value += direction) {
      if (matches(value)) return value;
    }
  };
  const vertical = (x: number) => line(x, Math.floor(y1 - size / 2), Math.ceil(y2 + size / 2), true);
  const left = edge(x1 - 3, Math.max(-1, x1 - size * horizontalSearch), -1, vertical);
  const right = edge(x2 + 3, Math.min(width, x2 + size * horizontalSearch), 1, vertical);
  if (left === undefined || right === undefined || right - left < x2 - x1 + size) return;
  const horizontal = (y: number) => line(y, left, right + 1, false);
  const top = edge(y1 - 2, Math.max(-1, y1 - size * 12), -1, horizontal);
  const bottom = edge(y2 + 2, Math.min(height, y2 + size * 12), 1, horizontal);
  if (top === undefined || bottom === undefined || bottom - top < size * 2) return;

  const inset = Math.max(3, Math.ceil(size / 5));
  let ink = 0;
  for (let y = top + inset; y < bottom - inset; y++) {
    for (let x = left + inset; x < right - inset; x++) {
      if (x >= x1 - inset && x <= x2 + inset && y >= y1 - inset && y <= y2 + inset) continue;
      if (dark(x, y) && dark(x + 1, y) && dark(x, y + 1)) ink++;
    }
  }
  return ink >= Math.max(10, size) ? 'CONTENT_PRESENT' : 'EMPTY';
}

export function reportSignatureArea(result: DocumentExtractionResult, observed?: Observation) {
  if (!observed) return;
  for (const field of result.manualReviewFields ?? []) {
    if (field.fieldName === 'employerSignature' || field.fieldName === 'employerStamp') field.observed = observed;
  }
}
