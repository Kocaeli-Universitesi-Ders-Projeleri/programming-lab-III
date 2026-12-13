import {expect,it} from 'vitest';
import sharp from 'sharp';
import {PDFDocument,StandardFonts} from 'pdf-lib';
import {inspectExtraction} from '../src/services/inspection.js';
import {ImageOcrExtractor} from '../src/services/extraction/extractors.js';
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
