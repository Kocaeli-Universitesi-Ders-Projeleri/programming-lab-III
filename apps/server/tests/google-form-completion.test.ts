import express from 'express';
import request from 'supertest';
import {afterEach,expect,it,vi} from 'vitest';
vi.mock('../src/middleware/auth.js',()=>({authenticate:(req:any,_res:any,next:any)=>{req.authUser={id:'0123456789abcdef01234567',role:'ROLE_ADMIN'};next();},authorize:()=> (_req:any,_res:any,next:any)=>next()}));
vi.mock('../src/services/comparisonReports.js',()=>({generateComparison:vi.fn(),readComparison:vi.fn(),requireCurrentComparison:vi.fn(async()=>{})}));
vi.mock('../src/services/buildApplicationReport.js',()=>({buildApplicationReport:vi.fn()}));
vi.mock('../src/services/googleFormQueue.js',()=>({enqueueGoogleForm:vi.fn()}));
import mongoose from 'mongoose';
import {applicationRoutes} from '../src/routes/applications.js';
import {Application,ValidationReport} from '../src/models/application.js';
import {GoogleFormSubmission} from '../src/models/GoogleFormSubmission.js';
import {AuditLog} from '../src/models/auth.js';
import {enqueueGoogleForm} from '../src/services/googleFormQueue.js';
import {buildApplicationReport} from '../src/services/buildApplicationReport.js';
import {validationConfigHash} from '../src/services/validationPolicy.js';
import {loadValidationOptions} from '../src/config/validation.js';
import {ENGINE_VERSION} from '../src/validators/ValidationEngine.js';
const app=express();app.use(express.json());app.use(applicationRoutes);app.use((e:any,_q:any,r:any,_n:any)=>r.status(e.status||500).json({message:e.message}));
const id='0123456789abcdef01234568';
afterEach(()=>{vi.restoreAllMocks();vi.clearAllMocks();});
async function setup(status='APPROVED'){
 const options=await loadValidationOptions();
 const report={policy:'FINAL',engineVersion:ENGINE_VERSION,engineComplete:true,readyForApproval:true,validationConfigHash:validationConfigHash(options),issues:[],pending:[]};
 const record={_id:id,status,student:id,version:1,formVersion:1,manualChecks:{},data:{}};
 const session={withTransaction:async(cb:any)=>cb(),endSession:async()=>{}};
 vi.spyOn(Application,'findOne').mockResolvedValue(record as any);
 vi.spyOn(ValidationReport,'findOne').mockReturnValue({session:()=>({lean:async()=>report})} as any);
 vi.spyOn(GoogleFormSubmission,'init').mockResolvedValue(GoogleFormSubmission);
 vi.spyOn(mongoose,'startSession').mockResolvedValue(session as any);
 vi.spyOn(Application,'updateOne').mockResolvedValue({modifiedCount:1} as any);
 vi.spyOn(ValidationReport,'updateOne').mockResolvedValue({modifiedCount:1} as any);
 vi.spyOn(AuditLog,'create').mockResolvedValue([] as any);
 vi.mocked(buildApplicationReport).mockResolvedValue(report as any);
 return {record,session};
}
it('completion creates the outbox job in the same transaction without calling Google',async()=>{
 const {record,session}=await setup();const r=await request(app).patch('/admin/applications/'+id+'/status').send({status:'COMPLETED'});
 expect(r.status).toBe(200);expect(enqueueGoogleForm).toHaveBeenCalledWith(record,session);expect(r.body).toEqual({status:'COMPLETED'});
});
it('repeated completion cannot enqueue another job',async()=>{
 await setup('COMPLETED');const r=await request(app).patch('/admin/applications/'+id+'/status').send({status:'COMPLETED'});
 expect(r.status).toBe(409);expect(enqueueGoogleForm).not.toHaveBeenCalled();
});
