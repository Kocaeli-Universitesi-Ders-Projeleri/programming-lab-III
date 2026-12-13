import {Router} from 'express';
import {authenticate,authorize} from '../middleware/auth.js';
import {userLimit} from '../middleware/rateLimits.js';
import {Application,ValidationReport} from '../models/application.js';
import {adminListQuery,applicationFilter,googleFormFilterStages,validDateRanges} from '../services/adminApplicationFilters.js';
import {ApplicationReportSummary} from '../services/adminReportSummary.js';
import {loadValidationOptions} from '../config/validation.js';
import {HttpError} from '../utils/httpError.js';
export const adminReportQuery=adminListQuery.omit({page:true});
export const adminReportRoutes=Router();
adminReportRoutes.get('/admin/reports/applications',authenticate,authorize('ROLE_ADMIN'),userLimit(20,60000),async(req,res)=>{
 const parsed=adminReportQuery.safeParse(req.query);
 if(!parsed.success||!validDateRanges(parsed.data))throw new HttpError(400,'Rapor filtreleri veya tarih aralığı geçersiz.');
 const query={...parsed.data,page:1},filter=await applicationFilter(query),options=await loadValidationOptions();
 const accumulator=new ApplicationReportSummary(options),started=Date.now();
 const cursor=Application.aggregate([{$match:filter},...googleFormFilterStages(query.googleFormStatus),{$project:{_id:1,status:1,'data.academicYear':1}}]).option({maxTimeMS:15000}).cursor({batchSize:100});
 let batch:{_id:unknown;status?:string;data?:{academicYear?:string}}[]=[];
 const collect=async()=>{
  if(Date.now()-started>20000)throw new HttpError(503,'Rapor süre sınırını aştı; filtreleri daraltın.');
  const reports=await ValidationReport.find({application:{$in:batch.map(r=>r._id)}}).select('application policy engineVersion engineComplete validationConfigHash results.valid results.kind results.severity results.blocking').maxTimeMS(10000).lean();
  if(Date.now()-started>20000)throw new HttpError(503,'Rapor süre sınırını aştı; filtreleri daraltın.');
  const map=new Map(reports.map(r=>[String(r.application),r]));
  for(const row of batch)accumulator.add(row,map.get(String(row._id)));
  batch=[];
 };
 try{
  for await(const row of cursor){
   if(accumulator.total+batch.length>=50000)throw new HttpError(413,'Rapor 50.000 başvuru sınırını aşıyor; filtreleri daraltın.');
   batch.push(row);if(batch.length===100)await collect();
  }
  if(batch.length)await collect();
 }finally{await cursor.close();}
 res.setHeader('Cache-Control','no-store');res.json({...accumulator.value(),generatedAt:new Date().toISOString(),policy:options.policy??'FINAL'});
});
