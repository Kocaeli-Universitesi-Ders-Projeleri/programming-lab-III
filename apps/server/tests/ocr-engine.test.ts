import {expect,it,vi} from 'vitest';
import { generateKeyPairSync } from 'node:crypto';
import { mkdtemp, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import jwt from 'jsonwebtoken';
import sharp from 'sharp';
import {PDFDocument,StandardFonts} from 'pdf-lib';
import {inspectExtraction} from '../src/services/inspection.js';
import {ImageOcrExtractor, PdfExtractor} from '../src/services/extraction/extractors.js';
import { OcrSpaceOcr } from '../src/services/extraction/ocrSpace.js';
import { CloudVisionOcr } from '../src/services/extraction/cloudVisionOcr.js';
import { LocalOcr } from '../src/services/extraction/localOcr.js';
import {inspectSignatureArea} from '../src/services/extraction/signatureArea.js';
import {env} from '../src/config/env.js';
import type {ExtractionSegment} from '@kou/shared';
async function printed(){
 return sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="320"><rect width="100%" height="100%" fill="white"/><g font-family="Arial" font-size="40" fill="black"><text x="40" y="70">Ad soyad: Sentetik Ogrenci</text><text x="40" y="150">E-posta: sentetik@example.test</text><text x="40" y="230">Telefon: +905550000001</text></g></svg>')).png().toBuffer();
}
it('real local Turkish/English OCR runs in the isolated inspection worker on synthetic image bytes',async()=>{
 const result=await inspectExtraction(await printed(),'synthetic.png','image/png');
 expect(result.recognitionMethod).toBe('OCR');expect(result.rawText).toMatch(/Sentetik/i);
 expect(result.extractorName).toBe('ImageOcrExtractor');expect(result.templateVerified).toBe(false);
 const read=result.extractedFields.filter(f=>f.confidence!=null);expect(read.length).toBeGreaterThan(0);
 expect(read.every(f=>f.confidence!>=0&&f.confidence!<=100)).toBe(true);
 expect(result.manualReviewFields).toHaveLength(4);
},60000);
it('mixed PDF preserves native text and OCRs its scanned page locally',async()=>{
 const pdf=await PDFDocument.create(),font=await pdf.embedFont(StandardFonts.Helvetica);
 pdf.addPage([600,160]).drawText('Uyruk: TR',{x:20,y:100,font,size:20});
 const image=await pdf.embedPng(await printed());pdf.addPage([600,160]).drawImage(image,{x:0,y:0,width:600,height:160});
 const result=await inspectExtraction(Buffer.from(await pdf.save()),'synthetic.pdf','application/pdf');
 expect(result.recognitionMethod).toBe('MIXED');expect(result.rawText).toMatch(/Sentetik/i);
 expect(result.fieldSources.some(s=>s.location.kind==='PDF_LINE'&&s.location.page===1)).toBe(true);
 expect(result.fieldSources.some(s=>s.location.kind==='OCR_LINE'&&s.location.page===2)).toBe(true);
},60000);
it('blank image does not invent text or fields',async()=>{
 const png=await sharp({create:{width:100,height:100,channels:3,background:'#fff'}}).png().toBuffer();
 const result=await new ImageOcrExtractor().extract(png);
 expect(result.status).toBe('EXTRACTION_UNAVAILABLE');expect(result.extractedFields.every(f=>f.extractionStatus==='MISSING')).toBe(true);
});
it('keeps PDF text fields when OCR only repeats those fields with recognition errors', async () => {
  const previous = env.OCR_SPACE_API_KEY;
  env.OCR_SPACE_API_KEY = 'synthetic-space-key';
  const recognize = vi.spyOn(OcrSpaceOcr.prototype, 'recognize').mockResolvedValue([
    { text: 'Ad soyad: Sentet ik Ogrenci', location: { kind: 'OCR_LINE', page: 1 } },
  ]);
  try {
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    pdf.addPage().drawText('Ad soyad: Sentetik Ogrenci', { x: 50, y: 700, font });
    const result = await new PdfExtractor().extract(Buffer.from(await pdf.save()));
    expect(recognize).toHaveBeenCalled();
    expect(result.recognitionMethod).toBe('TEXT_LAYER');
    expect(result.extractedFields.find(field => field.fieldName === 'name')).toMatchObject({
      rawValue: 'Sentetik Ogrenci', extractionStatus: 'EXTRACTED', sourceLocation: { kind: 'PDF_LINE' },
    });
  } finally {
    recognize.mockRestore();
    env.OCR_SPACE_API_KEY = previous;
  }
});
it('detects a blank or marked combined signature area only with a detected label and enclosing borders', async () => {
 const label = { text: 'İmza / Kaşe', x: 100, y: 70, width: 84, height: 22 };
 const lines: ExtractionSegment[] = [{ text: label.text, location: { kind: 'OCR_LINE', page: 1, pieces: [label] } }];
 const picture = (mark: string) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="300" height="190">
  <rect width="300" height="190" fill="white"/>
  <rect x="30" y="14" width="240" height="145" fill="none" stroke="black" stroke-width="3"/>
  <rect x="103" y="76" width="64" height="10" fill="black"/>${mark}</svg>`)).png().toBuffer();
 const empty = await picture('');
 const marked = await picture('<path d="M120 110 L138 130 L171 102 L184 129" fill="none" stroke="black" stroke-width="4"/>');
 await expect(inspectSignatureArea(empty, lines)).resolves.toBe('EMPTY');
 await expect(inspectSignatureArea(marked, lines)).resolves.toBe('CONTENT_PRESENT');
 await expect(inspectSignatureArea(marked, [])).resolves.toBeUndefined();
});
it('handwriting-enabled OCR maps a Vision response through the same report pipeline', async () => {
 const previous = env.GOOGLE_VISION_OCR_API_KEY;
 env.GOOGLE_VISION_OCR_API_KEY = 'synthetic-key';
 const word = (text: string, x: number, width: number) => ({
  boundingBox: { vertices: [{x,y:22},{x:x+width,y:22},{x:x+width,y:48},{x,y:48}] },
  confidence: .99, symbols: [...text].map(text => ({text})),
 });
 const result = { responses: [{ fullTextAnnotation: { pages: [{ blocks: [{ paragraphs: [
  {words: [word('Ad', 10, 22), word('soyad:', 41, 55)]}, {words: [word('Sentetik', 160, 60), word('Öğrenci', 225, 54)]},
 ] }] }] } }] };
 const fetchVision = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(result)));
 try {
  const report = await new ImageOcrExtractor().extract(await printed());
  expect(fetchVision).toHaveBeenCalledWith('https://vision.googleapis.com/v1/images:annotate', expect.objectContaining({ method: 'POST' }));
  expect(new Headers(fetchVision.mock.calls[0]?.[1]?.headers).get('x-goog-api-key')).toBe('synthetic-key');
  expect(report.handwritingEngine).toBe('GOOGLE_CLOUD_VISION');
  expect(report.extractedFields.find(field => field.fieldName==='name')).toMatchObject({ normalizedValue:'Sentetik Öğrenci', confidence:99 });
 } finally {
  fetchVision.mockRestore();
  env.GOOGLE_VISION_OCR_API_KEY = previous;
 }
});

it('reports an invalid Vision API key and falls back to local OCR', async () => {
  const previous = env.GOOGLE_VISION_OCR_API_KEY;
  env.GOOGLE_VISION_OCR_API_KEY = 'synthetic-key';
  const fetchVision = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({
    error: { message: 'Synthetic private error details', details: [{ reason: 'API_KEY_INVALID' }] },
  }, { status: 400 }));
  try {
    const report = await new ImageOcrExtractor().extract(await printed());
    expect(report.extractionErrors).toContain('Google Cloud Vision API anahtarı geçersiz. Yerel OCR denendi.');
    expect(report.extractionErrors.join(' ')).not.toContain('Synthetic private error details');
    expect(report.handwritingEngine).toBeUndefined();
    fetchVision.mockResolvedValueOnce(Response.json({ error: { details: [{ reason: 'API_KEY_INVALID' }] } }, { status: 400 }));
    const localOcr = vi.spyOn(LocalOcr.prototype, 'recognize').mockRejectedValueOnce(new Error('OCR_TIMEOUT'));
    try {
      const failedReport = await new ImageOcrExtractor().extract(await printed());
      expect(failedReport.extractionErrors).toContain('Google Cloud Vision API anahtarı geçersiz. Yerel OCR denendi.');
      expect(failedReport.extractionErrors).toContain('Yerel OCR süre sınırını aştı. Manuel inceleme gerekli.');
    } finally { localOcr.mockRestore(); }
  } finally {
    fetchVision.mockRestore();
    env.GOOGLE_VISION_OCR_API_KEY = previous;
  }
}, 60000);

it('uses OCR.space Engine 3 instead of configured Vision and keeps unscored table fields for review', async () => {
  const previousSpace = env.OCR_SPACE_API_KEY;
  const previousGoogle = env.GOOGLE_VISION_OCR_API_KEY;
  env.OCR_SPACE_API_KEY = 'synthetic-space-key';
  env.GOOGLE_VISION_OCR_API_KEY = 'synthetic-google-key';
  const fetchOcr = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({
    OCRExitCode: '1', IsErroredOnProcessing: false,
    ParsedResults: [{ FileParseExitCode: '1', ParsedText: '| Ad soyad | Sentetik Öğrenci |\n| --- | --- |\n| Telefon | +905550000001 |' }],
  }));
  try {
    const report = await new ImageOcrExtractor().extract(await sharp(await printed()).jpeg().toBuffer());
    expect(fetchOcr).toHaveBeenCalledTimes(1);
    expect(fetchOcr.mock.calls[0]?.[0]).toBe('https://api.ocr.space/parse/image');
    const options = fetchOcr.mock.calls[0]?.[1];
    expect(new Headers(options?.headers).get('apikey')).toBe('synthetic-space-key');
    const body = options?.body as FormData;
    expect(body.get('OCREngine')).toBe('3');
    expect((body.get('file') as File).size).toBeLessThan(1000000);
    expect(report.handwritingEngine).toBe('OCR_SPACE');
    expect(report.extractedFields.find(field => field.fieldName === 'name')).toMatchObject({ normalizedValue: 'Sentetik Öğrenci', extractionStatus: 'LOW_CONFIDENCE', confidence: null, reviewRequired: true });
    expect(report.extractedFields.find(field => field.fieldName === 'phone')?.normalizedValue).toBe('+905550000001');

    fetchOcr.mockResolvedValueOnce(new Response(null, { status: 429 }));
    const local = vi.spyOn(LocalOcr.prototype, 'recognize').mockResolvedValueOnce([]);
    try {
      const fallback = await new ImageOcrExtractor().extract(await printed());
      expect(fallback.handwritingEngine).toBeUndefined();
      expect(fallback.extractionErrors).toContain('OCR.space ücretsiz istek sınırına ulaşıldı (HTTP 429). Yerel OCR denendi.');
      expect(fetchOcr).toHaveBeenCalledTimes(2);
    } finally { local.mockRestore(); }
  } finally {
    fetchOcr.mockRestore();
    env.OCR_SPACE_API_KEY = previousSpace;
    env.GOOGLE_VISION_OCR_API_KEY = previousGoogle;
  }
});

it('retries an OCR.space header-only scan in overlapping regions and maps the real Ek-16 labels', async () => {
  const previous = env.OCR_SPACE_API_KEY;
  env.OCR_SPACE_API_KEY = 'synthetic-space-key';
  const response = (text: string) => Response.json({ OCRExitCode: 1, IsErroredOnProcessing: false, ParsedResults: [{ FileParseExitCode: 1, ParsedText: text }] });
  const responses = [response('T.C KOCAELİ ÜNİVERSİTESİ\nSTAJ KABUL FORMU EK-16'), response('OGRENCININ | T.C. KİMLİK NO/ UYRUGU | 10000000146 / TR | BOLUMU | Yazılım Mühendisliği\nADI SOYADI | Sentetik Öğrenci\nDOĞUM TARİHİ | 8.10.2003\nE-POSTA ADRESİ /TELEFON NO | student@example.test 555 000 00 01'), response('| STAJ YAPILAN YERİN | Adı | Sentetik İşletme |\n| E-Posta Adresi | company@example.test | Yurtdışı Stajı mı? (E/H) | H |\n| İŞVEREN VEYA YETKİLİNİN | Adı Soyadı | Sentetik Yetkili |')];
  let active = 0, maxActive = 0;
  const fetchOcr = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
    active++; maxActive = Math.max(active, maxActive);
    await new Promise(resolve => setTimeout(resolve, 40));
    active--;
    return responses.shift()!;
  });
  try {
    const image = await sharp({ create: { width: 1200, height: 1600, channels: 3, background: '#fff' } }).jpeg().toBuffer();
    const result = await new ImageOcrExtractor().extract(image);
    expect(fetchOcr).toHaveBeenCalledTimes(3);
    expect(maxActive).toBe(1);
    const dimensions = await Promise.all(fetchOcr.mock.calls.map(async ([, options]) => sharp(Buffer.from(await ((options?.body as FormData).get('file') as File).arrayBuffer())).metadata()));
    expect(dimensions.map(item => item.height)).toEqual([1600, 782, 917]);
    expect(dimensions.slice(1).map(item => item.width)).toEqual([1800, 1800]);
    for (const [key, value] of Object.entries({ name: 'Sentetik Öğrenci', identityNumber: '10000000146', nationality: 'TR', department: 'Yazılım Mühendisliği', birthDate: '2003-10-08', email: 'student@example.test', phone: '555 000 00 01', companyName: 'Sentetik İşletme', companyEmail: 'company@example.test', abroad: 'false', employerName: 'Sentetik Yetkili' })) {
      expect(result.extractedFields.find(field => field.fieldName === key), key).toMatchObject({ normalizedValue: value, confidence: null, extractionStatus: 'LOW_CONFIDENCE' });
    }
    expect(result.extractionErrors.some(error => error.includes('alan okundu ve manuel doğrulama gerekiyor'))).toBe(true);
    expect(result.extractionErrors).not.toContain('Metin okundu; güvenilir etiket/değer eşlemesi bulunamadı.');
    responses.push(response('STAJ KABUL FORMU EK-16'), response('| ADI SOYADI | Sentetik Öğrenci |'), new Response(null, { status: 429 }));
    const partial = await new ImageOcrExtractor().extract(image);
    expect(partial.handwritingEngine).toBe('OCR_SPACE');
    expect(partial.extractedFields.find(field => field.fieldName === 'name')?.normalizedValue).toBe('Sentetik Öğrenci');
    expect(partial.extractionErrors.some(error => error.includes('HTTP 429') && error.includes('okunabilen bölümleri korundu'))).toBe(true);

    responses.push(response('STAJ KABUL FORMU EK-16'), response('ÖĞRENCİNİN'), response('STAJ YAPILAN YERİN'), response('ADI SOYADI\tSentetik Öğrenci'));
    const alternate = await new ImageOcrExtractor().extract(image);
    expect(alternate.extractedFields.find(field => field.fieldName === 'name')?.normalizedValue).toBe('Sentetik Öğrenci');
    expect((fetchOcr.mock.calls.at(-1)?.[1]?.body as FormData).get('OCREngine')).toBe('2');
    expect(alternate.extractionErrors).toContain('Okunan alanlar OCR.space Engine 2 sonucundan alındı.');

    responses.push(response('STAJ KABUL FORMU EK-16'), response('ÖĞRENCİNİN'), response('STAJ YAPILAN YERİN'), response('STAJ KABUL FORMU'));
    const local = vi.spyOn(LocalOcr.prototype, 'recognize').mockResolvedValueOnce([{ text: 'Ad soyad: Sentetik Öğrenci', confidence: 99, location: { kind: 'OCR_LINE', page: 1 } }]);
    try {
      const fallback = await new ImageOcrExtractor().extract(image);
      expect(local).toHaveBeenCalledOnce();
      expect(fallback.handwritingEngine).toBeUndefined();
      expect(fallback.extractedFields.find(field => field.fieldName === 'name')?.normalizedValue).toBe('Sentetik Öğrenci');
    } finally { local.mockRestore(); }
  } finally {
    fetchOcr.mockRestore();
    env.OCR_SPACE_API_KEY = previous;
  }
});

it('authenticates with a service account and reuses its OAuth token across pages', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'kou-vision-'));
  const credentialsPath = join(directory, 'service-account.json');
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const email = 'ocr@example.iam.gserviceaccount.com';
  const tokenUrl = 'https://oauth2.googleapis.com/token';
  const previousCredentials = env.GOOGLE_APPLICATION_CREDENTIALS;
  const previousJson = env.GOOGLE_VISION_CREDENTIALS_JSON;
  const previousApiKey = env.GOOGLE_VISION_OCR_API_KEY;
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, options) => {
    if (url === tokenUrl) {
      const body = options?.body as URLSearchParams;
      expect(body.get('grant_type')).toBe('urn:ietf:params:oauth:grant-type:jwt-bearer');
      const assertion = jwt.verify(body.get('assertion')!, publicKey, {
        algorithms: ['RS256'], audience: tokenUrl, issuer: email,
      });
      expect(assertion).toMatchObject({ scope: 'https://www.googleapis.com/auth/cloud-vision' });
      return Response.json({ access_token: 'synthetic-token', expires_in: 3600 });
    }

    expect(url).toBe('https://vision.googleapis.com/v1/images:annotate');
    const headers = new Headers(options?.headers);
    expect(headers.get('Authorization')).toBe('Bearer synthetic-token');
    expect(headers.has('x-goog-api-key')).toBe(false);
    return Response.json({ responses: [{}] });
  });

  try {
    const credentialsJson = JSON.stringify({
      type: 'service_account',
      client_email: email,
      private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
    });
    await writeFile(credentialsPath, credentialsJson);
    env.GOOGLE_APPLICATION_CREDENTIALS = credentialsPath;
    env.GOOGLE_VISION_OCR_API_KEY = 'synthetic-key';
    const vision = new CloudVisionOcr();
    const image = await printed();
    expect(vision.configured).toBe(true);
    await expect(vision.recognize(image, 1)).resolves.toEqual([]);
    await expect(vision.recognize(image, 2)).resolves.toEqual([]);
    expect(fetchMock.mock.calls.filter(([url]) => url === tokenUrl)).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[0]?.[1]?.signal).not.toBe(fetchMock.mock.calls[1]?.[1]?.signal);

    env.GOOGLE_APPLICATION_CREDENTIALS = join(directory, 'missing.json');
    env.GOOGLE_VISION_CREDENTIALS_JSON = credentialsJson;
    await expect(new CloudVisionOcr().recognize(image, 1)).resolves.toEqual([]);
    expect(fetchMock.mock.calls.filter(([url]) => url === tokenUrl)).toHaveLength(2);

    env.GOOGLE_VISION_CREDENTIALS_JSON = '';
    fetchMock.mockResolvedValueOnce(Response.json({ responses: [{}] }));
    await expect(new CloudVisionOcr().recognize(image, 1)).resolves.toEqual([]);
    const fallbackHeaders = new Headers(fetchMock.mock.calls.at(-1)?.[1]?.headers);
    expect(fallbackHeaders.get('x-goog-api-key')).toBe('synthetic-key');
    expect(fallbackHeaders.has('Authorization')).toBe(false);

    env.GOOGLE_VISION_CREDENTIALS_JSON = credentialsJson;
    fetchMock.mockRejectedValueOnce(new DOMException('timeout', 'TimeoutError'));
    await expect(new CloudVisionOcr().recognize(image, 1)).rejects.toThrow('erişim belirteci alınırken');

    env.GOOGLE_VISION_CREDENTIALS_JSON = '';
    fetchMock.mockRejectedValueOnce(new DOMException('timeout', 'TimeoutError'));
    await expect(new CloudVisionOcr().recognize(image, 1)).rejects.toThrow('görsel analizi zaman aşımına');
  } finally {
    fetchMock.mockRestore();
    env.GOOGLE_APPLICATION_CREDENTIALS = previousCredentials;
    env.GOOGLE_VISION_CREDENTIALS_JSON = previousJson;
    env.GOOGLE_VISION_OCR_API_KEY = previousApiKey;
    await unlink(credentialsPath);
    await rmdir(directory);
  }
});
