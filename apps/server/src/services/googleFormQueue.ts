import { randomUUID } from 'node:crypto';
import mongoose, { type ClientSession } from 'mongoose';
import { internshipCompany, internshipIdentity, matchesStudentName } from '@kou/shared';
import { GoogleFormSubmission } from '../models/GoogleFormSubmission.js';
import { Application, Document } from '../models/application.js';
import { AuditLog } from '../models/auth.js';
import { bridgeConfigured,deliverGoogleForm,FormDeliveryError,type GoogleFormDocument,type GoogleFormReceipt } from './googleFormBridge.js';
import { logger } from '../config/logger.js';
import { env } from '../config/env.js';
import { canDeliverTestGoogleForm } from './validationPolicy.js';
import { readPrivateFile } from './privateStorage.js';
export async function enqueueGoogleForm(record:any,session:ClientSession,options?:{testDelivery?:boolean;formUrl?:string}){
 await GoogleFormSubmission.updateOne({application:record._id},{$setOnInsert:{
  application:record._id,requestId:String(record._id),sourceVersion:record.formVersion??1,
  formUrl:options?.formUrl??record.googleFormUrl??null,payload:record.data,status:'PENDING',attempts:0,nextAttemptAt:new Date(),
  ...(options?.testDelivery?{testDelivery:true}:{})
 }},{upsert:true,session,runValidators:true});
}
export async function processGoogleFormOnce(){
 if(mongoose.connection.readyState!==1)return false;
 await GoogleFormSubmission.init();
 const now=new Date(),leaseToken=randomUUID();
 const job=await GoogleFormSubmission.findOneAndUpdate({$or:[
  {status:'PENDING',nextAttemptAt:{$lte:now}},
  {status:'SENDING',leaseUntil:{$lte:now}},
  ...(bridgeConfigured()?[{status:'BLOCKED',lastError:'BRIDGE_NOT_CONFIGURED'}]:[])
 ]},{$set:{status:'SENDING',leaseToken,leaseUntil:new Date(Date.now()+(env.GOOGLE_FORM_INCLUDE_DOCUMENT?180000:120000)),lastAttemptAt:now},$inc:{attempts:1}},{new:true}).select('+payload');
 if(!job)return false;
 let status='FAILED',error:string|undefined,delivery:GoogleFormReceipt|undefined;
 let retry=false;
 try{
  const record=await Application.findOne({_id:job.application,deletedAt:null,status:'COMPLETED'}).select('formVersion testApproval calculatedDays confirmedName document student').lean();
  if(!record)throw new FormDeliveryError('APPLICATION_NOT_COMPLETED');
  const testDelivery=record.testApproval===true&&job.testDelivery===true&&canDeliverTestGoogleForm(env.ALLOW_TEST_APPROVALS,env.NODE_ENV);
  if((record.testApproval||job.testDelivery)&&!testDelivery)throw new FormDeliveryError('TEST_APPLICATION');
  if((record.formVersion??1)!==job.sourceVersion)throw new FormDeliveryError('SOURCE_CHANGED');
  if(!job.formUrl)throw new FormDeliveryError('FORM_URL_REQUIRED');
  let document:GoogleFormDocument|undefined;
  if(env.GOOGLE_FORM_INCLUDE_DOCUMENT){
   const stored=await Document.findOne({_id:record.document,application:job.application,owner:record.student}).select('+storageKey').lean();
   if(!stored||!stored.size||!stored.sha256)throw new FormDeliveryError('DOCUMENT_UNAVAILABLE');
   try{
    const bytes=await readPrivateFile(stored.storageKey,stored.size,stored.sha256);
    document={name:stored.originalName,mime:stored.mime,size:stored.size,sha256:stored.sha256,base64:bytes.toString('base64')};
   }catch{throw new FormDeliveryError('DOCUMENT_UNAVAILABLE');}
  }
  const data = job.payload;
  const confirmedName = matchesStudentName(data.name, record.confirmedName) ? record.confirmedName : undefined;
  const nameWords = testDelivery && typeof data.name === 'string' ? data.name.trim().split(/\s+/) : [];
  const testName = nameWords.length > 1
    ? { givenName: nameWords.slice(0, -1).join(' '), familyName: nameWords[nameWords.length - 1]! }
    : undefined;
  const deliveryName = confirmedName ?? testName;
  const calculatedDays = testDelivery && !(record.calculatedDays && record.calculatedDays > 0)
    ? (typeof data.declaredDays === 'number' && Number.isFinite(data.declaredDays) && data.declaredDays > 0 ? data.declaredDays : null)
    : record.calculatedDays ?? null;
  delivery=await deliverGoogleForm({requestId:job.requestId,formUrl:job.formUrl,...(document?{document}:{}),data:{
    ...data,
    givenName: deliveryName?.givenName ?? null,
    familyName: deliveryName?.familyName ?? null,
    calculatedDays,
    ...(testDelivery ? { testApproval: true } : {}),
    identityAndNationality: typeof data.identityNumber === 'string' && (!data.identityNumber.startsWith('99') || data.nationality) ? internshipIdentity(data) : null,
    companyNameAndAddress: data.companyName && data.companyAddress ? internshipCompany(data) : null,
    absenceDays: null,
  }});
  status='SUCCESS';
 }catch(e){
  error=e instanceof FormDeliveryError?e.code:'DELIVERY_FAILED';
  retry=e instanceof FormDeliveryError&&e.retryable&&job.attempts<5;
  status=error==='BRIDGE_NOT_CONFIGURED'?'BLOCKED':retry?'PENDING':'FAILED';
 }
 const saved=await GoogleFormSubmission.updateOne({_id:job._id,status:'SENDING',leaseToken},{$set:{
  status,lastError:error??null,leaseUntil:null,leaseToken:null,
  ...(delivery?{receipt:delivery.receipt,submittedAt:new Date()}:{}),
  ...(delivery?.document?{driveFileId:delivery.document.id,driveFileUrl:delivery.document.url,driveFileSha256:delivery.document.sha256}:{}),
  ...(retry?{nextAttemptAt:new Date(Date.now()+Math.min(3600000,30000*2**job.attempts))}:{})
 }});
 if(saved.modifiedCount)await AuditLog.create({application:job.application,event:'GOOGLE_FORM_'+status,details:{submission:job._id,errorCode:error}});
 return true;
}
export function startGoogleFormWorker(){
 let busy=false;
 const tick=async()=>{if(busy)return;busy=true;try{await processGoogleFormOnce();}catch{logger.error({event:'GOOGLE_FORM_WORKER_ERROR'},'Form gönderim işi işlenemedi.');}finally{busy=false;}};
 const timer=setInterval(()=>void tick(),15000);timer.unref();void tick();
 return ()=>clearInterval(timer);
}
