import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {beforeEach,expect,it,vi} from 'vitest';
const source=readFileSync(new URL('../../../integrations/google-forms/Code.gs',import.meta.url),'utf8');
const requestId='0123456789abcdef01234567';
let props:Record<string,string>,form:any,response:any,items:any[],context:any,submit:any,release:any;
function item(id:number,type='TEXT',required=true){
 const value={getId:()=>id,getType:()=>type,isRequired:()=>required,createResponse:(v:any)=>({id,value:v}),asTextItem:()=>value};
 return value;
}
beforeEach(()=>{
 props={BRIDGE_TOKEN:'synthetic-secret',FORM_URLS_JSON:JSON.stringify(['https://forms.gle/synthetic']),FORM_ID:'synthetic',REQUEST_ID_ITEM_ID:'1',FIELD_MAP_JSON:JSON.stringify({'2':'data.name'})};
 items=[item(1),item(2)];
 submit=vi.fn(()=>({getId:()=> 'real-response-id'}));release=vi.fn();
 response={withItemResponse:vi.fn().mockReturnThis(),submit};
 form={getItemById:(id:number)=>items.find(i=>i.getId()===id),getItems:()=>items,getResponses:()=>[],createResponse:()=>response};
 context=vm.createContext({PropertiesService:{getScriptProperties:()=>({getProperty:(k:string)=>props[k],setProperty:(k:string,v:string)=>{props[k]=v;}})},LockService:{getScriptLock:()=>({waitLock:vi.fn(),releaseLock:release})},ContentService:{MimeType:{JSON:'json'},createTextOutput:(s:string)=>({setMimeType:()=>JSON.parse(s)})},FormApp:{ItemType:{TEXT:'TEXT',IMAGE:'IMAGE',VIDEO:'VIDEO',SECTION_HEADER:'SECTION_HEADER',PAGE_BREAK:'PAGE_BREAK'},openById:()=>form}});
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
it('a rejected Google submit never reports success or stores a receipt',()=>{
 submit.mockImplementation(()=>{throw new Error('synthetic provider failure');});
 expect(send().success).toBe(false);expect(props['receipt:'+requestId]).toBeUndefined();expect(release).toHaveBeenCalledOnce();
});
