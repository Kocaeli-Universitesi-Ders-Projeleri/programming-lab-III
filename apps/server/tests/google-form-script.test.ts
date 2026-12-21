import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {beforeEach,expect,it,vi} from 'vitest';
const source=readFileSync(new URL('../../../integrations/google-forms/Code.gs',import.meta.url),'utf8');
const requestId='0123456789abcdef01234567';
let props:Record<string,string>,form:any,response:any,items:any[],context:any,submit:any,release:any;
function item(id:number,type='TEXT',required=true){
 const value={getId:()=>id,getTitle:()=> 'Synthetic question',getType:()=>type,isRequired:()=>required,createResponse:(v:any)=>({id,value:v}),asTextItem:()=>value,asParagraphTextItem:()=>value,asDateItem:()=>value};
 return value;
}
beforeEach(()=>{
 props={BRIDGE_TOKEN:'synthetic-secret',FORM_URLS_JSON:JSON.stringify(['https://forms.gle/synthetic']),FORM_ID:'synthetic',REQUEST_ID_ITEM_ID:'1',FIELD_MAP_JSON:JSON.stringify({'2':'data.name'})};
 items=[item(1),item(2)];
 submit=vi.fn(()=>({getId:()=> 'real-response-id'}));release=vi.fn();
 response={withItemResponse:vi.fn().mockReturnThis(),submit};
 form={getItemById:(id:number)=>items.find(i=>i.getId()===id),getItems:()=>items,getResponses:()=>[],createResponse:()=>response,isAcceptingResponses:()=>true};
 context=vm.createContext({PropertiesService:{getScriptProperties:()=>({getProperty:(k:string)=>props[k],setProperty:(k:string,v:string)=>{props[k]=v;}})},LockService:{getScriptLock:()=>({waitLock:vi.fn(),releaseLock:release})},ContentService:{MimeType:{JSON:'json'},createTextOutput:(s:string)=>({setMimeType:()=>JSON.parse(s)})},FormApp:{ItemType:{TEXT:'TEXT',PARAGRAPH_TEXT:'PARAGRAPH_TEXT',DATE:'DATE',IMAGE:'IMAGE',VIDEO:'VIDEO',SECTION_HEADER:'SECTION_HEADER',PAGE_BREAK:'PAGE_BREAK'},openById:()=>form}});
 vm.runInContext(source,context);
});
function send(extra:any={}){return context.doPost({postData:{contents:JSON.stringify({token:'synthetic-secret',requestId,formUrl:'https://forms.gle/synthetic',data:{name:'Synthetic'},...extra})}});}
it('only successful submit creates a receipt and repeating the same request does not submit again',()=>{
 expect(send()).toMatchObject({success:true,requestId,receipt:'real-response-id'});expect(send().success).toBe(true);
 expect(submit).toHaveBeenCalledOnce();expect(release).toHaveBeenCalledTimes(2);
});
it('recovers an existing Google response if the receipt write was interrupted',()=>{
 const question=items[0];
 question.asTextItem=()=>({...question});
 const readAnswer=vi.fn((given:any)=>{if(given!==question)throw new Error('getResponseForItem expects Item');return {getResponse:()=>requestId};});
 form.getResponses=()=>[{getResponseForItem:readAnswer,getId:()=> 'recovered-id'}];
 expect(send().receipt).toBe('recovered-id');expect(submit).not.toHaveBeenCalled();
 expect(readAnswer).toHaveBeenCalledWith(question);
});
it('reads existing unrelated responses using the generic question item before submitting a new response',()=>{
 const question=items[0];question.asTextItem=()=>({...question});
 const readAnswer=vi.fn((given:any)=>{if(given!==question)throw new Error('getResponseForItem expects Item');return {getResponse:()=> 'other-request'};});
 form.getResponses=()=>[{getResponseForItem:readAnswer,getId:()=> 'other-id'}];
 expect(send()).toMatchObject({success:true,receipt:'real-response-id'});
 expect(readAnswer).toHaveBeenCalledWith(question);expect(submit).toHaveBeenCalledOnce();
 context.console={log:vi.fn()};
 context.checkBridgeResponseAccess();
 expect(JSON.parse(context.console.log.mock.calls[0][0])).toEqual({responseAccess:true,responseCount:1});
 expect(send({operation:'response-access'})).toEqual({responseAccess:true,responseCount:1});
 expect(send({operation:'response-access',token:'wrong'}).code).toBe('AUTH_FAILED');
 expect(submit).toHaveBeenCalledOnce();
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
it('prepares the request ID question once and lists question IDs without submitting a response',()=>{
 delete props.REQUEST_ID_ITEM_ID;
 const technical = {...item(7,'TEXT',false),getTitle:()=> 'Başvuru Kimliği'};
 const existing = {...item(8),getTitle:()=> 'Öğrencinin adı'};
 items=[existing];
 const newItem=Object.assign(technical,{setTitle:vi.fn().mockReturnThis(),setRequired:vi.fn().mockReturnThis(),asTextItem:()=>technical});
 form.addTextItem=vi.fn(()=>{items.push(newItem);return newItem;});
 context.console={log:vi.fn()};
 context.prepareBridgeMapping();
 expect(props.REQUEST_ID_ITEM_ID).toBe('7');
 expect(JSON.parse(context.console.log.mock.calls[0][0])).toMatchObject({requestIdItemId:7,items:[{id:8,title:'Öğrencinin adı'},{id:7,title:'Başvuru Kimliği'}]});
 context.prepareBridgeMapping();
 expect(form.addTextItem).toHaveBeenCalledOnce();expect(submit).not.toHaveBeenCalled();
});
function documentSetup(){
 const bytes=Buffer.from('synthetic document'),sha256=createHash('sha256').update(bytes).digest('hex');
 const document={name:'ek16.pdf',mime:'application/pdf',size:bytes.length,sha256,base64:bytes.toString('base64')};
 props.DRIVE_FOLDER_ID='folder';props.DOCUMENT_LINK_ITEM_ID='3';props.DOCUMENT_FILE_UPLOAD_ITEM_ID='4';
 items.push(item(3,'TEXT',false),item(4,'FILE_UPLOAD',false));
 context.FormApp.ItemType.FILE_UPLOAD='FILE_UPLOAD';
 context.Utilities={DigestAlgorithm:{SHA_256:'SHA_256'},base64Decode:(value:string)=>Buffer.from(value,'base64'),computeDigest:(_algorithm:unknown,value:Buffer)=>Array.from(createHash('sha256').update(Buffer.from(value)).digest()),newBlob:(value:Buffer,mime:string,name:string)=>({bytes:value,mime,name})};
 const files:any[]=[];
 const folder={
  getName:()=> 'Synthetic folder',
  getFilesByName:(name:string)=>{const matches=files.filter(file=>file.getName()===name);return {hasNext:()=>matches.length>0,next:()=>matches.shift()};},
  createFile:vi.fn((blob:any)=>{const file={getId:()=> 'synthetic-drive-id',getName:()=>blob.name,getSize:()=>blob.bytes.length,isTrashed:()=>false,getBlob:()=>({getBytes:()=>blob.bytes})};files.push(file);return file;}),
 };
 context.DriveApp={getFolderById:()=>folder,getFileById:(id:string)=>files.find(file=>file.getId()===id)};
 return {document,folder};
}
it('uploads the document once and records its Drive link in the same submitted Form response',()=>{
 const {document,folder}=documentSetup();
 expect(send({operation:'document-capabilities',requestId:undefined})).toEqual({success:true,documentUpload:true});
 expect(folder.createFile).not.toHaveBeenCalled();
 const result=send({document});
 expect(result).toMatchObject({success:true,receipt:'real-response-id',document:{id:'synthetic-drive-id',sha256:document.sha256}});
 expect(response.withItemResponse).toHaveBeenCalledWith({id:3,value:'https://drive.google.com/file/d/synthetic-drive-id/view'});
 expect(send({document})).toEqual(result);
 expect(folder.createFile).toHaveBeenCalledOnce();
 expect(submit).toHaveBeenCalledOnce();
});
it('recovers a document submission using the original request and Drive-link items',()=>{
 const {document,folder}=documentSetup();
 const idQuestion=items[0],linkQuestion=items[2];
 idQuestion.asTextItem=()=>({...idQuestion});linkQuestion.asTextItem=()=>({...linkQuestion});
 const sent=send({document});expect(sent.success).toBe(true);
 delete props['receipt:'+requestId];
 const readAnswer=vi.fn((given:any)=>{
  if(given===idQuestion)return {getResponse:()=>requestId};
  if(given===linkQuestion)return {getResponse:()=> 'https://drive.google.com/file/d/synthetic-drive-id/view'};
  throw new Error('getResponseForItem expects Item');
 });
 form.getResponses=()=>[{getId:()=> 'real-response-id',getResponseForItem:readAnswer}];
 expect(send({document})).toEqual(sent);
 expect(readAnswer).toHaveBeenCalledWith(idQuestion);expect(readAnswer).toHaveBeenCalledWith(linkQuestion);
 expect(submit).toHaveBeenCalledOnce();expect(folder.createFile).toHaveBeenCalledOnce();
});
it('reuses the verified Drive file when Form submission initially fails',()=>{
 const {document,folder}=documentSetup();
 submit.mockImplementationOnce(()=>{throw Error('synthetic interruption');});
 expect(send({document}).code).toBe('FORM_SUBMIT_FAILED');
 expect(send({document}).success).toBe(true);
 expect(folder.createFile).toHaveBeenCalledOnce();
 expect(submit).toHaveBeenCalledTimes(2);
});
it('never uploads a mismatched document or a document for an unmapped required question',()=>{
 const {document,folder}=documentSetup();
 expect(send({document:{...document,sha256:'0'.repeat(64)}}).code).toBe('DOCUMENT_INVALID');
 items.push(item(5));
 expect(send({document}).code).toBe('REQUIRED_FIELD_MISSING');
 expect(folder.createFile).not.toHaveBeenCalled();
 expect(submit).not.toHaveBeenCalled();
});
