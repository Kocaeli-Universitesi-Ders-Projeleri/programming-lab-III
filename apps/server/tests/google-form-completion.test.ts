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
import {env} from '../src/config/env.js';
const app=express();app.use(express.json());app.use(applicationRoutes);app.use((e:any,_q:any,r:any,_n:any)=>r.status(e.status||500).json({message:e.message}));
const id='0123456789abcdef01234568';
const originalMode = { enabled: env.ALLOW_TEST_APPROVALS, environment: env.NODE_ENV };
afterEach(()=>{
 env.ALLOW_TEST_APPROVALS = originalMode.enabled;
 env.NODE_ENV = originalMode.environment;
 vi.restoreAllMocks();vi.clearAllMocks();
});
async function setup(status='APPROVED'){
 const options=await loadValidationOptions();
 const report={policy:'FINAL',engineVersion:ENGINE_VERSION,engineComplete:true,readyForApproval:true,validationConfigHash:validationConfigHash(options),issues:[],pending:[]};
 const record={_id:id,status,student:id,version:1,formVersion:1,manualChecks:{},data:{name:'Sentetik İpek Öğrenci'}};
 const session={withTransaction:async(cb:any)=>cb(),endSession:async()=>{}};
 vi.spyOn(Application,'findOne').mockResolvedValue(record as any);
 vi.spyOn(ValidationReport,'findOne').mockReturnValue({session:()=>({lean:async()=>report})} as any);
 vi.spyOn(GoogleFormSubmission,'init').mockResolvedValue(GoogleFormSubmission);
 vi.spyOn(mongoose,'startSession').mockResolvedValue(session as any);
 vi.spyOn(Application,'updateOne').mockResolvedValue({modifiedCount:1} as any);
 vi.spyOn(ValidationReport,'updateOne').mockResolvedValue({modifiedCount:1} as any);
 const saveAudit = vi.spyOn(AuditLog.prototype, '$save').mockImplementation(async function (this: InstanceType<typeof AuditLog>) {
   return this;
 });
 vi.mocked(buildApplicationReport).mockResolvedValue(report as any);
 return {record,session,saveAudit};
}
it.each([['UNDER_REVIEW', 'APPROVED'], ['APPROVED', 'COMPLETED']])('completion from %s creates the outbox job in the same transaction',async(status, next)=>{
 const {record,session,saveAudit}=await setup(status);const r=await request(app).patch('/admin/applications/'+id+'/status').send({status:next});
 expect(r.status).toBe(200);expect(enqueueGoogleForm).toHaveBeenCalledWith(record,session);expect(r.body).toEqual({status:'COMPLETED'});
 const states = status === 'UNDER_REVIEW' ? ['APPROVED', 'COMPLETED'] : ['COMPLETED'];
 expect(Application.updateOne).toHaveBeenCalledWith(expect.anything(), {
   $set: expect.objectContaining({ status: 'COMPLETED' }), $inc: { version: 1 },
   $push: { history: { $each: states.map(status => expect.objectContaining({ status })) } },
 }, { session });
 expect(saveAudit.mock.contexts.map(audit => audit.event)).toEqual(states.map(state => 'APPLICATION_STATUS_' + state));
 expect(saveAudit).toHaveBeenCalledWith(expect.objectContaining({ session }));
});
it('repeated completion cannot enqueue another job',async()=>{
 await setup('COMPLETED');const r=await request(app).patch('/admin/applications/'+id+'/status').send({status:'COMPLETED'});
 expect(r.status).toBe(409);expect(enqueueGoogleForm).not.toHaveBeenCalled();
});
it('saves the confirmed name parts in the completion transaction and rejects mismatched names',async()=>{
 const {session}=await setup('UNDER_REVIEW');
 const endpoint='/admin/applications/'+id+'/status';
 const confirmedName={givenName:'Sentetik İpek',familyName:'Öğrenci'};
 const rejected=await request(app).patch(endpoint).send({status:'APPROVED',confirmedName:{...confirmedName,familyName:'Farklı'}});
 expect(rejected.status).toBe(400);
 expect(Application.updateOne).not.toHaveBeenCalled();
 const accepted=await request(app).patch(endpoint).send({status:'APPROVED',confirmedName});
 expect(accepted.status).toBe(200);
 expect(Application.updateOne).toHaveBeenCalledWith(expect.anything(),expect.objectContaining({
   $set:expect.objectContaining({status:'COMPLETED',confirmedName}),
 }),{session});
});
it.each(['UNDER_REVIEW', 'INVALID'])('test completion from %s saves the failing report and queues a test delivery', async status => {
 const {record,session,saveAudit} = await setup(status);
 env.ALLOW_TEST_APPROVALS = true;
 vi.mocked(buildApplicationReport).mockResolvedValue({ policy: 'FINAL', engineComplete: true, readyForApproval: false, issues: ['Veri eksik'], calculatedDays: null } as any);
 const response = await request(app).patch('/admin/applications/'+id+'/status').send({ status: 'APPROVED', testApproval: true, note: 'Sentetik veri testi' });
 expect(response.status).toBe(200);
 expect(response.body).toEqual({ status: 'COMPLETED' });
 expect(Application.updateOne).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ $set: { status: 'COMPLETED', testApproval: true, calculatedDays: null } }), { session });
 expect(ValidationReport.updateOne).toHaveBeenCalledWith(expect.anything(), { $set: expect.objectContaining({ readyForApproval: false, issues: ['Veri eksik'] }) }, { upsert: true, session });
 expect(enqueueGoogleForm).toHaveBeenCalledWith(record,session,{testDelivery:true});
 const states = status === 'INVALID' ? ['UNDER_REVIEW', 'APPROVED', 'COMPLETED'] : ['APPROVED', 'COMPLETED'];
 expect(saveAudit.mock.contexts.map(audit => audit.event)).toEqual(states.map(state => 'APPLICATION_STATUS_' + state));
 expect(saveAudit.mock.contexts.map(audit => audit.details?.reason)).toEqual(states.map(() => 'Sentetik veri testi'));
});
it.each([false,true])('test completion with a Google Form address accepts optional name confirmation (%s)', async withName => {
 const {record,session}=await setup('UNDER_REVIEW');
 Object.assign(record,{googleFormUrl:'https://forms.gle/synthetic'});
 env.ALLOW_TEST_APPROVALS=true;
 const approval={status:'APPROVED',testApproval:true,note:'Sentetik veri testi'};
 const confirmedName={givenName:'Sentetik İpek',familyName:'Öğrenci'};
 expect((await request(app).patch('/admin/applications/'+id+'/status').send({...approval,...(withName?{confirmedName}:{})})).status).toBe(200);
 expect(Application.updateOne).toHaveBeenCalledWith(expect.anything(),expect.objectContaining({$set:expect.objectContaining({testApproval:true,...(withName?{confirmedName}:{})})}),{session});
 if(!withName)expect(vi.mocked(Application.updateOne).mock.calls[0]![1]).not.toHaveProperty('$set.confirmedName');
 expect(enqueueGoogleForm).toHaveBeenCalledWith(record,session,{testDelivery:true});
});
it('requires an explicit reason and the test approval setting in production', async () => {
 await setup('UNDER_REVIEW');
 env.NODE_ENV = 'production';
 env.ALLOW_TEST_APPROVALS = true;
 const approval = { status: 'APPROVED', testApproval: true };
 expect((await request(app).patch('/admin/applications/'+id+'/status').send(approval)).status).toBe(400);
 env.ALLOW_TEST_APPROVALS = false;
 expect((await request(app).patch('/admin/applications/'+id+'/status').send({ ...approval, note: 'Test' })).status).toBe(403);
 expect(Application.updateOne).not.toHaveBeenCalled();
});
it.each(['UNDER_REVIEW', 'INVALID', 'APPROVED'])('production demo completes %s and creates a Google Form test job', async status => {
 const {record,session,saveAudit} = await setup(status);
 env.NODE_ENV = 'production';
 env.ALLOW_TEST_APPROVALS = true;
 Object.assign(record, { googleFormUrl: 'https://forms.gle/synthetic', populate: async () => record, toJSON: () => ({ _id: id, status }) });
 vi.mocked(buildApplicationReport).mockResolvedValue({ policy: 'FINAL', engineComplete: true, readyForApproval: false, issues: ['Veri eksik'], calculatedDays: null } as any);
 const detail = await request(app).get('/applications/'+id);
 expect(detail.status).toBe(200);
 expect(detail.body).toMatchObject({testApprovalAllowed:true,testDeliveryAllowed:true});
 const response = await request(app).patch('/admin/applications/'+id+'/status').send({status:status === 'APPROVED' ? 'COMPLETED' : 'APPROVED',testApproval:true,note:'Sunum testi'});
 expect(response.status).toBe(200);
 expect(response.body).toEqual({status:'COMPLETED'});
 expect(Application.updateOne).toHaveBeenCalledWith(expect.anything(),expect.objectContaining({$set:{status:'COMPLETED',testApproval:true,calculatedDays:null}}),{session});
 expect(ValidationReport.updateOne).toHaveBeenCalledWith(expect.anything(),{$set:expect.objectContaining({readyForApproval:false,issues:['Veri eksik']})},{upsert:true,session});
 expect(saveAudit.mock.contexts.every(audit=>audit.details?.reason==='Sunum testi')).toBe(true);
 expect(enqueueGoogleForm).toHaveBeenCalledWith(record,session,{testDelivery:true});
 expect(GoogleFormSubmission.init).toHaveBeenCalledOnce();
});
