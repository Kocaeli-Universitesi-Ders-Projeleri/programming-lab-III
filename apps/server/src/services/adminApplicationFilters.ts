import {z} from 'zod';
import type {PipelineStage} from 'mongoose';
import {User,StudentProfile} from '../models/auth.js';
import {GoogleFormSubmission} from '../models/GoogleFormSubmission.js';
const text=z.string().trim().max(100).optional();
const date=z.iso.date().optional();
export const adminListQuery=z.object({
 status:z.enum(['UPLOADED','UNDER_REVIEW','INVALID','APPROVED','COMPLETED']).optional(),
 page:z.coerce.number().int().min(1).max(100000).default(1),
 q:text,name:text,studentNumber:text,department:text,
 academicYear:z.string().regex(/^\d{4}-\d{4}$/).refine(v=>+v.slice(5)===+v.slice(0,4)+1).optional(),
 startFrom:date,startTo:date,endFrom:date,endTo:date,
 googleFormStatus:z.enum(['NOT_CREATED','PENDING','SENDING','SUCCESS','FAILED','BLOCKED']).optional()
}).strict();
export type AdminApplicationQuery=z.infer<typeof adminListQuery>;
export function validDateRanges(q:Pick<AdminApplicationQuery,'startFrom'|'startTo'|'endFrom'|'endTo'>){return !(q.startFrom&&q.startTo&&q.startFrom>q.startTo||q.endFrom&&q.endTo&&q.endFrom>q.endTo);}
export const escapeSearch=(value:string)=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
export async function applicationFilter(q:AdminApplicationQuery,student?:string,completed=false){
 const extra:Record<string,unknown>[]=[];
 if(q.q){
  const search=new RegExp(escapeSearch(q.q),'i');
  const users=await User.find({role:'ROLE_STUDENT',$or:[{name:search},{email:search}]}).select('_id').limit(500).lean();
  const profiles=await StudentProfile.find({studentNumber:search}).select('user').limit(500).lean();
  extra.push({$or:[{number:search},{'data.name':search},{'data.studentNumber':search},{student:{$in:[...users.map(u=>u._id),...profiles.map(p=>p.user)]}}]});
 }
 for(const key of ['name','studentNumber','department'] as const)if(q[key])extra.push({['data.'+key]:new RegExp(escapeSearch(q[key]!),'i')});
 if(q.academicYear)extra.push({'data.academicYear':q.academicYear});
 for(const [field,from,to] of [['startDate',q.startFrom,q.startTo],['endDate',q.endFrom,q.endTo]] as const)if(from||to)extra.push({['data.'+field]:{...(from?{$gte:from}:{}),...(to?{$lte:to}:{})}});
 return {deletedAt:null,...(student?{student}:{}),...(completed?{status:'COMPLETED'}:q.status?{status:q.status}:{}),...(extra.length?{$and:extra}:{})};
}
export function googleFormFilterStages(status?:AdminApplicationQuery['googleFormStatus']):PipelineStage[]{
 if(!status)return [];
 return [
 {$lookup:{from:GoogleFormSubmission.collection.name,localField:'_id',foreignField:'application',pipeline:[{$project:{status:1}}],as:'_formJob'}},
 {$match:status==='NOT_CREATED'?{'_formJob.0':{$exists:false}}:{'_formJob.status':status}}
 ];
}
