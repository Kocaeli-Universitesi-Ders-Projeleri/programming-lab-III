import {afterEach,expect,it,vi} from 'vitest';
vi.mock('../src/services/extraction/localOcr.js',()=>({OCR_MAX_PAGES:3,LocalOcr:class {recognize=recognize;close=close;}}));
import {PdfExtractor} from '../src/services/extraction/extractors.js';
import {PDFDocument} from 'pdf-lib';
const {recognize,close}=vi.hoisted(()=>({recognize:vi.fn(async()=>[]),close:vi.fn(async()=>{})}));
afterEach(()=>vi.clearAllMocks());
it('OCR only processes three scanned pages and reports remaining page; no invented page text',async()=>{
 const pdf=await PDFDocument.create();for(let i=0;i<4;i++)pdf.addPage([100,100]);
 const result=await new PdfExtractor().extract(Buffer.from(await pdf.save()));
 expect(recognize).toHaveBeenCalledTimes(3);expect(close).toHaveBeenCalledOnce();
 expect(result.extractionErrors.some(e=>e.includes('Sayfa 4')&&e.includes('sınırı'))).toBe(true);
 expect(result.status).toBe('EXTRACTION_UNAVAILABLE');
});
it('OCR failure is exposed as manual review and engine is closed',async()=>{
 recognize.mockRejectedValueOnce(new Error('synthetic engine error'));
 const pdf=await PDFDocument.create();pdf.addPage([100,100]);
 const result=await new PdfExtractor().extract(Buffer.from(await pdf.save()));
 expect(result.extractionErrors.some(e=>e.includes('Sayfa 1')&&e.includes('tamamlanamadı'))).toBe(true);
 expect(result.rawText).toBe('');expect(close).toHaveBeenCalledOnce();
});
