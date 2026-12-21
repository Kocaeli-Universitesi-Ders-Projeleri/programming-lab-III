import sharp from 'sharp';
import { z } from 'zod';
import type { ExtractionSegment } from '@kou/shared';
import { env } from '../../config/env.js';
import { mapFields } from './fieldMapping.js';

const responseSchema = z.object({
  OCRExitCode: z.union([z.number(), z.string()]),
  IsErroredOnProcessing: z.boolean(),
  ParsedResults: z.array(z.object({
    FileParseExitCode: z.union([z.number(), z.string()]),
    ParsedText: z.string().max(500000).nullable().optional(),
  })).max(1).nullable().optional(),
});

class OcrSpaceError extends Error {}
class OcrSpaceRateLimitError extends OcrSpaceError {}

export class OcrSpaceOcr {
  readonly engine = 'OCR_SPACE' as const;
  readonly warnings: string[] = [];
  private readonly deadline = Date.now() + 65000;

  get configured() { return Boolean(env.OCR_SPACE_API_KEY); }

  failureMessage(error: unknown): string {
    if (error instanceof OcrSpaceError) return error.message;
    if (error instanceof Error && ['TimeoutError', 'AbortError'].includes(error.name)) return 'OCR.space bağlantısı zaman aşımına uğradı.';
    return 'OCR.space bağlantısı veya belge analizi başarısız oldu.';
  }

  async recognize(bytes: Buffer, page: number): Promise<ExtractionSegment[]> {
    // Keep uploads within the free plan's 1 MB limit without changing the original document.
    const prepared = sharp(bytes, { limitInputPixels: 16000000, failOn: 'warning' })
      .rotate().flatten({ background: '#fff' }).resize({ width: 2400, height: 3200, fit: 'inside', withoutEnlargement: true })
      .greyscale().normalise().sharpen();
    let image = await prepared.clone().jpeg({ quality: 78 }).toBuffer();
    if (image.length > 950000) image = await prepared.clone().jpeg({ quality: 50 }).toBuffer();
    if (image.length > 950000) image = await prepared.resize({ width: 1600, height: 2200, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 45 }).toBuffer();
    if (image.length > 950000) throw new OcrSpaceError('Belge OCR.space ücretsiz dosya boyutu sınırına sığmadı.');

    const fullPage = await this.requestImage(image, page);
    const fieldCount = (segments: ExtractionSegment[]) => mapFields(segments).filter(field => field.normalizedValue !== null).length;
    const fullCount = fieldCount(fullPage);
    const formHeader = /\bek\s*[-–]?\s*16\b|staj\s+kabul\s+formu/i.test(fullPage.map(segment => segment.text).join(' '));
    if (fullCount && (!formHeader || fullCount >= 8)) return fullPage;

    // A full-page response may contain only the header of a dense scanned form.
    // Overlapping crops preserve the rows near the division between the two regions.
    const { width, height } = await sharp(image).metadata();
    if (Math.max(width, height) < 800) return fullCount ? fullPage : this.retryWithEngine2(image, page, fullPage);
    const vertical = height >= width;
    const length = vertical ? height : width;
    const firstEnd = Math.ceil(length * 0.60), secondStart = Math.floor(length * 0.45);
    const knownForm = vertical && formHeader;
    const left = Math.floor(width * 0.07), right = Math.ceil(width * 0.96);
    const studentTop = Math.floor(height * 0.20), studentBottom = Math.ceil(height * 0.49);
    const companyTop = Math.floor(height * 0.43), companyBottom = Math.ceil(height * 0.77);
    const regions = knownForm
      ? [{ left, top: studentTop, width: right - left, height: studentBottom - studentTop }, { left, top: companyTop, width: right - left, height: companyBottom - companyTop }]
      : vertical
      ? [{ left: 0, top: 0, width, height: firstEnd }, { left: 0, top: secondStart, width, height: height - secondStart }]
      : [{ left: 0, top: 0, width: firstEnd, height }, { left: secondStart, top: 0, width: width - secondStart, height }];
    const recovered: ExtractionSegment[] = [];
    let cropError: unknown;
    // The free Engine 3 plan allows a single in-flight request per API key.
    for (const region of regions) {
      try {
        const crop = await sharp(image).extract(region).resize({ width: 1800, height: 1800, fit: 'inside' }).normalise().sharpen().jpeg({ quality: 82 }).toBuffer();
        recovered.push(...await this.requestImage(crop.length <= 950000 ? crop : await sharp(crop).jpeg({ quality: 45 }).toBuffer(), page));
      } catch (error) {
        cropError = error;
        if (error instanceof OcrSpaceRateLimitError || Date.now() >= this.deadline) break;
      }
    }
    const recoveredCount = fieldCount(recovered);
    if (cropError) {
      if (!recoveredCount && !fullCount) throw cropError;
      this.warnings.push(`${this.failureMessage(cropError)} Belgenin okunabilen bölümleri korundu.`);
    }
    if (fullCount || recoveredCount) return recoveredCount > fullCount ? recovered : fullPage;
    return this.retryWithEngine2(image, page, [...fullPage, ...recovered]);
  }

  private async retryWithEngine2(image: Buffer, page: number, previous: ExtractionSegment[]): Promise<ExtractionSegment[]> {
    if (Date.now() >= this.deadline) return previous;
    this.warnings.push('OCR.space Engine 3 ile alan değeri okunamadı. Engine 2 ile ikinci okuma denendi.');
    try {
      const result = await this.requestImage(image, page, '2');
      if (mapFields(result).some(field => field.normalizedValue !== null)) {
        this.warnings.push('Okunan alanlar OCR.space Engine 2 sonucundan alındı.');
        return result;
      }
      return result.map(segment => segment.text).join('').length > previous.map(segment => segment.text).join('').length ? result : previous;
    } catch (error) {
      this.warnings.push(this.failureMessage(error));
      return previous;
    }
  }

  private async requestImage(image: Buffer, page: number, engine: '2' | '3' = '3'): Promise<ExtractionSegment[]> {
    if (image.length > 950000) throw new OcrSpaceError('Belge OCR.space ücretsiz dosya boyutu sınırına sığmadı.');
    const remaining = this.deadline - Date.now();
    if (remaining <= 0) throw new OcrSpaceError('OCR.space toplam analiz süre sınırını aştı.');

    const body = new FormData();
    body.append('file', new Blob([new Uint8Array(image)], { type: 'image/jpeg' }), 'document.jpg');
    body.append('OCREngine', engine);
    body.append('language', 'auto');
    if (engine === '2') body.append('scale', 'true');
    body.append('isTable', 'true');
    body.append('isOverlayRequired', 'false');
    const response = await fetch('https://api.ocr.space/parse/image', {
      method: 'POST', headers: { apikey: env.OCR_SPACE_API_KEY }, body,
      redirect: 'error', signal: AbortSignal.timeout(Math.min(35000, remaining)),
    });
    if (response.status === 401 || response.status === 403) throw new OcrSpaceError('OCR.space API anahtarı veya erişim yetkisi geçersiz.');
    if (response.status === 429) throw new OcrSpaceRateLimitError('OCR.space ücretsiz istek sınırına ulaşıldı (HTTP 429).');
    if (!response.ok) throw new OcrSpaceError(`OCR.space isteği başarısız oldu (HTTP ${response.status}).`);
    const payload = await response.text();
    if (payload.length > 2000000) throw new OcrSpaceError('OCR.space yanıt boyutu sınırı aşıldı.');
    const result = responseSchema.parse(JSON.parse(payload));
    const parsed = result.ParsedResults?.[0];
    if (Number(parsed?.FileParseExitCode) === -20) throw new OcrSpaceError('OCR.space görsel analizi zaman aşımına uğradı.');
    if (result.IsErroredOnProcessing || Number(result.OCRExitCode) !== 1 || Number(parsed?.FileParseExitCode) !== 1) throw new OcrSpaceError('OCR.space belgeyi işleyemedi. API anahtarını ve ücretsiz kotayı kontrol edin.');

    const lines = (parsed?.ParsedText ?? '').split(/\r?\n/).map(line => {
      const text = line.trim();
      // Engine 3 returns tables as Markdown. Preserve cell boundaries for the existing field mapper.
      if (text.includes('|')) {
        const cells = text.replace(/^\||\|$/g, '').split('|').map(cell => cell.trim());
        if (cells.every(cell => /^:?-{3,}:?$/.test(cell))) return '';
        return cells.join('\t');
      }
      return text;
    }).filter(line => line.trim());
    if (lines.length > 10000 || lines.some(line => line.length > 10000)) throw new OcrSpaceError('OCR.space metin sınırı aşıldı.');
    // OCR.space does not provide calibrated word confidence. Leave it absent for manual review.
    return lines.map(text => ({ text, location: { kind: 'OCR_LINE', page } }));
  }
}
