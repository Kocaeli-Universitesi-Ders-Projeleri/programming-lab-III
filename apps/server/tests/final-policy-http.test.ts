import express from 'express';
import request from 'supertest';
import { afterEach, expect, it, vi } from 'vitest';
vi.mock('../src/middleware/auth.js',()=>({authenticate:(req:any,_res:any,next:any)=>{req.authUser={id:'0123456789abcdef01234567',role:'ROLE_ADMIN'};next();},authorize:()=> (_req:any,_res:any,next:any)=>next()}));
vi.mock('../src/services/comparisonReports.js',()=>({generateComparison:vi.fn(),readComparison:vi.fn(async()=>({state:'CURRENT',approvalEligible:true})),requireCurrentComparison:vi.fn(async()=>{})}));
vi.mock('../src/services/buildApplicationReport.js',()=>({buildApplicationReport:vi.fn()}));
import mongoose from 'mongoose';
import { applicationRoutes } from '../src/routes/applications.js';
import { Application,ValidationReport } from '../src/models/application.js';
import { GoogleFormSubmission } from '../src/models/GoogleFormSubmission.js';
import { AuditLog } from '../src/models/auth.js';
import { buildApplicationReport } from '../src/services/buildApplicationReport.js';
import { validationConfigHash } from '../src/services/validationPolicy.js';
import { loadValidationOptions } from '../src/config/validation.js';
import { ENGINE_VERSION } from '../src/validators/ValidationEngine.js';
const app=express();app.use(express.json());app.use(applicationRoutes);app.use((error:any,_req:any,res:any,_next:any)=>res.status(error.status||500).json({message:error.message}));
const id='0123456789abcdef01234568';
afterEach(()=>vi.restoreAllMocks());
async function setup(stale:boolean){
  const options=await loadValidationOptions();
  const report={policy:stale?'VIZE':'FINAL',engineVersion:ENGINE_VERSION,engineComplete:true,readyForApproval:true,validationConfigHash:validationConfigHash(options),issues:[],pending:[]};
  vi.spyOn(Application,'findOne').mockResolvedValue({_id:id,status:'UNDER_REVIEW',student:id,version:1,manualChecks:{},data:{}} as any);
  vi.spyOn(ValidationReport,'findOne').mockReturnValue({session:()=>({lean:async()=>report}),lean:async()=>report} as any);
  vi.spyOn(mongoose,'startSession').mockResolvedValue({withTransaction:async(cb:any)=>cb(),endSession:async()=>{}} as any);
  const write=vi.spyOn(Application,'updateOne').mockResolvedValue({modifiedCount:1} as any);
  vi.spyOn(GoogleFormSubmission,'init').mockResolvedValue(GoogleFormSubmission);
  vi.spyOn(GoogleFormSubmission,'updateOne').mockResolvedValue({modifiedCount:1} as any);
  vi.spyOn(ValidationReport,'updateOne').mockResolvedValue({modifiedCount:1} as any);
  vi.spyOn(AuditLog,'create').mockResolvedValue([] as any);
  vi.mocked(buildApplicationReport).mockResolvedValue(report as any);
  return write;
}
it('doğrudan onay isteği eski VIZE raporunu atlayamaz; kayıt yazılmaz',async()=>{
  const write=await setup(true);const response=await request(app).patch('/admin/applications/'+id+'/status').send({status:'APPROVED'});
  expect(response.status).toBe(409);expect(response.body.message).toContain('yeniden doğrulayın');expect(write).not.toHaveBeenCalled();
});
it('yeniden doğrulanmış FINAL raporu mevcut geçiş akışından onaylanır',async()=>{
  const write=await setup(false);const response=await request(app).patch('/admin/applications/'+id+'/status').send({status:'APPROVED'});
  expect(response.status).toBe(200);expect(response.body.status).toBe('COMPLETED');expect(write).toHaveBeenCalledOnce();
});
it('eski rapor GET isteğinde onaya hazır gösterilmez',async()=>{
  await setup(true);const response=await request(app).get('/applications/'+id+'/report');
  expect(response.status).toBe(200);expect(response.body.policyStale).toBe(true);expect(response.body.readyForApproval).toBe(false);
});
