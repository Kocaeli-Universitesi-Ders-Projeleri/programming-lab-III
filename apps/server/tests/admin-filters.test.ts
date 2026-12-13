import {afterEach,expect,it,vi} from 'vitest';
import {adminListQuery,applicationFilter,googleFormFilterStages,validDateRanges} from '../src/services/adminApplicationFilters.js';
import {User,StudentProfile} from '../src/models/auth.js';
afterEach(()=>vi.restoreAllMocks());
it.each([{academicYear:'2026-2028'},{endFrom:'2026-02-30'},{googleFormStatus:'DONE'},{name:{$ne:''}},{page:0},{unknown:'value'}])('rejects malformed filters %j',q=>expect(adminListQuery.safeParse(q).success).toBe(false));
it('checks start and end date ranges separately',()=>{
 expect(validDateRanges({startFrom:'2026-08-01',startTo:'2026-07-01'})).toBe(false);
 expect(validDateRanges({endFrom:'2026-09-01',endTo:'2026-08-01'})).toBe(false);
 expect(validDateRanges({startFrom:'2026-07-01',endTo:'2026-09-01'})).toBe(true);
});
it('combines escaped name/student number, year and inclusive end range while anchoring student and completed status',async()=>{
 const filter=await applicationFilter(adminListQuery.parse({name:'[Ali].*',studentNumber:'001',academicYear:'2026-2027',endFrom:'2026-07-01',endTo:'2026-09-30',status:'INVALID'}),'student-owner',true);
 expect(filter).toMatchObject({student:'student-owner',deletedAt:null,status:'COMPLETED'});
 const parts=(filter as any).$and;
 expect(parts[0]['data.name'].test('[Ali].*')).toBe(true);expect(parts[0]['data.name'].test('Alixyz')).toBe(false);
 expect(parts).toContainEqual({'data.academicYear':'2026-2027'});expect(parts).toContainEqual({'data.endDate':{$gte:'2026-07-01',$lte:'2026-09-30'}});
});
it('preserves general profile/user search and never turns user input into a regex operator',async()=>{
 vi.spyOn(User,'find').mockReturnValue({select:()=>({limit:()=>({lean:async()=>[{_id:'user'}]})})} as any);
 vi.spyOn(StudentProfile,'find').mockReturnValue({select:()=>({limit:()=>({lean:async()=>[{user:'profile-user'}]})})} as any);
 const filter=await applicationFilter(adminListQuery.parse({q:'.*'}));
 const clauses=(filter as any).$and[0].$or;
 expect(clauses[0].number.test('unrelated')).toBe(false);expect(clauses.at(-1)).toEqual({student:{$in:['user','profile-user']}});
});
it('missing job status is explicitly NOT_CREATED, never PENDING or SUCCESS',()=>{
 expect(googleFormFilterStages()).toEqual([]);
 expect(googleFormFilterStages('NOT_CREATED').at(-1)).toEqual({$match:{'_formJob.0':{$exists:false}}});
 expect(googleFormFilterStages('SUCCESS').at(-1)).toEqual({$match:{'_formJob.status':'SUCCESS'}});
});
