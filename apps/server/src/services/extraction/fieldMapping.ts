import { z } from 'zod';
import { residenceAddressComponents, companyAddressComponents } from '@kou/shared';
import { applyConfidence,manualVisualChecks } from './quality.js';
import type { DocumentExtractionResult, ExtractedField, ExtractionSegment } from '@kou/shared';
import { canonicalEk16, REAL_TEMPLATE_VERSION } from './realEk16Mapping.js';
export const TEMPLATE_VERSION = 'label-map-unverified-v1';
type Group = 'student' | 'company' | 'employer';
const definitions: { key: string; group: Group; labels: string[] }[] = [
  { key: 'name', group: 'student', labels: ['Ad soyad', 'Adı soyadı'] },
  { key: 'studentNumber', group: 'student', labels: ['Öğrenci numarası', 'Öğrenci no'] },
  { key: 'identityNumber', group: 'student', labels: ['TC / yabancı kimlik numarası', 'TC kimlik numarası', 'TC kimlik no', 'Yabancı kimlik numarası'] },
  { key: 'nationality', group: 'student', labels: ['Uyruk', 'Uyruğu'] },
  { key: 'department', group: 'student', labels: ['Bölüm', 'Bölümü'] },
  { key: 'birthDate', group: 'student', labels: ['Doğum tarihi'] },
  { key: 'academicYear', group: 'student', labels: ['Öğretim yılı'] },
  { key: 'previousInternshipDays', group: 'student', labels: ['Önceden yapılan staj günü', 'Önceki staj günü', 'Daha önce yaptığı staj gün sayısı'] },
  { key: 'email', group: 'student', labels: ['E-posta', 'E posta', 'E-mail', 'E-posta adresi'] },
  { key: 'phone', group: 'student', labels: ['Telefon', 'Telefon no'] },
  { key: 'address', group: 'student', labels: ['İkametgâh adresi', 'İkametgah adresi', 'Adres'] },
  { key: 'healthStatus', group: 'student', labels: ['Sağlık yardımı statüsü', 'Sağlık yardım statüsü', 'Sağlık yardım statüsü (*)'] },
  { key: 'companyName', group: 'company', labels: ['İşyeri adı', 'Adı'] },
  { key: 'serviceArea', group: 'company', labels: ['Hizmet alanı'] },
  { key: 'abroad', group: 'company', labels: ['Yurt dışı stajı', 'Yurtdışı stajı mı?', 'Yurtdışı stajımı? (E/H)', 'Yurtdışı stajı mı? (E/H)'] },
  { key: 'startDate', group: 'company', labels: ['Staj başlangıç tarihi', 'Staj başlama tarihi', 'Başlangıç tarihi'] },
  { key: 'endDate', group: 'company', labels: ['Staj bitiş tarihi', 'Bitiş tarihi'] },
  { key: 'declaredDays', group: 'company', labels: ['Staj gün sayısı'] },
  { key: 'companyPhone', group: 'company', labels: ['İşyeri telefonu', 'Telefon', 'Telefon no'] },
  { key: 'fax', group: 'company', labels: ['Faks', 'Fax', 'Faks No'] },
  { key: 'companyEmail', group: 'company', labels: ['İşyeri e-postası', 'E-posta', 'E posta', 'E-mail', 'E-posta adresi'] },
  { key: 'website', group: 'company', labels: ['Web adresi', 'Web sitesi'] },
  { key: 'employeeCount', group: 'company', labels: ['Çalışan sayısı'] },
  { key: 'engineerCount', group: 'company', labels: ['Mühendis sayısı'] },
  { key: 'engineerDepartments', group: 'company', labels: ['Mühendislerin mezun olduğu bölümler'] },
  { key: 'paid', group: 'company', labels: ['Ücret alma durumu', 'Ücret alıyor mu? (E / H)', 'Ücret alıyor mu? (E / H) - (**)'] },
  { key: 'companyAddress', group: 'company', labels: ['İşyeri adresi', 'Adres bilgisi', 'Adres'] },
  { key: 'employerName', group: 'employer', labels: ['Yetkili ad soyad', 'İşveren ad soyad', 'Ad soyad', 'Adı soyadı'] },
  { key: 'employerTitle', group: 'employer', labels: ['Görev/unvan', 'Görev / unvan', 'Görev', 'Unvan', 'Görev / Unvanı'] },
  { key: 'employerPhone', group: 'employer', labels: ['Yetkili telefonu', 'Telefon', 'Telefon no'] },
  { key: 'employerEmail', group: 'employer', labels: ['Yetkili e-postası', 'E-posta', 'E posta', 'E-mail', 'E-posta adresi'] },
];
const labelKey = (text: string) => text.normalize('NFKC').toLocaleLowerCase('tr-TR').normalize('NFKD').replace(/\p{M}/gu, '').replace(/ı/g, 'i').replace(/^\s*#{1,6}\s+/, '').replace(/[.:*]/g, '').replace(/\s*\/\s*/g, '/').replace(/\s+/g, ' ').trim();
const identityLabel = labelKey('T.C. KİMLİK NO/ UYRUĞU');
const contactLabel = labelKey('E-POSTA ADRESİ /TELEFON NO');
const isEmpty = (value: string) => !value.trim() || /^[\s._…\-–—]+$/.test(value);
function heading(text: string): Group | undefined {
  const key = labelKey(text);
  if (/^(isveren|yetkili|isveren\/yetkili) bilgileri$/.test(key) || key === 'isveren veya yetkilinin') return 'employer';
  if (key === 'isyeri bilgileri' || key === 'staj yapilan yerin') return 'company';
  if (key === 'ogrenci bilgileri' || key === 'ogrencinin') return 'student';
}
function fieldFor(label: string, group: Group) {
  if (labelKey(label) === 'adi' && group !== 'company') return undefined;
  const matches = definitions.filter(field => field.labels.some(alias => labelKey(alias) === labelKey(label)));
  return matches.find(field => field.group === group) ?? (matches.length === 1 ? matches[0] : undefined);
}
function normalizedValue(key: string, raw: string): string | null {
  const value = raw.normalize('NFKC').replace(/\s+/g, ' ').trim();
  if (key==='identityNumber') return /^[1-9]\d{10}$/.test(value)?value:null;
  if (key==='studentNumber') return /^[A-Za-z0-9]+$/.test(value)?value:null;
  if (key === 'website' && /^www\.[a-z0-9.-]+\.[a-z]{2,}(?:[/?#]\S*)?$/i.test(value)) return `https://${value}`;
  if (/email$/i.test(key)) return z.string().email().safeParse(value).success?value.toLowerCase():null;
  if (/phone$/i.test(key)||key==='fax') return /^\+?[\d ()/.-]{7,30}$/.test(value)&&value.replace(/\D/g,'').length>=7?value:null;
  if (['birthDate', 'startDate', 'endDate'].includes(key)) {
    const match = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(value);
    const iso = match ? `${match[3]}-${match[2]!.padStart(2, '0')}-${match[1]!.padStart(2, '0')}` : value;
    const date = new Date(iso + 'T00:00:00Z');
    return /^\d{4}-\d{2}-\d{2}$/.test(iso) && Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === iso ? iso : null;
  }
  if (['previousInternshipDays', 'healthStatus', 'declaredDays', 'employeeCount', 'engineerCount'].includes(key)) {
    if(!/^\d+(?:[.,]\d+)?$/.test(value))return null;
    const n=Number(value.replace(',','.'));
    if(!Number.isFinite(n)||key!=='declaredDays'&&!Number.isInteger(n)||key==='healthStatus'&&(n<1||n>6)||key==='employeeCount'&&n<1||key==='declaredDays'&&(n<=0||n>367||n*2%1!==0))return null;
    return String(n);
  }
  if (['abroad', 'paid'].includes(key)) return ['evet','e'].includes(labelKey(value)) ? 'true' : ['hayir','h'].includes(labelKey(value)) ? 'false' : null;
  return value;
}

function addressFields(address: ExtractedField): ExtractedField[] {
  const readable = address.extractionStatus === 'EXTRACTED' || address.extractionStatus === 'LOW_CONFIDENCE';
  const raw = readable ? address.rawValue : '';
  const parts = address.fieldName === 'address' ? residenceAddressComponents(raw) : companyAddressComponents(raw);
  return Object.entries(parts).map(([fieldName, value]) => ({
    fieldName,
    rawValue: value,
    normalizedValue: value || null,
    sourceLocation: address.sourceLocation,
    extractionStatus: value ? address.extractionStatus : address.extractionStatus === 'AMBIGUOUS' ? 'AMBIGUOUS' : 'MISSING',
    confidence: value ? address.confidence : null,
    reviewRequired: !value || address.reviewRequired,
  }));
}

export function mapFields(segments: ExtractionSegment[], canonical = canonicalEk16(segments)) {
  segments = canonical?.fields ?? segments;
  // PDF lines can contain several label/value pairs in separate columns.
  // Preserve original pieces in fieldSources; never consume the next label as a value.
  segments = segments.flatMap(segment => {
    if (!['PDF_LINE','OCR_LINE'].includes(segment.location.kind) || !segment.text.includes('\t') || heading(segment.text)) return [segment];
    const tokens = segment.text.split('\t'), parts: ExtractionSegment[] = [];
    const isLabel = (text: string) => {
      const key = labelKey(text.split(':')[0]!);
      return key === identityLabel || key === contactLabel || definitions.some(field => field.labels.some(alias => labelKey(alias) === key));
    };
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i]!;
      if (heading(token)) { parts.push({ ...segment, text: token }); continue; }
      if (!isLabel(token)) continue;
      let text = token;
      const inlineValue = token.includes(':') && token.slice(token.indexOf(':') + 1).trim();
      const addressLabel = definitions.some(field => ['address', 'companyAddress'].includes(field.key) && field.labels.some(alias => labelKey(alias) === labelKey(token.split(':')[0]!)));
      if (addressLabel) {
        const values: string[] = [];
        while (tokens[i + 1] && !isLabel(tokens[i + 1]!) && !heading(tokens[i + 1]!)) values.push(tokens[++i]!);
        if (values.length) text = token.replace(/:\s*$/, '') + (inlineValue ? ' ' : '\t') + values.join(' ');
      } else if (!inlineValue && tokens[i + 1] && !isLabel(tokens[i + 1]!) && !heading(tokens[i + 1]!)) text = token.replace(/:\s*$/, '') + '\t' + tokens[++i];
      parts.push({ text, location: segment.location, ...(segment.confidence!==undefined?{confidence:segment.confidence}:{}) });
    }
    return parts.length ? parts : [segment];
  });
  let group: Group = 'student';
  const candidates = new Map<string, { value: string; segment: ExtractionSegment }[]>();
  const addCandidate = (key: string, value: string, segment: ExtractionSegment) => {
    const values = candidates.get(key) ?? [];
    values.push({ value: isEmpty(value) ? '' : value, segment });
    candidates.set(key, values);
  };
  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i]!, text = segment.text.trim();
    const section = heading(text); if (section) { group = section; continue; }
    let label = text, value = '';
    const separator = text.search(/[:\t\n]/);
    if (separator >= 0) { label = text.slice(0, separator); value = text.slice(separator + 1).trim(); }
    if (group === 'student' && labelKey(label) === identityLabel) {
      const ids = value.match(/(?<!\d)[1-9]\d{10}(?!\d)/g) ?? [];
      for (const id of ids) addCandidate('identityNumber', id, segment);
      if (ids.length === 1) {
        const nation = value.replace(ids[0]!, '').replace(/^[\s/;|,\-]+|[\s/;|,\-]+$/g, '');
        if (nation && /^[\p{L}\s]+$/u.test(nation)) addCandidate('nationality', nation, segment);
      }
      continue;
    }
    if (group === 'student' && labelKey(label) === contactLabel) {
      const emails = value.match(/[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) ?? [];
      for (const email of emails) addCandidate('email', email, segment);
      const rest = emails.reduce((text, email) => text.replace(email, ''), value);
      for (const phone of rest.match(/(?<!\d)(?:(?:\+90|0090|0)\s*\d{3}|5\d{2})[\s().-]*\d{3}[\s.-]*\d{2}[\s.-]*\d{2}(?!\d)/g) ?? []) addCandidate('phone', phone, segment);
      continue;
    }
    const field = fieldFor(label, group); if (!field) continue;
    if (!value && segment.location.kind === 'DOCX_CELL') {
      const next = segments[i + 1];
      if (next && next.location.kind === 'DOCX_CELL' && next.location.table === segment.location.table && next.location.row === segment.location.row && next.location.column === segment.location.column! + (segment.location.gridSpan ?? 1) && !fieldFor(next.text, group) && !heading(next.text)) value = next.text;
    }
    addCandidate(field.key, value, segment);
  }
  const fields = definitions.map((definition): ExtractedField => {
    const matches = candidates.get(definition.key) ?? [], filled = matches.filter(match => match.value);
    const distinct = new Set(filled.map(match => normalizedValue(definition.key, match.value)));
    if (distinct.size > 1 || (filled.length && matches.some(match => !match.value))) return { fieldName: definition.key, rawValue: '', normalizedValue: null, sourceLocation: null, extractionStatus: 'AMBIGUOUS' };
    const candidate = filled[0];
    if (!candidate) return { fieldName: definition.key, rawValue: '', normalizedValue: null, sourceLocation: matches[0]?.segment.location ?? null, extractionStatus: 'MISSING' };
    const normalized = normalizedValue(definition.key, candidate.value);
    return applyConfidence({ fieldName: definition.key, rawValue: candidate.value, normalizedValue: normalized, sourceLocation: candidate.segment.location, extractionStatus: normalized === null ? 'INVALID' : 'EXTRACTED' },filled.map(m=>m.segment.confidence),filled.some(m=>m.segment.location.kind==='OCR_LINE'));
  });
  return fields.flatMap(field => ['address', 'companyAddress'].includes(field.fieldName) ? [field, ...addressFields(field)] : [field]);
}
export function completeEk16Fields(fields: ExtractedField[]): boolean {
  const engineerCount = Number(fields.find(field => field.fieldName === 'engineerCount')?.normalizedValue);
  return fields.every(field => field.extractionStatus === 'EXTRACTED' ||
    (field.extractionStatus === 'MISSING' && (['fax', 'website'].includes(field.fieldName) || field.fieldName === 'engineerDepartments' && engineerCount >= 5)));
}

export function extractionResult(extractorName: string, segments: ExtractionSegment[], errors: string[] = [], method?:DocumentExtractionResult['recognitionMethod']): DocumentExtractionResult {
  const rawText = segments.map(segment => segment.text).join('\n');
  if (rawText.length > 500000 || segments.length > 10000 || segments.some(segment => segment.text.length > 10000) || JSON.stringify(segments).length > 2000000) throw new Error('EXTRACTION_LIMIT');
  const canonical = canonicalEk16(segments);
  const extractedFields = mapFields(segments, canonical), populated = extractedFields.filter(field => field.extractionStatus === 'EXTRACTED').length;
  const reviewable = extractedFields.filter(field => field.extractionStatus === 'LOW_CONFIDENCE').length;
  const hasOcr=segments.some(s=>s.location.kind==='OCR_LINE');
  const manualReviewFields = manualVisualChecks.map(field => ({ ...field, observed: canonical?.visualChecks[field.fieldName] }));
  return { recognitionMethod:method??(hasOcr?(segments.some(s=>s.location.kind!=='OCR_LINE')?'MIXED':'OCR'):'TEXT_LAYER'), manualReviewFields, extractorName, extractorVersion: '1.5.0', templateVersion: canonical ? REAL_TEMPLATE_VERSION : TEMPLATE_VERSION, templateVerified: false,
    status: !rawText.trim() ? 'EXTRACTION_UNAVAILABLE' : populated === extractedFields.length || (canonical && completeEk16Fields(extractedFields)) ? 'EXTRACTED' : 'PARTIAL',
    rawText, extractedFields, fieldSources: segments, extractionErrors: [...errors, canonical ? 'Ek-16 tablo yerleşimi tanındı.' : 'Ek-16 tablo yerleşimi otomatik olarak tanınamadı.', ...(!rawText.trim() ? ['Okunabilir metin bulunamadı; alanlar manuel incelenmelidir.'] : !populated && !reviewable ? ['Metin okundu; güvenilir etiket/değer eşlemesi bulunamadı.'] : reviewable ? [`${reviewable} alan okundu ve manuel doğrulama gerekiyor.`] : [])] };
}
export function unavailableExtraction(message: string): DocumentExtractionResult {
  const result = extractionResult('UnavailableExtractor', []);
  delete result.recognitionMethod;
  result.extractionErrors = [message, 'Okunamayan alanlar tahmin edilmedi.']; return result;
}
