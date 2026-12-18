import { env } from '../config/env.js';
export function bridgeConfigured(){return Boolean(env.GOOGLE_FORM_BRIDGE_URL && env.GOOGLE_FORM_BRIDGE_TOKEN && env.GOOGLE_FORM_BRIDGE_TOKEN.length>=32);}
export class FormDeliveryError extends Error {
 constructor(public readonly code:string,public readonly retryable=false){super(code);}
}
export interface GoogleFormDocument {
 name:string;mime:string;size:number;sha256:string;base64:string;
}
export interface GoogleFormReceipt {
 receipt:string;
 document?:{id:string;url:string;sha256:string};
}
async function postBridge(payload:object,timeout=20000):Promise<any>{
 let response:Response;
 try{
  response=await fetch(env.GOOGLE_FORM_BRIDGE_URL!,{method:'POST',redirect:'manual',signal:AbortSignal.timeout(timeout),headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,token:env.GOOGLE_FORM_BRIDGE_TOKEN})});
  if([302,303].includes(response.status)){
   const target=new URL(response.headers.get('location')||'');
   if(target.protocol!=='https:'||target.hostname!=='script.googleusercontent.com'||target.username||target.password||target.port)throw new FormDeliveryError('UNSAFE_REDIRECT');
   response=await fetch(target,{redirect:'error',signal:AbortSignal.timeout(20000)});
  }
 }catch(error){if(error instanceof FormDeliveryError)throw error;throw new FormDeliveryError('NETWORK_OR_TIMEOUT',true);}
 if(response.status===401||response.status===403)throw new FormDeliveryError('BRIDGE_ACCESS_DENIED');
 if(response.status===404)throw new FormDeliveryError('BRIDGE_NOT_FOUND');
 if(!response.ok)throw new FormDeliveryError('BRIDGE_HTTP_ERROR',response.status>=500||response.status===429);
 try{const text=await response.text();if(text.length>16384)throw new Error();return JSON.parse(text);}catch{throw new FormDeliveryError('INVALID_RECEIPT',true);}
}
export async function deliverGoogleForm(request:{requestId:string;formUrl:string;data:unknown;document?:GoogleFormDocument}):Promise<GoogleFormReceipt>{
 if(!bridgeConfigured())throw new FormDeliveryError('BRIDGE_NOT_CONFIGURED');
 if(request.document){
  const capabilities=await postBridge({operation:'document-capabilities'});
  if(['AUTH_FAILED','GOOGLE_PERMISSION_REQUIRED','FORM_ACCESS_FAILED','FORM_NOT_ACCEPTING','DOCUMENT_UPLOAD_FAILED'].includes(capabilities?.code))throw new FormDeliveryError(capabilities.code,capabilities.code==='DOCUMENT_UPLOAD_FAILED');
  if(capabilities?.success!==true||capabilities.documentUpload!==true)throw new FormDeliveryError('DOCUMENT_CONFIG_MISSING');
 }
 const body=await postBridge(request,request.document?60000:20000);
 if(!body || typeof body!=='object' || body.success!==true || body.requestId!==request.requestId || typeof body.receipt!=='string'||!body.receipt.trim()||body.receipt.length>500){
  const permanent=['FORM_NOT_ALLOWED','MAPPING_MISSING','UNSUPPORTED_QUESTION','REQUIRED_FIELD_MISSING','AUTH_FAILED','DOCUMENT_CONFIG_MISSING','DOCUMENT_INVALID','DOCUMENT_SOURCE_CHANGED','DOCUMENT_CONFLICT','DOCUMENT_RECEIPT_MISSING','GOOGLE_PERMISSION_REQUIRED','FORM_NOT_ACCEPTING','FORM_ACCESS_FAILED','FORM_PREPARE_FAILED','FORM_MAPPING_FAILED','FORM_VALIDATE_FAILED'];
  if(permanent.includes(body?.code))throw new FormDeliveryError(body.code);
  if(['DELIVERY_FAILED','DOCUMENT_UPLOAD_FAILED','FORM_RESPONSE_READ_FAILED','FORM_SUBMIT_FAILED'].includes(body?.code))throw new FormDeliveryError(body.code,true);
  throw new FormDeliveryError('INVALID_RECEIPT',true);
 }
 if(!request.document)return {receipt:body.receipt};
 const document=body.document;
 if(!document||typeof document.id!=='string'||!/^[A-Za-z0-9_-]{10,250}$/.test(document.id)||document.sha256!==request.document.sha256)throw new FormDeliveryError('DOCUMENT_RECEIPT_MISSING',true);
 return {receipt:body.receipt,document:{id:document.id,url:`https://drive.google.com/file/d/${document.id}/view`,sha256:document.sha256}};
}
