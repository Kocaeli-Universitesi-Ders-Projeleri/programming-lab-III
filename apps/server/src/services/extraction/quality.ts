import {extractionConfidenceThreshold} from '@kou/shared';
import type {DocumentExtractionResult,ExtractedField} from '@kou/shared';
export const manualVisualChecks:NonNullable<DocumentExtractionResult['manualReviewFields']>=[
 {fieldName:'employerSignature',status:'MANUAL_REVIEW_REQUIRED',reason:'İşveren imzasının varlığı ve geçerliliği OCR ile kesin doğrulanamaz.'},
 {fieldName:'employerStamp',status:'MANUAL_REVIEW_REQUIRED',reason:'Kaşenin varlığı ve geçerliliği OCR ile kesin doğrulanamaz.'},
 {fieldName:'studentApprovalEmpty',status:'MANUAL_REVIEW_REQUIRED',reason:'Öğrenci onay alanının boşluğu görsel olarak incelenmelidir.'},
 {fieldName:'advisorApprovalEmpty',status:'MANUAL_REVIEW_REQUIRED',reason:'Danışman onay alanının boşluğu görsel olarak incelenmelidir.'}
];
export const confidenceThreshold=extractionConfidenceThreshold;
export function applyConfidence(field:ExtractedField,scores:number[],isOcr:boolean):ExtractedField{
 if(!isOcr)return {...field,confidence:null,reviewRequired:field.extractionStatus!=='EXTRACTED'};
 const confidence=scores.length&&scores.every(v=>Number.isFinite(v)&&v>=0&&v<=100)?Math.min(...scores):0;
 const low=confidence<confidenceThreshold(field.fieldName);
 return {...field,confidence,extractionStatus:field.extractionStatus==='EXTRACTED'&&low?'LOW_CONFIDENCE':field.extractionStatus,reviewRequired:low||field.extractionStatus!=='EXTRACTED'};
}
