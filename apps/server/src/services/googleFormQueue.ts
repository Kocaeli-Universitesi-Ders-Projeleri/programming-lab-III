import { randomUUID } from 'node:crypto';
import mongoose, { type ClientSession } from 'mongoose';
import { internshipCompany, internshipIdentity, matchesStudentName } from '@kou/shared';
import { GoogleFormSubmission } from '../models/GoogleFormSubmission.js';
import { Application } from '../models/application.js';
import { AuditLog } from '../models/auth.js';
import { bridgeConfigured,deliverGoogleForm,FormDeliveryError } from './googleFormBridge.js';
import { logger } from '../config/logger.js';
export async function enqueueGoogleForm(record:any,session:ClientSession){
 await GoogleFormSubmission.updateOne({application:record._id},{$setOnInsert:{
  application:record._id,requestId:String(record._id),sourceVersion:record.formVersion??1,
  formUrl:record.googleFormUrl??null,payload:record.data,status:'PENDING',attempts:0,nextAttemptAt:new Date()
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
 ]},{$set:{status:'SENDING',leaseToken,leaseUntil:new Date(Date.now()+120000),lastAttemptAt:now},$inc:{attempts:1}},{new:true}).select('+payload');
 if(!job)return false;
 let status='FAILED',error:string|undefined,receipt:string|undefined;
 let retry=false;
 try{
  const record=await Application.findOne({_id:job.application,deletedAt:null,status:'COMPLETED'}).select('formVersion testApproval calculatedDays confirmedName').lean();
  if(!record)throw new FormDeliveryError('APPLICATION_NOT_COMPLETED');
  if(record.testApproval)throw new FormDeliveryError('TEST_APPLICATION');
  if((record.formVersion??1)!==job.sourceVersion)throw new FormDeliveryError('SOURCE_CHANGED');
  if(!job.formUrl)throw new FormDeliveryError('FORM_URL_REQUIRED');
  const data = job.payload;
  const confirmedName = matchesStudentName(data.name, record.confirmedName) ? record.confirmedName : undefined;
  receipt=await deliverGoogleForm({requestId:job.requestId,formUrl:job.formUrl,data:{
    ...data,
    givenName: confirmedName?.givenName ?? null,
    familyName: confirmedName?.familyName ?? null,
    calculatedDays: record.calculatedDays ?? null,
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
  ...(receipt?{receipt,submittedAt:new Date()}:{}),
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
