import {GoogleFormSubmission} from '../models/GoogleFormSubmission.js';
import {DocumentExtraction} from '../models/DocumentExtraction.js';
export async function applicationListSummaries(items:any[]){
 if(!items.length)return items;
 const [jobs,extractions]=await Promise.all([
 GoogleFormSubmission.find({application:{$in:items.map(a=>a._id)}}).select('application status sourceVersion').lean(),
 DocumentExtraction.find({documentId:{$in:items.map(a=>a.document?._id).filter(Boolean)}}).select('documentId documentVersion status extractedFields.extractionStatus').lean()
 ]);
 const jobMap=new Map(jobs.map(j=>[String(j.application),j])),ocrMap=new Map(extractions.map(e=>[String(e.documentId),e]));
 return items.map(a=>{
  const job=jobMap.get(String(a._id)),extraction=ocrMap.get(String(a.document?._id));
  const aligned=extraction&&extraction.documentVersion===(a.documentVersion??1);
  return {...a,googleForm:{status:job?.status??(a.testApproval?'SKIPPED_TEST':'NOT_CREATED'),sourceChanged:Boolean(job&&job.sourceVersion!==(a.formVersion??1))},
   ocr:aligned?{status:extraction.status,lowConfidence:extraction.extractedFields.filter(f=>f.extractionStatus==='LOW_CONFIDENCE').length}:null};
 });
}
