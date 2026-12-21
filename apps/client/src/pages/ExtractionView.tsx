import { useQuery } from '@tanstack/react-query';
import type { DocumentExtractionResponse } from '@kou/shared';
import { api } from '../services/api';
const statuses = { EXTRACTED: 'Alanlar okundu', PARTIAL: 'Kısmi okuma — manuel inceleme gerekli', EXTRACTION_UNAVAILABLE: 'Otomatik okuma kullanılamıyor', FAILED: 'Otomatik okuma tamamlanamadı' };
const fields = { EXTRACTED: 'Okundu', MISSING: 'Belgede bulunamadı / boş', AMBIGUOUS: 'Belirsiz / çelişen değerler', INVALID: 'Geçersiz alan değeri', LOW_CONFIDENCE: 'Düşük OCR güveni — manuel inceleme gerekli' };
const visualLabels: Record<string, string> = {
  employerSignature: 'İşveren imzası ve kaşe alanı',
  studentApprovalEmpty: 'Öğrenci onay alanı',
  advisorApprovalEmpty: 'Danışman onay alanı',
};
export function ExtractionResultView({ result, labels = {} }: { result: DocumentExtractionResponse; labels?: Record<string, string> }) {
  const visualFields = result.manualReviewFields?.filter(field => field.fieldName !== 'employerStamp') ?? [];
  const textSource = ['DocxExtractor', 'DocExtractor'].includes(result.extractorName) ? 'Word belge metni' : 'Metin katmanı';
  const ocrSource = result.handwritingEngine === 'OCR_SPACE' ? 'OCR.space' : result.handwritingEngine === 'GOOGLE_CLOUD_VISION' ? 'Google Cloud Vision OCR' : 'Yerel OCR';
  const methods = { TEXT_LAYER: textSource, OCR: ocrSource, MIXED: `${textSource} + ${ocrSource}` };
  const showConfidence = result.recognitionMethod === 'OCR' || result.recognitionMethod === 'MIXED'
    || result.extractedFields.some(field => field.sourceLocation?.kind === 'OCR_LINE' || field.confidence != null);
  const columns = ['Alan', 'Belgeden okunan', 'Durum', ...(showConfidence ? ['OCR güveni'] : []), 'Kaynak'];
  const engineerCount = result.extractedFields.find(field => field.fieldName === 'engineerCount' && field.extractionStatus === 'EXTRACTED');
  const engineerDepartmentsOptional = engineerCount && Number(engineerCount.normalizedValue) >= 5;
  return <div><p className="mt-3 font-medium text-primary">{statuses[result.status]}</p>
    {result.recognitionMethod && <p className="mt-2 text-xs text-slate-500">Okuma yöntemi · {methods[result.recognitionMethod]}</p>}
    {result.handwritingEngine === 'OCR_SPACE' && <p className="mt-2 text-xs text-slate-500">OCR.space alan bazında güven puanı sağlamıyor. Okunan değerleri belge üzerinden doğrulayın.</p>}
    {visualFields.length > 0 && <ul className="mt-4 space-y-1 text-sm text-slate-700">
      {visualFields.map(field => <li key={field.fieldName}>{visualLabels[field.fieldName] ?? field.fieldName} · {field.observed === 'EMPTY' ? 'Boş' : field.observed === 'CONTENT_PRESENT' ? 'İz veya içerik bulundu' : 'Boşluk belirlenemedi'}</li>)}
    </ul>}
    <p className="mt-2 text-xs text-slate-500">İmza, kaşe ve onay alanlarını orijinal belge üzerinden kontrol edin.</p>
    {result.extractionErrors.length > 0 && <ul className="mt-3 space-y-1 text-xs text-slate-500">{result.extractionErrors.map((error, index) => <li key={index}>{error}</li>)}</ul>}
    <div className="mt-4 overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr>{columns.map(label => <th key={label} className="whitespace-nowrap border-b px-3 py-3 text-xs text-slate-500">{label}</th>)}</tr>
        </thead>
        <tbody>
          {result.extractedFields.map(field => <tr key={field.fieldName}>
            <td className="border-b px-3 py-3">{labels[field.fieldName] ?? field.fieldName}</td>
            <td className="max-w-xs break-words border-b px-3 py-3">{field.fieldName === 'identityNumber' && field.rawValue ? '•••••••' + field.rawValue.slice(-4) : field.rawValue || '—'}</td>
            <td className="border-b px-3 py-3 text-xs">{field.extractionStatus === 'LOW_CONFIDENCE' && field.confidence == null ? 'OCR güveni ölçülmedi — manuel inceleme gerekli' : field.fieldName === 'engineerDepartments' && field.extractionStatus === 'MISSING' && engineerDepartmentsOptional ? 'Gerekli değil (en az 5 mühendis)' : fields[field.extractionStatus]}</td>
            {showConfidence && <td className="whitespace-nowrap border-b px-3 py-3 text-xs">
              {field.confidence != null && Number.isFinite(field.confidence)
                ? `${field.confidence.toFixed(1)} / 100`
                : field.sourceLocation?.kind === 'OCR_LINE' ? 'Ölçülmedi' : '—'}
            </td>}
            <td className="border-b px-3 py-3 text-xs text-slate-500">{field.sourceLocation?.kind === 'DOCX_CELL' ? `Tablo ${field.sourceLocation.table}, satır ${field.sourceLocation.row}, hücre ${field.sourceLocation.column}` : field.sourceLocation?.page ? `Sayfa ${field.sourceLocation.page}` : field.sourceLocation?.paragraph ? `Paragraf ${field.sourceLocation.paragraph}` : '—'}</td>
          </tr>)}
        </tbody>
      </table>
    </div>
    {result.rawText && <details className="mt-4 text-sm"><summary className="cursor-pointer text-teal">Ham belge metnini incele</summary><pre className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-4 text-xs">{result.rawText}</pre></details>}
    {result.documentVersion && <p className="mt-4 text-xs text-slate-500">Belge sürümü: {result.documentVersion} · Okuyucu: {result.extractorName} {result.extractorVersion}</p>}
  </div>;
}
export function ExtractionView({ applicationId, labels }: { applicationId: string; labels: Record<string, string> }) {
  const result = useQuery({ queryKey: ['extraction', applicationId], queryFn: async () => (await api.get<DocumentExtractionResponse>(`/applications/${applicationId}/extraction`)).data });
  return <section className="panel mt-6"><h2 className="font-semibold">Belgeden otomatik okunan bilgiler</h2>{result.isPending ? <p role="status" className="mt-3 text-sm">Belge okuma sonucu yükleniyor…</p> : result.isError ? <p role="alert" className="mt-3 text-sm text-danger">Belge okuma sonucu alınamadı.</p> : <ExtractionResultView result={result.data} labels={labels}/>}</section>;
}
