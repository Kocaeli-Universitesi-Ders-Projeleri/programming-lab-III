import { readFile } from 'node:fs/promises';
import jwt from 'jsonwebtoken';
import sharp from 'sharp';
import { z } from 'zod';
import type { ExtractionSegment } from '@kou/shared';
import { env } from '../../config/env.js';

const tokenUrl = 'https://oauth2.googleapis.com/token';
const visionScope = 'https://www.googleapis.com/auth/cloud-vision';
const serviceAccountSchema = z.object({
  type: z.literal('service_account'),
  client_email: z.email(),
  private_key: z.string().min(1),
  private_key_id: z.string().min(1).optional(),
});
const tokenSchema = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().int().positive(),
});

const vertex = z.object({ x: z.number().min(0).max(3200).default(0), y: z.number().min(0).max(3200).default(0) });
const word = z.object({
  boundingBox: z.object({ vertices: z.array(vertex).length(4) }),
  confidence: z.number().min(0).max(1).default(0),
  symbols: z.array(z.object({ text: z.string() })).max(200),
});
const responseSchema = z.object({
  responses: z.tuple([z.object({
    error: z.unknown().optional(),
    fullTextAnnotation: z.object({
      pages: z.array(z.object({ blocks: z.array(z.object({
        paragraphs: z.array(z.object({ words: z.array(word).max(3000) })).max(1000),
      })).max(1000) })).max(1),
    }).optional(),
  })]),
});
type WordBox = { text: string; x: number; y: number; width: number; height: number; confidence: number };
const midY = (word: WordBox) => word.y + word.height / 2;

class VisionOcrError extends Error {}

export function visionFailureMessage(error: unknown): string {
  if (error instanceof VisionOcrError) return error.message;
  if (error instanceof Error && ['TimeoutError', 'AbortError'].includes(error.name)) return 'Google Cloud Vision bağlantısı zaman aşımına uğradı.';
  return 'Google Cloud Vision bağlantısı veya belge analizi başarısız oldu.';
}

async function visionRequestError(response: Response): Promise<VisionOcrError> {
  const payload = await response.json().catch(() => null);
  const reasons = z.object({ error: z.object({ details: z.array(z.object({ reason: z.string().optional() })).optional() }) }).safeParse(payload);
  const codes = reasons.success ? reasons.data.error.details?.map(detail => detail.reason) ?? [] : [];
  if (codes.includes('API_KEY_INVALID')) return new VisionOcrError('Google Cloud Vision API anahtarı geçersiz.');
  if (codes.includes('SERVICE_DISABLED')) return new VisionOcrError('Google Cloud Vision API etkin değil.');
  if (codes.includes('BILLING_DISABLED')) return new VisionOcrError('Google Cloud projesinde faturalandırma etkin değil.');
  if (response.status === 401 || response.status === 403) return new VisionOcrError(`Google Cloud Vision erişimi reddedildi (HTTP ${response.status}).`);
  if (response.status === 429) return new VisionOcrError('Google Cloud Vision istek kotası aşıldı (HTTP 429).');
  return new VisionOcrError(`Google Cloud Vision isteği başarısız oldu (HTTP ${response.status}).`);
}

export class CloudVisionOcr {
  readonly engine = 'GOOGLE_CLOUD_VISION' as const;
  readonly failureMessage = visionFailureMessage;
  private accessToken?: { value: string; expiresAt: number };
  private readonly deadline = Date.now() + 45000;

  get configured() { return Boolean(env.GOOGLE_VISION_CREDENTIALS_JSON || env.GOOGLE_APPLICATION_CREDENTIALS || env.GOOGLE_VISION_OCR_API_KEY); }

  private stageSignal(timeout: number): AbortSignal {
    const remaining = this.deadline - Date.now();
    if (remaining <= 0) throw new VisionOcrError('Google Cloud Vision toplam analiz süre sınırını aştı.');
    return AbortSignal.timeout(Math.min(timeout, remaining));
  }

  private async getAccessToken(signal: AbortSignal): Promise<string | undefined> {
    if (this.accessToken && this.accessToken.expiresAt > Date.now() + 60000) return this.accessToken.value;

    let credentialsJson = env.GOOGLE_VISION_CREDENTIALS_JSON;
    if (!credentialsJson) {
      try {
        credentialsJson = await readFile(env.GOOGLE_APPLICATION_CREDENTIALS, { encoding: 'utf8', signal });
      } catch (error) {
        if (signal.aborted) throw error;
        if (env.GOOGLE_VISION_OCR_API_KEY && (error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
        throw new VisionOcrError('Google Cloud Vision servis hesabı dosyası okunamadı.');
      }
    }
    let assertion: string;
    try {
      const credentials = serviceAccountSchema.parse(JSON.parse(credentialsJson));
      assertion = jwt.sign({ scope: visionScope }, credentials.private_key, {
        algorithm: 'RS256',
        issuer: credentials.client_email,
        audience: tokenUrl,
        expiresIn: '1h',
        ...(credentials.private_key_id ? { keyid: credentials.private_key_id } : {}),
      });
    } catch {
      throw new VisionOcrError('Google Cloud Vision servis hesabı JSON bilgileri geçersiz.');
    }
    const response = await fetch(tokenUrl, {
      method: 'POST',
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
      redirect: 'error',
      signal,
    });
    if (!response.ok) throw new VisionOcrError(`Google servis hesabı kimlik doğrulaması başarısız oldu (HTTP ${response.status}).`);
    const token = tokenSchema.parse(await response.json());
    this.accessToken = { value: token.access_token, expiresAt: Date.now() + token.expires_in * 1000 };
    return this.accessToken.value;
  }

  async recognize(bytes: Buffer, page: number): Promise<ExtractionSegment[]> {
    const image = await sharp(bytes, { limitInputPixels: 16000000, failOn: 'warning' })
      .rotate().flatten({ background: '#fff' }).resize({ width: 2400, height: 3200, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 88 }).toBuffer();
    const headers = new Headers({ 'Content-Type': 'application/json' });
    let token: string | undefined;
    if (env.GOOGLE_VISION_CREDENTIALS_JSON || env.GOOGLE_APPLICATION_CREDENTIALS) {
      const signal = this.stageSignal(15000);
      try {
        token = await this.getAccessToken(signal);
      } catch (error) {
        if (signal.aborted || (error instanceof Error && error.name === 'TimeoutError')) throw new VisionOcrError('Google servis hesabı erişim belirteci alınırken bağlantı zaman aşımına uğradı.');
        throw error;
      }
    }
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    } else {
      headers.set('x-goog-api-key', env.GOOGLE_VISION_OCR_API_KEY);
    }
    const signal = this.stageSignal(30000);
    let payload: string;
    try {
      const response = await fetch('https://vision.googleapis.com/v1/images:annotate', {
        method: 'POST',
        headers,
        body: JSON.stringify({ requests: [{ image: { content: image.toString('base64') }, features: [{ type: 'DOCUMENT_TEXT_DETECTION' }] }] }),
        redirect: 'error',
        signal,
      });
      if (!response.ok) throw await visionRequestError(response);
      payload = await response.text();
    } catch (error) {
      if (signal.aborted || (error instanceof Error && error.name === 'TimeoutError')) throw new VisionOcrError('Google Cloud Vision görsel analizi zaman aşımına uğradı.');
      throw error;
    }
    if (payload.length > 4000000) throw new Error('VISION_RESPONSE_LIMIT');
    const { responses: [annotation] } = responseSchema.parse(JSON.parse(payload));
    if (annotation.error) throw new Error('VISION_ANNOTATION_FAILED');
    const words = annotation.fullTextAnnotation?.pages.flatMap(p => p.blocks.flatMap(b => b.paragraphs.flatMap(p => p.words))) ?? [];
    if (words.length > 10000) throw new Error('VISION_WORD_LIMIT');
    const boxes = words.map(({ boundingBox: { vertices }, confidence, symbols }): WordBox => {
      const xs = vertices.map(v => v.x), ys = vertices.map(v => v.y);
      const x = Math.min(...xs), y = Math.min(...ys);
      return { text: symbols.map(s => s.text).join(''), x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y, confidence: confidence * 100 };
    }).filter(w => w.text.trim() && w.width > 0 && w.height > 0);
    const rows: WordBox[][] = [];
    for (const box of boxes.sort((a, b) => midY(a) - midY(b))) {
      const last = rows.at(-1), first = last?.[0];
      if (first && Math.abs(midY(first) - midY(box)) < Math.min(first.height, box.height) / 2) last!.push(box);
      else rows.push([box]);
    }
    return rows.map(words => {
      words.sort((a, b) => a.x - b.x);
      const text = words.map((word, index) => {
        const previous = words[index - 1];
        const columnGap = previous && word.x - previous.x - previous.width > Math.max(12, word.height * 1.5);
        return (columnGap ? '\t' : previous ? ' ' : '') + word.text;
      }).join('');
      const { x, y } = words[0]!;
      return {
        text, confidence: Math.min(...words.map(w => w.confidence)),
        location: { kind: 'OCR_LINE', page, x, y, pieces: words.map(({ confidence: _confidence, ...box }) => box) },
      };
    });
  }
}
