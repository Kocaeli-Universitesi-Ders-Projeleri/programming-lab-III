import express from 'express';
import request from 'supertest';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
vi.mock('../src/middleware/auth.js',async original=>({...await original<any>(),authenticate:(req:any,res:any,next:any)=>{req.authUser={id:'0123456789abcdef01234567',role:req.headers['x-role']||'ROLE_STUDENT'};next();}}));
vi.mock('../src/services/applicationListSummaries.js',()=>({applicationListSummaries:vi.fn(async items=>items)}));
import {applicationRoutes} from '../src/routes/applications.js';
import {Application} from '../src/models/application.js';
import {validateQuery} from '../src/middleware/requestValidation.js';
const app=express();app.use(validateQuery);app.use(applicationRoutes);app.use((e:any,_q:any,r:any,_n:any)=>r.status(e.status||500).json({message:e.message}));
let chain:any;
beforeEach(()=>{
 chain={select:vi.fn().mockReturnThis(),populate:vi.fn().mockReturnThis(),sort:vi.fn().mockReturnThis(),skip:vi.fn().mockReturnThis(),limit:vi.fn().mockReturnThis(),lean:async()=>[]};
 vi.spyOn(Application,'find').mockReturnValue(chain);
 vi.spyOn(Application,'countDocuments').mockResolvedValue(0);
 vi.spyOn(Application,'aggregate').mockReturnValue({option:async()=>[{items:[],total:[]}]} as any);
});
afterEach(()=>vi.restoreAllMocks());
it('student list is owner-scoped and cannot accept admin name/year filters or read completed admin route',async()=>{
 expect((await request(app).get('/students/me/applications')).status).toBe(200);
 expect(Application.find).toHaveBeenCalledWith(expect.objectContaining({student:'0123456789abcdef01234567',deletedAt:null}));
 expect((await request(app).get('/students/me/applications?academicYear=2026-2027')).status).toBe(400);
 expect((await request(app).get('/admin/applications/completed')).status).toBe(403);
});
it('completed Google filter returning no IDs cannot broaden the query or honor conflicting INVALID status',async()=>{
 const r=await request(app).get('/admin/applications/completed?googleFormStatus=NOT_CREATED&status=INVALID').set('x-role','ROLE_ADMIN');
 expect(r.status).toBe(200);expect(r.body).toMatchObject({total:0,items:[]});
 expect(Application.find).toHaveBeenCalledWith(expect.objectContaining({_id:{$in:[]},status:'COMPLETED',deletedAt:null}));
 expect(Application.countDocuments).not.toHaveBeenCalled();
});
it('admin request combines year/end ranges and returns the name/version contract used by Ek-17',async()=>{
 const r=await request(app).get('/admin/applications?academicYear=2026-2027&endFrom=2026-07-01&endTo=2026-08-31').set('x-role','ROLE_ADMIN');
 expect(r.status).toBe(200);expect(r.headers['cache-control']).toBe('no-store');
 expect(Application.find).toHaveBeenCalledWith(expect.objectContaining({$and:[{'data.academicYear':'2026-2027'},{'data.endDate':{$gte:'2026-07-01',$lte:'2026-08-31'}}]}));
 const projection=chain.select.mock.calls[0][0].split(' ');expect(projection).toContain('version');expect(projection).toContain('data.name');
});
