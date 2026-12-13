import {isReportPolicyStale} from './validationPolicy.js';
import type {ValidationOptions} from '../config/validation.js';
interface Row {_id:unknown;status?:string;data?:{academicYear?:string}}
interface StoredReport {policy?:string|null;engineVersion?:string|null;engineComplete?:boolean|null;validationConfigHash?:string|null;results?:{valid?:boolean|null;kind?:string|null;severity?:string|null;blocking?:boolean|null}[]}
export class ApplicationReportSummary{
 total=0;completed=0;awaitingReview=0;missing=0;invalid=0;assessed=0;
 private groups=new Map<string,{academicYear:string;status:string;count:number}>();
 constructor(private options:ValidationOptions){}
 add(row:Row,report?:StoredReport|null){
  this.total++;const status=row.status||'UNKNOWN';
  if(status==='COMPLETED')this.completed++;
  if(['UPLOADED','UNDER_REVIEW'].includes(status))this.awaitingReview++;
  const academicYear=typeof row.data?.academicYear==='string'&&row.data.academicYear.trim()?row.data.academicYear.trim():'UNSPECIFIED',key=JSON.stringify([academicYear,status]);
  const group=this.groups.get(key)??{academicYear,status,count:0};group.count++;this.groups.set(key,group);
  if(isReportPolicyStale(report,this.options)||!Array.isArray(report?.results)||!report.results.length)return;
  this.assessed++;
  const failures=report.results.filter(r=>r.valid===false&&r.blocking===true&&r.severity==='error');
  if(failures.some(r=>r.kind==='missing'))this.missing++;
  if(failures.some(r=>['invalid','mismatch'].includes(r.kind??'')))this.invalid++;
 }
 value(){return {total:this.total,completed:this.completed,awaitingReview:this.awaitingReview,missing:this.missing,invalid:this.invalid,assessed:this.assessed,unassessed:this.total-this.assessed,
  byAcademicYearAndStatus:[...this.groups.values()].sort((a,b)=>a.academicYear.localeCompare(b.academicYear)||a.status.localeCompare(b.status))};}
}
