import sharp from 'sharp';
import { z } from 'zod';
import type { ExtractionSegment } from '@kou/shared';
import { env } from '../../config/env.js';

const responseSchema = z.object({
  OCRExitCode: z.union([z.number(), z.string()]),
  IsErroredOnProcessing: z.boolean(),
  ParsedResults: z.array(z.object({
    FileParseExitCode: z.union([z.number(), z.string()]),
    ParsedText: z.string().max(500000).nullable().optional(),
  })).max(1).nullable().optional(),
});

class OcrSpaceError extends Error {}

export class OcrSpaceOcr {
  readonly engine = 'OCR_SPACE' as const;
  private readonly deadline = Date.now() + 45000;

  get configured() { return Boolean(env.OCR_SPACE_API_KEY); }

  failureMessage(error: unknown): string {
    if (error instanceof OcrSpaceError) return error.message;
    if (error instanceof Error && ['TimeoutError', 'AbortError'].includes(error.name)) return 'OCR.space bağlantısı zaman aşımına uğradı.';
    return 'OCR.space bağlantısı veya belge analizi başarısız oldu.';
  }

  async recognize(bytes: Buffer, page: number): Promise<ExtractionSegment[]> {
    // Keep uploads within the free plan's 1 MB limit without changing the original document.
    const prepared = sharp(bytes, { limitInputPixels: 16000000, failOn: 'warning' })
      .rotate().flatten({ background: '#fff' }).resize({ width: 2400, height: 3200, fit: 'inside', withoutEnlargement: true });
    let image = await prepared.clone().jpeg({ quality: 78 }).toBuffer();
    if (image.length > 950000) image = await prepared.clone().jpeg({ quality: 50 }).toBuffer();
    if (image.length > 950000) image = await prepared.resize({ width: 1600, height: 2200, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 45 }).toBuffer();
    if (image.length > 950000) throw new OcrSpaceError('Belge OCR.space ücretsiz dosya boyutu sınırına sığmadı.');

    const remaining = this.deadline - Date.now();
    if (remaining <= 0) throw new OcrSpaceError('OCR.space toplam analiz süre sınırını aştı.');

    const body = new FormData();
    body.append('file', new Blob([new Uint8Array(image)], { type: 'image/jpeg' }), 'document.jpg');
    body.append('OCREngine', '3');
    body.append('language', 'auto');
    body.append('isTable', 'true');
    body.append('isOverlayRequired', 'false');
    const response = await fetch('https://api.ocr.space/parse/image', {
      method: 'POST', headers: { apikey: env.OCR_SPACE_API_KEY }, body,
      redirect: 'error', signal: AbortSignal.timeout(remaining),
    });
    if (response.status === 401 || response.status === 403) throw new OcrSpaceError('OCR.space API anahtarı veya erişim yetkisi geçersiz.');
    if (response.status === 429) throw new OcrSpaceError('OCR.space ücretsiz istek kotası aşıldı.');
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
      if (text.startsWith('|') && text.endsWith('|')) {
        const cells = text.slice(1, -1).split('|').map(cell => cell.trim());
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
