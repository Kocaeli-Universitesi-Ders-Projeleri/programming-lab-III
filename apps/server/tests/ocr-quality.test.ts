import {expect,it} from 'vitest';
import {canUseExtractedField} from '@kou/shared';
import {mapFields,extractionResult} from '../src/services/extraction/fieldMapping.js';
import {segmentsFromTsv} from '../src/services/extraction/localOcr.js';
import {DocumentComparisonService} from '../src/services/DocumentComparisonService.js';
function ocr(text:string,confidence=98){return {text,confidence,location:{kind:'OCR_LINE' as const,page:2,x:10,y:20}};}
const field=(text:string,confidence=98,key='identityNumber')=>mapFields([ocr(text,confidence)]).find(f=>f.fieldName===key)!;
it('critical identifiers require 95; lower confidence is visible but cannot prefill',()=>{
 const low=field('TC kimlik no: 10000000146',94);
 expect(low).toMatchObject({extractionStatus:'LOW_CONFIDENCE',confidence:94,normalizedValue:'10000000146',reviewRequired:true});
 expect(canUseExtractedField(low)).toBe(false);expect(canUseExtractedField(field('TC kimlik no: 10000000146',95))).toBe(true);
});
it('unscored OCR and forged high-status low-confidence fields cannot prefill',()=>{
 const result=mapFields([{text:'Ad soyad: Sentetik Öğrenci',location:{kind:'OCR_LINE',page:1}}]).find(f=>f.fieldName==='name')!;
 expect(result.extractionStatus).toBe('LOW_CONFIDENCE');expect(canUseExtractedField({...result,extractionStatus:'EXTRACTED',reviewRequired:false,confidence:null})).toBe(false);
 expect(canUseExtractedField({...result,extractionStatus:'EXTRACTED',reviewRequired:false,confidence:NaN})).toBe(false);
});
it('native text gets no fabricated OCR confidence; text threshold is 85',()=>{
 const native=mapFields([{text:'Ad soyad: Sentetik Öğrenci',location:{kind:'DOC_TEXT'}}]).find(f=>f.fieldName==='name')!;
 expect(native.confidence).toBeNull();expect(canUseExtractedField(native)).toBe(true);
 expect(field('Ad soyad: Sentetik Öğrenci',84,'name').extractionStatus).toBe('LOW_CONFIDENCE');
});
it('adres bileşenleri OCR satırının güvenini ve kaynak bilgisini korur', () => {
 const line = 'İkametgah adresi\tÖrnek Mh.\tTest Sk.\tNo:8/A\tD:2\tİzmit/Kocaeli\tSağlık yardım statüsü\t2';
 const result = mapFields([ocr(line, 98)]);
 const value = (key: string) => result.find(f => f.fieldName === key)!;
 expect(value('address').normalizedValue).toBe('Örnek Mh. Test Sk. No:8/A D:2 İzmit/Kocaeli');
 expect(value('buildingNumber')).toMatchObject({ normalizedValue: '8/A', extractionStatus: 'EXTRACTED', confidence: 98, sourceLocation: { kind: 'OCR_LINE', page: 2 } });
 expect(value('apartmentNumber').normalizedValue).toBe('2');
 expect(value('district').normalizedValue).toBe('İzmit');
 expect(value('city').normalizedValue).toBe('Kocaeli');
 expect(value('healthStatus').normalizedValue).toBe('2');
 const low = mapFields([ocr(line, 80)]).find(f => f.fieldName === 'neighborhood')!;
 expect(low).toMatchObject({ extractionStatus: 'LOW_CONFIDENCE', confidence: 80, reviewRequired: true });
 expect(canUseExtractedField(low)).toBe(false);
 const ambiguous = mapFields([ocr('İkametgah adresi: Bir Mah. Test Sk. No:1 İzmit Kocaeli'), ocr('İkametgah adresi: İki Mah. Test Sk. No:2 İzmit Kocaeli')]);
 expect(ambiguous.find(f => f.fieldName === 'neighborhood')).toMatchObject({ normalizedValue: null, extractionStatus: 'AMBIGUOUS' });
});
it.each(['TC kimlik no: 1OO00000146','E-posta: bad@','Telefon: abcdefgh','Sağlık yardımı statüsü: 9','Doğum tarihi: 31.02.2003'])('does not repair uncertain text %s',text=>{
 const invalid=mapFields([ocr(text)]).filter(f=>f.extractionStatus==='INVALID');
 expect(invalid).toHaveLength(1);expect(invalid[0]!.normalizedValue).toBeNull();expect(canUseExtractedField(invalid[0]!)).toBe(false);
});
it('duplicate conflict wins over a high OCR score and minimum score is conservative',()=>{
 const values=mapFields([ocr('Ad soyad: Bir Ad',99),ocr('Ad soyad: Başka Ad',99)]);
 expect(values.find(f=>f.fieldName==='name')!.extractionStatus).toBe('AMBIGUOUS');
 expect(mapFields([ocr('Ad soyad: Bir Ad',99),ocr('Ad soyad: Bir Ad',60)]).find(f=>f.fieldName==='name')!.extractionStatus).toBe('LOW_CONFIDENCE');
});
it('low confidence is never a document match even with a verified template and matching form/reference',()=>{
 const f=field('TC kimlik no: 10000000146',40);
 const result=new DocumentComparisonService().compare({manual:{identityNumber:'10000000146'},reference:{identityNumber:'10000000146'},extraction:{status:'PARTIAL',templateVerified:true,extractedFields:[{...f,extractionStatus:'EXTRACTED',reviewRequired:false}]}});
 const row=result.rows.find(r=>r.fieldName==='identityNumber')!;
 expect(row.sources.document).toBe('AMBIGUOUS');expect(row.issues).toContain('MANUAL_REVIEW_REQUIRED');expect(row.pairs.find(p=>p.pair==='A-B')?.status).toBe('UNAVAILABLE');
});
it('TSV preserves page, word coordinates and weakest word confidence; malformed score means zero',()=>{
 const header='level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext';
 const data=header+'\n5\t1\t1\t1\t1\t1\t10\t20\t50\t15\t98\tTelefon:\n5\t1\t1\t1\t1\t2\t70\t20\t150\t15\t82\t+905550000001';
 const segments=segmentsFromTsv(data,3);expect(segments[0]).toMatchObject({text:'Telefon: +905550000001',confidence:82,location:{page:3,kind:'OCR_LINE',x:10,y:20}});
 expect(segments[0]!.location.pieces).toHaveLength(2);
 expect(segmentsFromTsv(data.replace('\t82\t','\tNaN\t'),3)[0]!.confidence).toBe(0);
});
it('oversized OCR output fails closed and signatures/stamps always require human review',()=>{
 expect(()=>segmentsFromTsv('x'.repeat(2000001),1)).toThrow();
 const result=extractionResult('Synthetic', [ocr('Ad soyad: Sentetik Öğrenci')]);
 expect(result.templateVerified).toBe(false);expect(result.manualReviewFields).toHaveLength(4);
 expect(result.manualReviewFields!.every(f=>f.status==='MANUAL_REVIEW_REQUIRED')).toBe(true);
 expect(result.extractedFields.some(f=>/signature|stamp/i.test(f.fieldName))).toBe(false);
});
