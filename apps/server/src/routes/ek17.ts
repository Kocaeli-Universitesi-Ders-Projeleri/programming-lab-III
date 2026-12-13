import {Router} from 'express';
import mongoose from 'mongoose';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {z} from 'zod';
import {authenticate,authorize} from '../middleware/auth.js';
import {adminWriteLimit,admitHeavyWork,withHeavyWork} from '../middleware/rateLimits.js';
import {objectIdSchema} from '../middleware/requestValidation.js';
import {loadEk17Rows} from '../services/ek17Eligibility.js';
import {buildEk17Files,packageEk17} from '../services/ek17Workbook.js';
import {saveEk17Output} from '../services/ek17Storage.js';
import {AuditLog} from '../models/auth.js';
import {HttpError} from '../utils/httpError.js';
export const ek17Routes=Router();
const selection=z.object({id:objectIdSchema,version:z.number().int().min(1).max(1000000000),givenName:z.string().trim().min(1).max(500),familyName:z.string().trim().min(1).max(500)}).strict();
const input=z.object({applications:z.array(selection).min(1).max(100)}).strict().refine(v=>new Set(v.applications.map(a=>a.id.toLowerCase())).size===v.applications.length);
ek17Routes.post('/admin/ek17',authenticate,authorize('ROLE_ADMIN'),adminWriteLimit,admitHeavyWork,withHeavyWork(async(req,res)=>{
  const parsed=input.safeParse(req.body);if(!parsed.success)throw new HttpError(400,'1–100 farklı başvuru, güncel sürüm ve doğrulanmış ad/soyad seçin.');
  const session=await mongoose.startSession();let rows:Awaited<ReturnType<typeof loadEk17Rows>>=[];
  try{await session.withTransaction(async()=>{rows=await loadEk17Rows(parsed.data.applications,session);},{readConcern:{level:'snapshot'}});}finally{await session.endSession();}
  let template:Buffer;
  try{template=await readFile(fileURLToPath(new URL('../../../../ek-17.xlsx',import.meta.url)));}catch{throw new HttpError(503,'Orijinal Ek-17 şablonu okunamadı.');}
  const files=await buildEk17Files(template,rows),output=await packageEk17(files);
  let name:string;
  const includesTest = rows.some(row => row.testApproval);
  try{name=await saveEk17Output(output.bytes,output.extension,includesTest);}catch{throw new HttpError(503,'Ek-17 güvenli çıktı dizinine kaydedilemedi.');}
  await AuditLog.create({user:req.authUser!.id,event:'EK17_EXPORTED',details:{applications:rows.map(r=>r.id),fileCount:files.length,output:name},ip:req.ip});
  res.setHeader('Cache-Control','no-store');res.attachment(name);res.type(output.mime);res.send(output.bytes);
}));
