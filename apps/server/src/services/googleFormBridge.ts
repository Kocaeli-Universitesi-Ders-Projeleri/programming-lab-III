import { env } from '../config/env.js';
export function bridgeConfigured(){return Boolean(env.GOOGLE_FORM_BRIDGE_URL && env.GOOGLE_FORM_BRIDGE_TOKEN && env.GOOGLE_FORM_BRIDGE_TOKEN.length>=32);}
export class FormDeliveryError extends Error {
 constructor(public readonly code:string,public readonly retryable=false){super(code);}
}
export async function deliverGoogleForm(request:{requestId:string;formUrl:string;data:unknown}):Promise<string>{
 if(!bridgeConfigured())throw new FormDeliveryError('BRIDGE_NOT_CONFIGURED');
 let response:Response;
 try{
  response=await fetch(env.GOOGLE_FORM_BRIDGE_URL!,{method:'POST',redirect:'manual',signal:AbortSignal.timeout(20000),headers:{'Content-Type':'application/json'},body:JSON.stringify({...request,token:env.GOOGLE_FORM_BRIDGE_TOKEN})});
  if([302,303].includes(response.status)){
   const target=new URL(response.headers.get('location')||'');
   if(target.protocol!=='https:'||target.hostname!=='script.googleusercontent.com'||target.username||target.password||target.port)throw new FormDeliveryError('UNSAFE_REDIRECT');
   response=await fetch(target,{redirect:'error',signal:AbortSignal.timeout(20000)});
  }
 }catch(error){if(error instanceof FormDeliveryError)throw error;throw new FormDeliveryError('NETWORK_OR_TIMEOUT',true);}
 if(!response.ok)throw new FormDeliveryError('BRIDGE_HTTP_ERROR',response.status>=500||response.status===429);
 let body:any;
 try{const text=await response.text();if(text.length>16384)throw new Error();body=JSON.parse(text);}catch{throw new FormDeliveryError('INVALID_RECEIPT',true);}
 if(!body || typeof body!=='object' || body.success!==true || body.requestId!==request.requestId || typeof body.receipt!=='string'||!body.receipt.trim()||body.receipt.length>500){
  const allowed=['FORM_NOT_ALLOWED','MAPPING_MISSING','UNSUPPORTED_QUESTION','REQUIRED_FIELD_MISSING','AUTH_FAILED'];
  throw new FormDeliveryError(allowed.includes(body?.code)?body.code:'INVALID_RECEIPT',!allowed.includes(body?.code));
 }
 return body.receipt;
}
