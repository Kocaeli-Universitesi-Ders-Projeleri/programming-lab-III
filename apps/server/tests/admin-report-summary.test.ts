import {expect,it} from 'vitest';
import {ApplicationReportSummary} from '../src/services/adminReportSummary.js';
import {validationConfigHash} from '../src/services/validationPolicy.js';
import {ENGINE_VERSION} from '../src/validators/ValidationEngine.js';
const options={policy:'FINAL' as const,validateTcChecksum:true,academicPeriods:{}};
const current=(results:any[])=>({policy:'FINAL',engineVersion:ENGINE_VERSION,engineComplete:true,validationConfigHash:validationConfigHash(options),results});
it('counts applications once per category, permits overlap and distinguishes missing/stale reports',()=>{
 const s=new ApplicationReportSummary(options);
 s.add({_id:'a',status:'COMPLETED',data:{academicYear:'2026-2027'}},current([{valid:true,kind:'passed',severity:'info',blocking:true}]));
 s.add({_id:'b',status:'INVALID',data:{academicYear:'2026-2027'}},current([{valid:false,kind:'missing',severity:'error',blocking:true},{valid:false,kind:'missing',severity:'error',blocking:true},{valid:false,kind:'mismatch',severity:'error',blocking:true}]));
 s.add({_id:'c',status:'UPLOADED'},null);
 s.add({_id:'d',status:'UNDER_REVIEW'}, {...current([{valid:false,kind:'missing',severity:'error',blocking:true}]),policy:'VIZE'});
 expect(s.value()).toMatchObject({total:4,completed:1,awaitingReview:2,missing:1,invalid:1,assessed:2,unassessed:2});
 expect(s.value().byAcademicYearAndStatus.reduce((n,r)=>n+r.count,0)).toBe(4);
});
it('manual pending, warnings and nonblocking conditions are not missing/invalid documents',()=>{
 const s=new ApplicationReportSummary(options);
 s.add({_id:'a',status:'UNDER_REVIEW'},current([{valid:false,kind:'pending',severity:'pending',blocking:true},{valid:false,kind:'missing',severity:'warning',blocking:true},{valid:false,kind:'invalid',severity:'error',blocking:false}]));
 expect(s.value()).toMatchObject({missing:0,invalid:0,assessed:1,unassessed:0});
});
it('empty report results and outdated config cannot be treated as clean assessed data',()=>{
 const s=new ApplicationReportSummary(options);
 s.add({_id:'a'},current([]));s.add({_id:'b'}, {...current([{valid:true}]),validationConfigHash:'old'});
 expect(s.value()).toMatchObject({total:2,assessed:0,unassessed:2});
 expect(s.value().byAcademicYearAndStatus).toEqual([{academicYear:'UNSPECIFIED',status:'UNKNOWN',count:2}]);
});
it('empty dataset has actual zero counts and no invented distribution',()=>{
 expect(new ApplicationReportSummary(options).value()).toEqual({total:0,completed:0,awaitingReview:0,missing:0,invalid:0,assessed:0,unassessed:0,byAcademicYearAndStatus:[]});
});
