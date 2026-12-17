import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {beforeEach,expect,it,vi} from 'vitest';
const source=readFileSync(new URL('../../../integrations/google-forms/Code.gs',import.meta.url),'utf8');
const requestId='0123456789abcdef01234567';
let props:Record<string,string>,form:any,response:any,items:any[],context:any,submit:any,release:any;
function item(id:number,type='TEXT',required=true){
 const value={getId:()=>id,getType:()=>type,isRequired:()=>required,createResponse:(v:any)=>({id,value:v}),asTextItem:()=>value,asParagraphTextItem:()=>value,asDateItem:()=>value};
 return value;
}
beforeEach(()=>{
 props={BRIDGE_TOKEN:'synthetic-secret',FORM_URLS_JSON:JSON.stringify(['https://forms.gle/synthetic']),FORM_ID:'synthetic',REQUEST_ID_ITEM_ID:'1',FIELD_MAP_JSON:JSON.stringify({'2':'data.name'})};
 items=[item(1),item(2)];
 submit=vi.fn(()=>({getId:()=> 'real-response-id'}));release=vi.fn();
 response={withItemResponse:vi.fn().mockReturnThis(),submit};
 form={getItemById:(id:number)=>items.find(i=>i.getId()===id),getItems:()=>items,getResponses:()=>[],createResponse:()=>response};
 context=vm.createContext({PropertiesService:{getScriptProperties:()=>({getProperty:(k:string)=>props[k],setProperty:(k:string,v:string)=>{props[k]=v;}})},LockService:{getScriptLock:()=>({waitLock:vi.fn(),releaseLock:release})},ContentService:{MimeType:{JSON:'json'},createTextOutput:(s:string)=>({setMimeType:()=>JSON.parse(s)})},FormApp:{ItemType:{TEXT:'TEXT',PARAGRAPH_TEXT:'PARAGRAPH_TEXT',DATE:'DATE',IMAGE:'IMAGE',VIDEO:'VIDEO',SECTION_HEADER:'SECTION_HEADER',PAGE_BREAK:'PAGE_BREAK'},openById:()=>form}});
 vm.runInContext(source,context);
});
function send(extra:any={}){return context.doPost({postData:{contents:JSON.stringify({token:'synthetic-secret',requestId,formUrl:'https://forms.gle/synthetic',data:{name:'Synthetic'},...extra})}});}
it('only successful submit creates a receipt and repeating the same request does not submit again',()=>{
 expect(send()).toMatchObject({success:true,requestId,receipt:'real-response-id'});expect(send().success).toBe(true);
 expect(submit).toHaveBeenCalledOnce();expect(release).toHaveBeenCalledTimes(2);
});
it('recovers an existing Google response if the receipt write was interrupted',()=>{
 form.getResponses=()=>[{getResponseForItem:()=>({getResponse:()=>requestId}),getId:()=> 'recovered-id'}];
 expect(send().receipt).toBe('recovered-id');expect(submit).not.toHaveBeenCalled();
});
it('missing authentication and unlisted URLs never submit',()=>{
 expect(send({token:'wrong'}).code).toBe('AUTH_FAILED');expect(send({formUrl:'https://forms.gle/other'}).code).toBe('FORM_NOT_ALLOWED');expect(submit).not.toHaveBeenCalled();
});
it('unmapped required question and unsupported question fail before submit',()=>{
 items.push(item(3));expect(send().code).toBe('REQUIRED_FIELD_MISSING');
 items[2]=item(3,'FILE_UPLOAD');expect(send().code).toBe('UNSUPPORTED_QUESTION');expect(submit).not.toHaveBeenCalled();
});
it('missing field mappings and absent source data fail before submit',()=>{
 props.FIELD_MAP_JSON='{}';expect(send().code).toBe('MAPPING_MISSING');
 props.FIELD_MAP_JSON='{"2":"data.name"}';expect(send({data:{}}).code).toBe('REQUIRED_FIELD_MISSING');expect(submit).not.toHaveBeenCalled();
});
it('fills the Ek-17 and student contact columns and skips an optional absence question',()=>{
 const data={
  givenName:'Sentetik İpek',familyName:'Öğrenci',identityAndNationality:'99000000001\nAlmanya',birthDate:'2003-05-09',
  healthStatus:3,startDate:'2027-07-01',endDate:'2027-07-30',calculatedDays:22,absenceDays:null,abroad:false,
  companyNameAndAddress:'Örnek İşletme\nÖrnek Sokak',studentNumber:'00123456',phone:'+905550000001',email:'student@example.test',
 };
 const dateFields=['birthDate','startDate','endDate'];
 const paragraphFields=['identityAndNationality','companyNameAndAddress'];
 const fields=Object.keys(data);
 const mapping:Record<string,unknown>={};
 items=[item(1)];
 fields.forEach((key,index)=>{
  const id=index+2;
  items.push(item(id,dateFields.includes(key)?'DATE':paragraphFields.includes(key)?'PARAGRAPH_TEXT':'TEXT',key!=='absenceDays'));
  mapping[id]=key==='absenceDays'?{path:'data.absenceDays',optional:true}:key==='abroad'
   ?{path:'data.abroad',trueValue:'E',falseValue:'H'}:'data.'+key;
 });
 props.FIELD_MAP_JSON=JSON.stringify(mapping);
 expect(send({data})).toMatchObject({success:true,receipt:'real-response-id'});
 const answers=Object.fromEntries(response.withItemResponse.mock.calls.map(([answer]:any)=>[fields[answer.id-2],answer.value]));
 expect(answers).toMatchObject({
  givenName:data.givenName,familyName:data.familyName,identityAndNationality:data.identityAndNationality,
  healthStatus:'3',calculatedDays:'22',abroad:'H',companyNameAndAddress:data.companyNameAndAddress,
  studentNumber:'00123456',phone:'+905550000001',email:'student@example.test',
 });
 for(const field of dateFields)expect(answers[field].toISOString().slice(0,10)).toBe(data[field as 'birthDate'|'startDate'|'endDate']);
 expect(answers).not.toHaveProperty('absenceDays');
});
it('does not skip a required question even if its mapping is marked optional',()=>{
 items.push(item(3));
 props.FIELD_MAP_JSON=JSON.stringify({'2':'data.name','3':{path:'data.absenceDays',optional:true}});
 expect(send().code).toBe('REQUIRED_FIELD_MISSING');
 expect(submit).not.toHaveBeenCalled();
});
it('a rejected Google submit never reports success or stores a receipt',()=>{
 submit.mockImplementation(()=>{throw new Error('synthetic provider failure');});
 expect(send().success).toBe(false);expect(props['receipt:'+requestId]).toBeUndefined();expect(release).toHaveBeenCalledOnce();
});
