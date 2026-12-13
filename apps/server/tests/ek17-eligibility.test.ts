import {afterEach,beforeEach,expect,it,vi} from 'vitest';
vi.mock('../src/services/comparisonReports.js',()=>({requireCurrentComparison:vi.fn(async()=>{})}));
vi.mock('../src/services/buildApplicationReport.js',()=>({buildApplicationReport:vi.fn()}));
import {Application,ValidationReport} from '../src/models/application.js';
import * as config from '../src/config/validation.js';
import {validationConfigHash} from '../src/services/validationPolicy.js';
import {ENGINE_VERSION} from '../src/validators/ValidationEngine.js';
import {buildApplicationReport} from '../src/services/buildApplicationReport.js';
import {requireCurrentComparison} from '../src/services/comparisonReports.js';
import {loadEk17Rows} from '../src/services/ek17Eligibility.js';
import {validationFixture,positiveManualChecks} from './fixtures/validation.js';
const id='0123456789abcdef01234567',selection={id,version:1,givenName:'Sentetik',familyName:'Öğrenci'},session={} as any;
let record:any,saved:any,fresh:any,options:any;
beforeEach(async()=>{
 options=await config.loadValidationOptions();
 record={_id:id,student:id,version:1,status:'COMPLETED',data:validationFixture().application,manualChecks:positiveManualChecks};
 saved={policy:'FINAL',engineVersion:ENGINE_VERSION,engineComplete:true,readyForApproval:true,validationConfigHash:validationConfigHash(options)};
 fresh={...saved,calculatedDays:22};
 vi.spyOn(Application,'findOne').mockImplementation(()=>({session:()=>({lean:async()=>record})}) as any);
 vi.spyOn(ValidationReport,'findOne').mockImplementation(()=>({session:()=>({lean:async()=>saved})}) as any);
 vi.mocked(buildApplicationReport).mockImplementation(async()=>fresh);
 vi.mocked(requireCurrentComparison).mockResolvedValue(undefined);
});
afterEach(()=>{vi.restoreAllMocks();vi.clearAllMocks();});
it('uses completed snapshot with current comparison and freshly validated days, without changing applications',async()=>{
 const write=vi.spyOn(Application,'updateOne');record.calculatedDays=999;
 const rows=await loadEk17Rows([selection],session);expect(rows[0]!.calculatedDays).toBe(22);
 expect(requireCurrentComparison).toHaveBeenCalledWith(id,session);
 expect(buildApplicationReport).toHaveBeenCalledWith(record.data,id,positiveManualChecks,session);expect(write).not.toHaveBeenCalled();
});
it.each(['APPROVED','UNDER_REVIEW','INVALID'])('rejects %s regardless of report readiness',async status=>{
 record.status=status;await expect(loadEk17Rows([selection],session)).rejects.toMatchObject({status:409});expect(buildApplicationReport).not.toHaveBeenCalled();
});
it('rejects absent records and changed selection version',async()=>{
 record.version=2;await expect(loadEk17Rows([selection],session)).rejects.toMatchObject({status:409});
 record=null;await expect(loadEk17Rows([selection],session)).rejects.toMatchObject({status:404});
});
it('rejects stale policy and incomplete current data',async()=>{
 saved.policy='VIZE';await expect(loadEk17Rows([selection],session)).rejects.toMatchObject({status:409});
 saved.policy='FINAL';delete record.data.identityNumber;await expect(loadEk17Rows([selection],session)).rejects.toMatchObject({status:409});
});
it('blocks comparison uncertainty and fresh validation failure',async()=>{
 vi.mocked(requireCurrentComparison).mockRejectedValueOnce(Object.assign(new Error('review required'),{status:409}));
 await expect(loadEk17Rows([selection],session)).rejects.toMatchObject({status:409});
 fresh.readyForApproval=false;await expect(loadEk17Rows([selection],session)).rejects.toMatchObject({status:409});
});
it('rejects VIZE configuration even with completed data',async()=>{
 vi.spyOn(config,'loadValidationOptions').mockResolvedValue({...options,policy:'VIZE'});
 await expect(loadEk17Rows([selection],session)).rejects.toMatchObject({status:409});
});
it('test approvals use declared days when no calendar result is available and remain marked', async () => {
 record.testApproval = true;
 record.calculatedDays = null;
 saved.readyForApproval = false;
 expect(await loadEk17Rows([selection], session)).toEqual([expect.objectContaining({testApproval:true, calculatedDays:record.data.declaredDays})]);
 expect(requireCurrentComparison).not.toHaveBeenCalled();
});
