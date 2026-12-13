import express from 'express';
import request from 'supertest';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
vi.mock('../src/middleware/auth.js',async original=>({...await original<any>(),authenticate:(req:any,res:any,next:any)=>{if(!req.headers['x-role'])return res.sendStatus(401);req.authUser={id:'0123456789abcdef01234567',role:req.headers['x-role']};next();}}));
import {adminReportRoutes} from '../src/routes/adminReports.js';
import {validateQuery} from '../src/middleware/requestValidation.js';
import {Application,ValidationReport} from '../src/models/application.js';
import {loadValidationOptions} from '../src/config/validation.js';
import {validationConfigHash} from '../src/services/validationPolicy.js';
import {ENGINE_VERSION} from '../src/validators/ValidationEngine.js';
const app=express();app.use(validateQuery);app.use(adminReportRoutes);app.use((e:any,_q:any,r:any,_n:any)=>r.status(e.status||500).json({message:e.message}));
let rows:any[],cursor:any;
beforeEach(async()=>{
 rows=[{_id:'0123456789abcdef01234568',status:'COMPLETED',data:{academicYear:'2026-2027'}}];
 cursor={close:vi.fn(async()=>{}),async *[Symbol.asyncIterator](){for(const row of rows)yield row;}};
 vi.spyOn(Application,'aggregate').mockReturnValue({option:()=>({cursor:()=>cursor})} as any);
 const options=await loadValidationOptions();
 vi.spyOn(ValidationReport,'find').mockReturnValue({select:()=>({maxTimeMS:()=>({lean:async()=>[{application:rows[0]?._id,policy:'FINAL',engineVersion:ENGINE_VERSION,engineComplete:true,validationConfigHash:validationConfigHash(options),results:[{valid:true,kind:'passed',severity:'info',blocking:true}]}]})})} as any);
});
afterEach(()=>vi.restoreAllMocks());
it('unauthenticated/student cannot read aggregate reports',async()=>{
 expect((await request(app).get('/admin/reports/applications')).status).toBe(401);
 expect((await request(app).get('/admin/reports/applications').set('x-role','ROLE_STUDENT')).status).toBe(403);
 expect(Application.aggregate).not.toHaveBeenCalled();
});
it.each(['?academicYear=2026-2028','?endFrom=2026-09-01&endTo=2026-08-01','?page=1','?name[$ne]=x'])('invalid filters are rejected before reading %s',async query=>{
 expect((await request(app).get('/admin/reports/applications'+query).set('x-role','ROLE_ADMIN')).status).toBe(400);
 expect(Application.aggregate).not.toHaveBeenCalled();
});
it('reads only, returns database-derived totals and closes cursor without changing applications',async()=>{
 const write=vi.spyOn(Application,'updateOne');
 const r=await request(app).get('/admin/reports/applications?academicYear=2026-2027').set('x-role','ROLE_ADMIN');
 expect(r.status).toBe(200);expect(r.headers['cache-control']).toBe('no-store');
 expect(r.body).toMatchObject({total:1,completed:1,assessed:1,unassessed:0,byAcademicYearAndStatus:[{academicYear:'2026-2027',status:'COMPLETED',count:1}]});
 expect(write).not.toHaveBeenCalled();expect(cursor.close).toHaveBeenCalledOnce();
});
it('empty results return zero rather than fabricated data; DB failure does not return partial counts',async()=>{
 rows=[];let r=await request(app).get('/admin/reports/applications').set('x-role','ROLE_ADMIN');
 expect(r.status).toBe(200);expect(r.body.total).toBe(0);
 rows=[{_id:'synthetic',status:'INVALID'}];vi.mocked(ValidationReport.find).mockImplementation(()=>{throw new Error('synthetic database error');});
 r=await request(app).get('/admin/reports/applications').set('x-role','ROLE_ADMIN');
 expect(r.status).toBe(500);expect(r.body.total).toBeUndefined();expect(cursor.close).toHaveBeenCalledTimes(2);
});

it('oversized report fails explicitly and never returns truncated counts',async()=>{
 rows=Array.from({length:50001},()=>({_id:'0123456789abcdef01234568',status:'COMPLETED'}));
 const r=await request(app).get('/admin/reports/applications').set('x-role','ROLE_ADMIN');
 expect(r.status).toBe(413);expect(r.body.total).toBeUndefined();expect(cursor.close).toHaveBeenCalledOnce();
});
