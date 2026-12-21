export type ExtractionStatus = 'EXTRACTED' | 'PARTIAL' | 'EXTRACTION_UNAVAILABLE' | 'FAILED';
export interface SourceLocation {
  kind: 'DOCX_CELL' | 'PARAGRAPH' | 'PDF_LINE' | 'DOC_TEXT' | 'OCR_LINE';
  page?: number; table?: number; row?: number; column?: number; paragraph?: number;
  x?: number; y?: number; gridSpan?: number; verticalMerge?: string;
  hasVisualContent?: boolean;
  pieces?: { text: string; x: number; y: number; width: number; height: number }[];
}
export interface ExtractionSegment { text: string; location: SourceLocation; confidence?: number }
export interface ExtractedField {
  fieldName: string; rawValue: string; normalizedValue: string | null;
  sourceLocation: SourceLocation | null;
  extractionStatus: 'EXTRACTED' | 'MISSING' | 'AMBIGUOUS' | 'INVALID' | 'LOW_CONFIDENCE';
  confidence?: number | null; reviewRequired?: boolean;
}
export interface DocumentExtractionResult {
  recognitionMethod?: 'TEXT_LAYER' | 'OCR' | 'MIXED';
  handwritingEngine?: 'GOOGLE_CLOUD_VISION' | 'OCR_SPACE';
  manualReviewFields?: {fieldName:string;status:'MANUAL_REVIEW_REQUIRED';reason:string;observed?:'EMPTY'|'CONTENT_PRESENT'}[];
  extractorName: string; extractorVersion: string; templateVersion: string;
  templateVerified: boolean; status: ExtractionStatus; rawText: string;
  extractedFields: ExtractedField[]; fieldSources: ExtractionSegment[]; extractionErrors: string[];
}
export interface DocumentExtractionResponse extends DocumentExtractionResult {
  documentId?: string; documentVersion?: number; documentHash?: string;
}

export function extractionConfidenceThreshold(key:string):number {
  return ['identityNumber','studentNumber','birthDate','startDate','endDate','healthStatus','declaredDays'].includes(key)?95:85;
}
export function canUseExtractedField(field:ExtractedField):boolean {
  if(field.extractionStatus!=='EXTRACTED'||field.normalizedValue===null||field.reviewRequired)return false;
  if(field.confidence==null)return field.sourceLocation?.kind!=='OCR_LINE';
  return Number.isFinite(field.confidence)&&field.confidence<=100&&field.confidence>=extractionConfidenceThreshold(field.fieldName);
}
