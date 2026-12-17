import { afterEach,beforeEach,expect,it,vi } from 'vitest';
vi.mock('../src/services/googleFormBridge.js',async original=>({...await original<any>(),bridgeConfigured:vi.fn(()=>true),deliverGoogleForm:vi.fn()}));
import mongoose from 'mongoose';
import { GoogleFormSubmission } from '../src/models/GoogleFormSubmission.js';
import { Application } from '../src/models/application.js';
import { AuditLog } from '../src/models/auth.js';
import { deliverGoogleForm,FormDeliveryError } from '../src/services/googleFormBridge.js';
import { enqueueGoogleForm,processGoogleFormOnce } from '../src/services/googleFormQueue.js';
const id=new mongoose.Types.ObjectId();
let job:any,update:any;
beforeEach(()=>{
 job={_id:id,application:id,requestId:String(id),sourceVersion:1,formUrl:'https://forms.gle/allowed',payload:{name:'Synthetic'},attempts:1};
 vi.spyOn(mongoose.connection,'readyState','get').mockReturnValue(1);
 vi.spyOn(GoogleFormSubmission,'init').mockResolvedValue(GoogleFormSubmission);
 vi.spyOn(GoogleFormSubmission,'findOneAndUpdate').mockReturnValue({select:async()=>job} as any);
 vi.spyOn(Application,'findOne').mockReturnValue({select:()=>({lean:async()=>({formVersion:1})})} as any);
 update=vi.spyOn(GoogleFormSubmission,'updateOne').mockResolvedValue({modifiedCount:1} as any);
 vi.spyOn(AuditLog,'create').mockResolvedValue([] as any);
});
afterEach(()=>{vi.restoreAllMocks();vi.clearAllMocks();});
it('tamamlama işi tekil başvuru kimliğiyle transaction session içinde oluşturulur',async()=>{
 const session={} as any;await enqueueGoogleForm({_id:id,formVersion:2,googleFormUrl:job.formUrl,data:job.payload},session);
 expect(update).toHaveBeenCalledWith({application:id},expect.objectContaining({$setOnInsert:expect.objectContaining({requestId:String(id),sourceVersion:2})}),expect.objectContaining({upsert:true,session}));
});
it('kuyrukta atomik claim ile SUCCESS ve süresi dolmuş lease hariç tutulur',async()=>{
 job=null;await processGoogleFormOnce();
 const filter=vi.mocked(GoogleFormSubmission.findOneAndUpdate).mock.calls[0]![0];
 expect(JSON.stringify(filter)).not.toContain('SUCCESS');expect(JSON.stringify(filter)).toContain('leaseUntil');expect(deliverGoogleForm).not.toHaveBeenCalled();
});
it('yalnız adaptör makbuz verince başarı/zaman kaydeder; uygulama durumunu değiştirmez',async()=>{
 const state=vi.spyOn(Application,'updateOne');vi.mocked(deliverGoogleForm).mockResolvedValue('google-receipt');
 await processGoogleFormOnce();expect(update).toHaveBeenCalledWith(expect.objectContaining({status:'SENDING',leaseToken:expect.any(String)}),expect.objectContaining({$set:expect.objectContaining({status:'SUCCESS',receipt:'google-receipt',submittedAt:expect.any(Date)})}));
 expect(state).not.toHaveBeenCalled();
});
it('servis yoksa BLOCKED, başvuru COMPLETED kalır',async()=>{
 vi.mocked(deliverGoogleForm).mockRejectedValue(new FormDeliveryError('BRIDGE_NOT_CONFIGURED'));
 const state=vi.spyOn(Application,'updateOne');await processGoogleFormOnce();
 expect(update.mock.calls[0][1].$set.status).toBe('BLOCKED');expect(state).not.toHaveBeenCalled();
});
it('adds the completed Ek-17 values and student contacts to an existing queued snapshot',async()=>{
 job.payload={
   name:'Sentetik İpek Öğrenci',studentNumber:'00123456',phone:'+905550000001',email:'student@example.test',
   identityNumber:'99000000001',nationality:'Almanya',companyName:'Örnek İşletme',companyAddress:'Örnek Sokak',
   birthDate:'2003-05-09',startDate:'2027-07-01',endDate:'2027-07-30',healthStatus:3,abroad:false,declaredDays:24,
 };
 vi.spyOn(Application,'findOne').mockReturnValue({select:()=>({lean:async()=>({
   formVersion:1,calculatedDays:22,confirmedName:{givenName:'Sentetik İpek',familyName:'Öğrenci'},
 })})} as any);
 vi.mocked(deliverGoogleForm).mockResolvedValue('receipt');
 await processGoogleFormOnce();
 expect(deliverGoogleForm).toHaveBeenCalledWith({
   requestId:job.requestId,formUrl:job.formUrl,data:{
     ...job.payload,givenName:'Sentetik İpek',familyName:'Öğrenci',calculatedDays:22,
     identityAndNationality:'99000000001\nAlmanya',companyNameAndAddress:'Örnek İşletme\nÖrnek Sokak',absenceDays:null,
   },
 });
});
it('ağ hatası ertelenir, beşinci hatada FAILED olur',async()=>{
 vi.mocked(deliverGoogleForm).mockRejectedValue(new FormDeliveryError('NETWORK_OR_TIMEOUT',true));await processGoogleFormOnce();
 expect(update.mock.calls[0][1].$set).toMatchObject({status:'PENDING',nextAttemptAt:expect.any(Date)});
 job.attempts=5;await processGoogleFormOnce();expect(update.mock.calls[1][1].$set.status).toBe('FAILED');
});
it('URL veya değişmiş kaynakta göndermez',async()=>{
 job.formUrl=null;await processGoogleFormOnce();expect(deliverGoogleForm).not.toHaveBeenCalled();expect(update.mock.calls[0][1].$set.lastError).toBe('FORM_URL_REQUIRED');
 job.formUrl='https://forms.gle/allowed';job.sourceVersion=2;await processGoogleFormOnce();expect(deliverGoogleForm).not.toHaveBeenCalled();expect(update.mock.calls[1][1].$set.lastError).toBe('SOURCE_CHANGED');
});
it('a test approval blocks a job even when an outbox record already exists', async () => {
 vi.spyOn(Application,'findOne').mockReturnValue({select:()=>({lean:async()=>({formVersion:1,testApproval:true})})} as any);
 await processGoogleFormOnce();
 expect(deliverGoogleForm).not.toHaveBeenCalled();
 expect(update.mock.calls[0][1].$set.lastError).toBe('TEST_APPLICATION');
});
