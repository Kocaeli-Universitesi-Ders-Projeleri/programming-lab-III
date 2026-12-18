import { Router } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import { googleFormUrlSchema, isValidGoogleFormUrl, matchesStudentName, studentNamePartsSchema } from '@kou/shared';
import { authenticate,authorize } from '../middleware/auth.js';
import { adminWriteLimit,userLimit } from '../middleware/rateLimits.js';
import { objectIdSchema } from '../middleware/requestValidation.js';
import { Application } from '../models/application.js';
import { GoogleFormSubmission } from '../models/GoogleFormSubmission.js';
import { AuditLog } from '../models/auth.js';
import { bridgeConfigured } from '../services/googleFormBridge.js';
import { enqueueGoogleForm } from '../services/googleFormQueue.js';
import { canDeliverTestGoogleForm } from '../services/validationPolicy.js';
import { env } from '../config/env.js';
import { HttpError } from '../utils/httpError.js';
export const googleFormRoutes=Router();
googleFormRoutes.use('/applications/:id/google-form',authenticate);
googleFormRoutes.use('/admin/applications/:id/google-form/retry',authenticate,authorize('ROLE_ADMIN'),adminWriteLimit);
async function accessible(req:import('express').Request){
 if(!objectIdSchema.safeParse(req.params.id).success)throw new HttpError(404,'Başvuru bulunamadı.');
 const record=await Application.findOne({_id:req.params.id,deletedAt:null,...(req.authUser!.role==='ROLE_ADMIN'?{}:{student:req.authUser!.id})});
 if(!record)throw new HttpError(404,'Başvuru bulunamadı.');return record;
}
googleFormRoutes.get('/applications/:id/google-form',async(req,res)=>{
 const record=await accessible(req);
 const submission=await GoogleFormSubmission.findOne({application:record._id}).select('status attempts lastError lastAttemptAt submittedAt receipt sourceVersion formUrl driveFileUrl').lean();
 const testDeliveryAllowed=record.testApproval===true&&record.status==='COMPLETED'&&req.authUser!.role==='ROLE_ADMIN'&&canDeliverTestGoogleForm(env.ALLOW_TEST_APPROVALS,env.NODE_ENV);
 res.setHeader('Cache-Control','no-store');res.json({url:record.googleFormUrl??null,configured:bridgeConfigured(),submission,...(record.testApproval ? {testApproval:true,testDeliveryAllowed} : {})});
});
googleFormRoutes.put('/applications/:id/google-form',authorize('ROLE_STUDENT'),userLimit(20,60000),async(req,res)=>{
 const parsed=googleFormUrlSchema.safeParse(req.body);if(!parsed.success)throw new HttpError(400,'Geçerli bir Google Form adresi girin.','INVALID_GOOGLE_FORM_URL');
 const record=await accessible(req);
 const session=await mongoose.startSession();
 try{await session.withTransaction(async()=>{
 const updated=await Application.updateOne({_id:record._id,student:req.authUser!.id,deletedAt:null,status:{$ne:'COMPLETED'},version:record.version},{$set:{googleFormUrl:parsed.data.url},$inc:{version:1}},{session});
 if(!updated.modifiedCount)throw new HttpError(409,'Tamamlanan veya değişmiş başvurunun adresi değiştirilemez.');
 await AuditLog.create([{user:req.authUser!.id,application:record._id,event:'APPLICATION_FORM_URL_UPDATED'}],{session});
 });}finally{await session.endSession();}
 res.json({url:parsed.data.url});
});
googleFormRoutes.post('/admin/applications/:id/google-form/retry',async(req,res)=>{
 const input=z.object({reason:z.string().trim().min(10).max(1000),url:googleFormUrlSchema.shape.url.optional(),confirmedName:studentNamePartsSchema.optional(),testDelivery:z.literal(true).optional()}).strict().safeParse(req.body);
 if(!input.success)throw new HttpError(400,'En az 10 karakter gerekçe ve gerekiyorsa geçerli URL girin.');
 const record=await accessible(req);if(record.status!=='COMPLETED')throw new HttpError(409,'Başvuru tamamlanmış olmalıdır.');
 const testDelivery=record.testApproval===true;
 if(testDelivery&&(!input.data.testDelivery||!canDeliverTestGoogleForm(env.ALLOW_TEST_APPROVALS,env.NODE_ENV)))throw new HttpError(409,'Bu test başvurusu için Google Form gönderimi etkin değil.');
 if(!testDelivery&&input.data.testDelivery)throw new HttpError(400,'Test gönderimi yalnız test başvuruları için kullanılabilir.');
 const { confirmedName } = input.data;
 if (confirmedName && !matchesStudentName(record.data.name, confirmedName)) throw new HttpError(400, 'Ad ve soyad, başvurudaki tam adla eşleşmelidir.');
 if(testDelivery)await GoogleFormSubmission.init();
 const session=await mongoose.startSession();
 try{await session.withTransaction(async()=>{
 const locked=await Application.updateOne({_id:record._id,deletedAt:null,status:'COMPLETED',version:record.version},{$inc:{version:1},...(confirmedName?{$set:{confirmedName}}:{})},{session});
 if(!locked.modifiedCount)throw new HttpError(409,'Başvuru değişmiş; yeniden açın.');
 const job=await GoogleFormSubmission.findOne({application:record._id}).session(session);
 if(!job){
  if(!testDelivery)throw new HttpError(409,'Eski başvuru için gönderim işi yok; otomatik geçmiş aktarımı yapılmaz.');
  const formUrl=input.data.url??record.googleFormUrl;
  if(!formUrl||!isValidGoogleFormUrl(formUrl))throw new HttpError(400,'Geçerli Google Form adresi girin.');
  await enqueueGoogleForm(record,session,{testDelivery:true,formUrl});
  await AuditLog.create([{user:req.authUser!.id,application:record._id,event:'GOOGLE_FORM_TEST_REQUESTED',details:{reason:input.data.reason}}],{session});
  return;
 }
 if(!['FAILED','BLOCKED'].includes(job.status))throw new HttpError(409,'Başarılı, bekleyen veya çalışan gönderim tekrar başlatılamaz.');
 if(job.sourceVersion!==(record.formVersion??1))throw new HttpError(409,'Başvuru kaynağı değişmiş; eski gönderim otomatik tekrarlanamaz.');
 const updated=await GoogleFormSubmission.updateOne({_id:job._id,status:job.status},{$set:{status:'PENDING',nextAttemptAt:new Date(),...(input.data.url?{formUrl:input.data.url}:{}),...(testDelivery?{testDelivery:true}:{})}},{session});
 if(!updated.modifiedCount)throw new HttpError(409,'Gönderim değişmiş; yeniden açın.');
 await AuditLog.create([{user:req.authUser!.id,application:record._id,event:'GOOGLE_FORM_RETRY_REQUESTED',details:{reason:input.data.reason}}],{session});
 });}finally{await session.endSession();}
 res.status(202).json({message:'Gönderim yeniden kuyruğa alındı; başarı henüz doğrulanmadı.'});
});
