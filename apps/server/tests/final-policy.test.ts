import { expect, it } from 'vitest';
import { loadValidationOptions, validationConfigSchema } from '../src/config/validation.js';
import { canDeliverTestGoogleForm, isReportPolicyStale, validationConfigHash } from '../src/services/validationPolicy.js';
import { ENGINE_VERSION, ValidationEngine } from '../src/validators/ValidationEngine.js';
import { positiveManualChecks, validationFixture } from './fixtures/validation.js';
const options=()=>validationConfigSchema.parse({validateTcChecksum:true,academicPeriods:{}});
const current=()=>({policy:'FINAL',engineVersion:ENGINE_VERSION,engineComplete:true,validationConfigHash:validationConfigHash(options())});
it('aktif yapılandırma FINAL ve TC checksum kullanır',async()=>{
  expect(await loadValidationOptions()).toMatchObject({policy:'FINAL',validateTcChecksum:true,academicPeriods:{}});
  expect(options().policy).toBe('FINAL');
});
it('eski VIZE, eksik ve fingerprintsiz FINAL raporlarını güncel saymaz',()=>{
  expect(isReportPolicyStale(null,options())).toBe(true);
  expect(isReportPolicyStale({...current(),policy:'VIZE'},options())).toBe(true);
  expect(isReportPolicyStale({...current(),validationConfigHash:undefined},options())).toBe(true);
  expect(isReportPolicyStale(current(),options())).toBe(false);
});
it('checksum, dönem, motor veya tamamlanmamış motor raporu bayatlatır',()=>{
  expect(isReportPolicyStale(current(),{...options(),validateTcChecksum:false})).toBe(true);
  expect(isReportPolicyStale(current(),{...options(),academicPeriods:{'2026-2027 Yaz':{start:'2027-06-01',end:'2027-09-01'}}})).toBe(true);
  expect(isReportPolicyStale({...current(),engineVersion:'eski'},options())).toBe(true);
  expect(isReportPolicyStale({...current(),engineComplete:false},options())).toBe(true);
});
it('takvim anahtar sırası hash sonucunu değiştirmez',()=>{
  const a={start:'2026-06-01',end:'2026-09-01'},b={start:'2027-06-01',end:'2027-09-01'};
  expect(validationConfigHash({...options(),academicPeriods:{'2025-2026 Yaz':a,'2026-2027 Yaz':b}})).toBe(validationConfigHash({...options(),academicPeriods:{'2026-2027 Yaz':b,'2025-2026 Yaz':a}}));
});
it('test başvurularının Google Form gönderimine açık ayarla yerelde izin verir',()=>{
  expect(canDeliverTestGoogleForm(true,'development')).toBe(true);
  expect(canDeliverTestGoogleForm(false,'development')).toBe(false);
  expect(canDeliverTestGoogleForm(true,'production')).toBe(false);
});
it.each(['engineer','identity','days','notice','profile'] as const)('FINAL %s hatasını manuel imzalarla bile onaylamaz',kind=>{
  const c=validationFixture();c.manualChecks=positiveManualChecks;c.policy='FINAL';c.options=options();
  if(kind==='engineer')c.application.engineerCount=0;
  if(kind==='identity')c.student.identityNumber=c.application.identityNumber='10000000147';
  if(kind==='days')c.application.declaredDays=1;
  if(kind==='notice')c.application.submissionDate=c.today='2026-06-02';
  if(kind==='profile')c.student.studentNumber='farklı';
  expect(new ValidationEngine().validate(c).readyForApproval).toBe(false);
});
it('final geçerli alanlarla da dört manuel kontrolü bekler, dönem tarihi uydurmaz',()=>{
  const c=validationFixture();c.policy='FINAL';c.options=options();const engine=new ValidationEngine();
  expect(engine.validate(c).pending).toHaveLength(4);
  c.manualChecks=positiveManualChecks;
  expect(engine.validate(c).readyForApproval).toBe(true);
  expect(engine.validate(c).results.some(r=>r.ruleCode==='ACADEMIC_WINDOW_UNKNOWN')).toBe(true);
});
