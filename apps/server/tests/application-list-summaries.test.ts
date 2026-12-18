import {afterEach,expect,it,vi} from 'vitest';
import {applicationListSummaries} from '../src/services/applicationListSummaries.js';
import {GoogleFormSubmission} from '../src/models/GoogleFormSubmission.js';
import {DocumentExtraction} from '../src/models/DocumentExtraction.js';
afterEach(()=>vi.restoreAllMocks());
it('summarizes only current documents without exposing raw text, source fields or job payload',async()=>{
 vi.spyOn(GoogleFormSubmission,'find').mockReturnValue({select:()=>({lean:async()=>[{application:'a',status:'SUCCESS',sourceVersion:1}]})} as any);
 vi.spyOn(DocumentExtraction,'find').mockReturnValue({select:()=>({lean:async()=>[{documentId:'d',documentVersion:2,status:'PARTIAL',extractedFields:[{extractionStatus:'LOW_CONFIDENCE'}]}]})} as any);
 const [row]=await applicationListSummaries([{_id:'a',formVersion:2,documentVersion:2,document:{_id:'d'}}]);
 expect(row.googleForm).toEqual({status:'SUCCESS',sourceChanged:true});expect(row.ocr).toEqual({status:'PARTIAL',lowConfidence:1});
 expect(row).not.toHaveProperty('payload');expect(row).not.toHaveProperty('rawText');
});
it('no job is not a queued success; stale extraction is not shown as current',async()=>{
 vi.spyOn(GoogleFormSubmission,'find').mockReturnValue({select:()=>({lean:async()=>[]})} as any);
 vi.spyOn(DocumentExtraction,'find').mockReturnValue({select:()=>({lean:async()=>[{documentId:'d',documentVersion:1,status:'EXTRACTED'}]})} as any);
 const [row]=await applicationListSummaries([{_id:'a',documentVersion:2,document:{_id:'d'}}]);
 expect(row.googleForm.status).toBe('NOT_CREATED');expect(row.ocr).toBeNull();
});
it('test records with a delivery job show its actual status',async()=>{
 vi.spyOn(GoogleFormSubmission,'find').mockReturnValue({select:()=>({lean:async()=>[{application:'a',status:'PENDING',sourceVersion:1}]})} as any);
 vi.spyOn(DocumentExtraction,'find').mockReturnValue({select:()=>({lean:async()=>[]})} as any);
 const [queued,skipped]=await applicationListSummaries([{_id:'a',testApproval:true,formVersion:1},{_id:'b',testApproval:true,formVersion:1}]);
 expect(queued.googleForm.status).toBe('PENDING');
 expect(skipped.googleForm.status).toBe('SKIPPED_TEST');
});
