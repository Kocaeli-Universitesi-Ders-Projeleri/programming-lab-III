import { afterEach, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { ExtractionResultView } from './ExtractionView';
import type { DocumentExtractionResponse } from '@kou/shared';
afterEach(cleanup);
it('belirsiz sonuçları başarı gibi göstermez, HTML metnini escape eder ve kimliği maskeler', () => {
  const result: DocumentExtractionResponse = { status: 'PARTIAL', recognitionMethod: 'TEXT_LAYER', extractorName: 'DocxExtractor', extractorVersion: '1', templateVersion: 'unverified', templateVerified: false, rawText: '', extractionErrors: [], fieldSources: [], extractedFields: [
    { fieldName: 'name', rawValue: '<img src=x onerror=alert(1)>', normalizedValue: '<img src=x onerror=alert(1)>', sourceLocation: null, extractionStatus: 'EXTRACTED' },
    { fieldName: 'identityNumber', rawValue: '10000000001', normalizedValue: '10000000001', sourceLocation: null, extractionStatus: 'EXTRACTED' },
    { fieldName: 'phone', rawValue: '', normalizedValue: null, sourceLocation: null, extractionStatus: 'AMBIGUOUS' },
  ] };
  render(<ExtractionResultView result={result}/>);
  expect(screen.getByText('Okuma yöntemi · Word belge metni')).toBeDefined();
  expect(screen.queryByRole('columnheader', { name: 'OCR güveni' })).toBeNull();
  expect(screen.queryByText('Ölçülmedi')).toBeNull();
  expect(screen.getByText('Kısmi okuma — manuel inceleme gerekli')).toBeDefined();
  expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeDefined(); expect(document.querySelector('img')).toBeNull();
  expect(screen.queryByText('10000000001')).toBeNull(); expect(screen.getByText('•••••••0001')).toBeDefined();
  expect(screen.getByText('Belirsiz / çelişen değerler')).toBeDefined();
});

it('Vision OCR yöntemini ve düşük güven puanını gösterir',()=>{
 const result:DocumentExtractionResponse={status:'PARTIAL',recognitionMethod:'OCR',handwritingEngine:'GOOGLE_CLOUD_VISION',extractorName:'ImageOcrExtractor',extractorVersion:'1.2.0',templateVersion:'unverified',templateVerified:false,rawText:'',extractionErrors:[],fieldSources:[],extractedFields:[{fieldName:'name',rawValue:'Sentetik',normalizedValue:'Sentetik',confidence:60,reviewRequired:true,extractionStatus:'LOW_CONFIDENCE',sourceLocation:{kind:'OCR_LINE',page:2}}]};
 render(<ExtractionResultView result={result}/>);
 expect(screen.getByText('Okuma yöntemi · Google Cloud Vision OCR')).toBeDefined();
 expect(screen.getByRole('columnheader', { name: 'OCR güveni' })).toBeDefined();
 expect(screen.getByText('Düşük OCR güveni — manuel inceleme gerekli')).toBeDefined();expect(screen.getByText('60.0 / 100')).toBeDefined();
 expect(screen.getByText(/İmza, kaşe ve onay alanlarını orijinal belge üzerinden kontrol edin/)).toBeDefined();
});

it('karma okumada eksik OCR puanını metin katmanından okunan alanlardan ayırır', () => {
  const result: DocumentExtractionResponse = {
    status: 'PARTIAL', recognitionMethod: 'MIXED', extractorName: 'PdfExtractor', extractorVersion: '1',
    templateVersion: 'unverified', templateVerified: false, rawText: '', extractionErrors: [], fieldSources: [],
    extractedFields: [
      { fieldName: 'name', rawValue: 'Sentetik Öğrenci', normalizedValue: 'Sentetik Öğrenci', extractionStatus: 'EXTRACTED', sourceLocation: { kind: 'PDF_LINE', page: 1 } },
      { fieldName: 'phone', rawValue: '5550000000', normalizedValue: '5550000000', extractionStatus: 'LOW_CONFIDENCE', sourceLocation: { kind: 'OCR_LINE', page: 2 } },
    ],
  };
  render(<ExtractionResultView result={result}/>);
  expect(screen.getByRole('row', { name: /Sentetik Öğrenci.*Okundu — Sayfa 1/ })).toBeDefined();
  expect(screen.getByRole('row', { name: /5550000000.*Ölçülmedi Sayfa 2/ })).toBeDefined();
});
