import express from 'express';
import request from 'supertest';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
vi.mock('../src/middleware/auth.js',async original=>({...await original<any>(),authenticate:(req:any,_res:any,next:any)=>{req.authUser={id:'0123456789abcdef01234567',role:req.headers['x-role']||'ROLE_STUDENT'};next();}}));
vi.mock('../src/services/googleFormBridge.js',()=>({bridgeConfigured:()=>false}));
import mongoose from 'mongoose';
import {googleFormRoutes} from '../src/routes/googleForms.js';
import {Application} from '../src/models/application.js';
import {GoogleFormSubmission} from '../src/models/GoogleFormSubmission.js';
import {AuditLog} from '../src/models/auth.js';
import {env} from '../src/config/env.js';
const app=express();app.use(express.json());app.use(googleFormRoutes);app.use((e:any,_q:any,r:any,_n:any)=>r.status(e.status||500).json({message:e.message}));
const id='0123456789abcdef01234568',url='https://forms.gle/synthetic';
let record:any,job:any,session:any,appWrite:any,jobWrite:any;
const originalMode={enabled:env.ALLOW_TEST_APPROVALS,environment:env.NODE_ENV};
beforeEach(()=>{
 record={_id:id,student:'0123456789abcdef01234567',version:1,formVersion:1,status:'COMPLETED'};
 job={_id:id,status:'FAILED',sourceVersion:1};
 session={withTransaction:async(cb:any)=>cb(),endSession:vi.fn()};
 vi.spyOn(mongoose,'startSession').mockResolvedValue(session);
 vi.spyOn(Application,'findOne').mockImplementation(async()=>record);
 appWrite=vi.spyOn(Application,'updateOne').mockResolvedValue({modifiedCount:1} as any);
 vi.spyOn(GoogleFormSubmission,'findOne').mockImplementation(()=>({session:async()=>job,select:()=>({lean:async()=>job})}) as any);
 vi.spyOn(GoogleFormSubmission,'init').mockResolvedValue(GoogleFormSubmission);
 jobWrite=vi.spyOn(GoogleFormSubmission,'updateOne').mockResolvedValue({modifiedCount:1} as any);
 vi.spyOn(AuditLog,'create').mockResolvedValue([] as any);
});
afterEach(()=>{env.ALLOW_TEST_APPROVALS=originalMode.enabled;env.NODE_ENV=originalMode.environment;vi.restoreAllMocks();});
it('student ownership is included in the query and unavailable records return 404',async()=>{
 record=null;const r=await request(app).get('/applications/'+id+'/google-form');
 expect(r.status).toBe(404);expect(Application.findOne).toHaveBeenCalledWith(expect.objectContaining({student:'0123456789abcdef01234567',deletedAt:null}));
});
it('GET exposes no payload and never declares configured service',async()=>{
 const r=await request(app).get('/applications/'+id+'/google-form');
 expect(r.status).toBe(200);expect(r.body.configured).toBe(false);expect(r.headers['cache-control']).toBe('no-store');
});
it('student cannot retry and admin cannot change the student URL endpoint',async()=>{
 expect((await request(app).post('/admin/applications/'+id+'/google-form/retry').send({reason:'Synthetic retry'})).status).toBe(403);
 expect((await request(app).put('/applications/'+id+'/google-form').set('x-role','ROLE_ADMIN').send({url})).status).toBe(403);
 expect(jobWrite).not.toHaveBeenCalled();expect(appWrite).not.toHaveBeenCalled();
});
it('invalid URLs do not write; a completed record is locked',async()=>{
 expect((await request(app).put('/applications/'+id+'/google-form').send({url:'https://attacker.example/forms/a'})).status).toBe(400);
 expect(appWrite).not.toHaveBeenCalled();appWrite.mockResolvedValue({modifiedCount:0});
 expect((await request(app).put('/applications/'+id+'/google-form').send({url})).status).toBe(409);
 expect(jobWrite).not.toHaveBeenCalled();
});
it('admin retry queues only the same job and preserves completion status',async()=>{
 const r=await request(app).post('/admin/applications/'+id+'/google-form/retry').set('x-role','ROLE_ADMIN').send({reason:'Synthetic retry reason',url});
 expect(r.status).toBe(202);
 expect(jobWrite).toHaveBeenCalledWith({_id:id,status:'FAILED'},{$set:expect.objectContaining({status:'PENDING',formUrl:url})},{session});
 expect(appWrite.mock.calls[0][1]).toEqual({$inc:{version:1}});
});
it('admin retry can supply matching name parts for an older completed application',async()=>{
 record.data={name:'Sentetik İpek Öğrenci'};
 const confirmedName={givenName:'Sentetik İpek',familyName:'Öğrenci'};
 const r=await request(app).post('/admin/applications/'+id+'/google-form/retry').set('x-role','ROLE_ADMIN').send({reason:'Synthetic retry reason',confirmedName});
 expect(r.status).toBe(202);
 expect(appWrite).toHaveBeenCalledWith(expect.objectContaining({status:'COMPLETED'}),{$inc:{version:1},$set:{confirmedName}},{session});
 expect(jobWrite).toHaveBeenCalledWith({_id:id,status:'FAILED'},{$set:expect.objectContaining({status:'PENDING'})},{session});
});
it.each(['SUCCESS','PENDING','SENDING'])('%s cannot be resent',async status=>{
 job.status=status;
 const r=await request(app).post('/admin/applications/'+id+'/google-form/retry').set('x-role','ROLE_ADMIN').send({reason:'Synthetic retry reason'});
 expect(r.status).toBe(409);expect(jobWrite).not.toHaveBeenCalled();
});
it('no backfill is created and changed sources are rejected',async()=>{
 job=null;
 const send=()=>request(app).post('/admin/applications/'+id+'/google-form/retry').set('x-role','ROLE_ADMIN').send({reason:'Synthetic retry reason'});
 expect((await send()).status).toBe(409);
 job={_id:id,status:'FAILED',sourceVersion:2};
 expect((await send()).status).toBe(409);expect(jobWrite).not.toHaveBeenCalled();
});
it('an administrator can explicitly queue an older completed test application only in test-enabled environments',async()=>{
 env.ALLOW_TEST_APPROVALS=true;env.NODE_ENV='production';
 record.testApproval=true;record.data={name:'Sentetik İpek Öğrenci'};record.googleFormUrl=url;job=null;
 const confirmedName={givenName:'Sentetik İpek',familyName:'Öğrenci'};
 const endpoint='/admin/applications/'+id+'/google-form/retry';
 const body={reason:'Synthetic test delivery',confirmedName,testDelivery:true};
 expect((await request(app).get('/applications/'+id+'/google-form').set('x-role','ROLE_ADMIN')).body.testDeliveryAllowed).toBe(true);
 expect((await request(app).get('/applications/'+id+'/google-form')).body.testDeliveryAllowed).toBe(false);
 expect((await request(app).post(endpoint).set('x-role','ROLE_ADMIN').send({reason:body.reason})).status).toBe(409);
 expect((await request(app).post(endpoint).set('x-role','ROLE_ADMIN').send(body)).status).toBe(202);
 expect(jobWrite).toHaveBeenCalledWith({application:id},{$setOnInsert:expect.objectContaining({testDelivery:true,formUrl:url,requestId:id,status:'PENDING'})},{upsert:true,session,runValidators:true});
 expect(appWrite).toHaveBeenCalledWith(expect.objectContaining({status:'COMPLETED'}),{$inc:{version:1},$set:{confirmedName}},{session});
 env.ALLOW_TEST_APPROVALS=false;
 expect((await request(app).post(endpoint).set('x-role','ROLE_ADMIN').send(body)).status).toBe(409);
 expect(jobWrite).toHaveBeenCalledTimes(1);
});
