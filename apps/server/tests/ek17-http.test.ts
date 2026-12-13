import express from 'express';
import request from 'supertest';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
vi.mock('../src/middleware/auth.js',async original=>({...await original<any>(),authenticate:(req:any,res:any,next:any)=>{const role=req.headers['x-role'];if(!role)return res.sendStatus(401);req.authUser={id:'0123456789abcdef01234567',role};next();}}));
vi.mock('../src/services/ek17Eligibility.js',()=>({loadEk17Rows:vi.fn()}));
vi.mock('../src/services/ek17Storage.js',()=>({saveEk17Output:vi.fn()}));
vi.mock('../src/services/ek17Workbook.js',()=>({buildEk17Files:vi.fn(),packageEk17:vi.fn()}));
import mongoose from 'mongoose';
import {ek17Routes} from '../src/routes/ek17.js';
import {loadEk17Rows} from '../src/services/ek17Eligibility.js';
import {saveEk17Output} from '../src/services/ek17Storage.js';
import {buildEk17Files,packageEk17} from '../src/services/ek17Workbook.js';
import {AuditLog} from '../src/models/auth.js';
const app=express();app.use(express.json());app.use(ek17Routes);app.use((e:any,_q:any,r:any,_n:any)=>r.status(e.status||500).json({message:e.message}));
const selected={id:'0123456789abcdef01234568',version:1,givenName:'Sentetik',familyName:'Öğrenci'};
let session:any,bytes:Buffer;
beforeEach(()=>{
 session={withTransaction:vi.fn(async(cb:any)=>cb()),endSession:vi.fn(async()=>{})};
 vi.spyOn(mongoose,'startSession').mockResolvedValue(session);vi.spyOn(AuditLog,'create').mockResolvedValue({} as any);
 bytes=Buffer.from('isolated-output');
 vi.mocked(loadEk17Rows).mockResolvedValue([{id:selected.id}] as any);
 vi.mocked(buildEk17Files).mockResolvedValue([{name:'one.xlsx',bytes}]);
 vi.mocked(packageEk17).mockResolvedValue({bytes,extension:'xlsx',mime:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
 vi.mocked(saveEk17Output).mockResolvedValue('ek17-synthetic.xlsx');
});
afterEach(()=>{vi.restoreAllMocks();vi.clearAllMocks();});
function send(body:any,role='ROLE_ADMIN'){return request(app).post('/admin/ek17').set('x-role',role).send(body);}
it('unauthenticated and student requests never export',async()=>{
 expect((await request(app).post('/admin/ek17').send({applications:[selected]})).status).toBe(401);
 expect((await send({applications:[selected]},'ROLE_STUDENT')).status).toBe(403);expect(loadEk17Rows).not.toHaveBeenCalled();
});
it.each([[],[selected,selected],[{...selected,version:0}],[{...selected,givenName:''}],Array.from({length:101},()=>selected)])('invalid or duplicate selection is rejected',async applications=>{
 expect((await send({applications})).status).toBe(400);expect(loadEk17Rows).not.toHaveBeenCalled();expect(saveEk17Output).not.toHaveBeenCalled();
});
it('only exports after full eligibility check in snapshot transaction, saves separately and attaches download',async()=>{
 const r=await send({applications:[selected]});
 expect(r.status).toBe(200);expect(r.headers['cache-control']).toBe('no-store');expect(r.headers['content-disposition']).toContain('ek17-synthetic.xlsx');
 expect(session.withTransaction).toHaveBeenCalledWith(expect.any(Function),{readConcern:{level:'snapshot'}});
 expect(loadEk17Rows).toHaveBeenCalledWith([selected],session);expect(saveEk17Output).toHaveBeenCalledWith(bytes,'xlsx',false);expect(session.endSession).toHaveBeenCalledOnce();
});
it('invalid member prevents any output; storage errors never produce a successful response',async()=>{
 vi.mocked(loadEk17Rows).mockRejectedValueOnce(Object.assign(new Error('ineligible'),{status:409}));
 expect((await send({applications:[selected]})).status).toBe(409);expect(saveEk17Output).not.toHaveBeenCalled();
 vi.mocked(saveEk17Output).mockRejectedValueOnce(new Error('private path'));
 const r=await send({applications:[selected]});expect(r.status).toBe(503);expect(r.body.message).not.toContain('private path');
});
