import { afterEach,beforeEach,expect,it,vi } from 'vitest';
vi.mock('../src/config/env.js',()=>({env:{GOOGLE_FORM_BRIDGE_URL:'https://script.google.com/macros/s/deployment/exec',GOOGLE_FORM_BRIDGE_TOKEN:'x'.repeat(40)}}));
import { env } from '../src/config/env.js';
import { deliverGoogleForm,FormDeliveryError,bridgeConfigured } from '../src/services/googleFormBridge.js';
const input={requestId:'0123456789abcdef01234567',formUrl:'https://forms.gle/allowed',data:{name:'Synthetic'}};
beforeEach(()=>{env.GOOGLE_FORM_BRIDGE_URL='https://script.google.com/macros/s/deployment/exec';env.GOOGLE_FORM_BRIDGE_TOKEN='x'.repeat(40);});
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});
it('yapılandırma yoksa ağ isteği ve başarı üretmez',async()=>{
 env.GOOGLE_FORM_BRIDGE_URL='';const send=vi.fn();vi.stubGlobal('fetch',send);
 expect(bridgeConfigured()).toBe(false);await expect(deliverGoogleForm(input)).rejects.toMatchObject({code:'BRIDGE_NOT_CONFIGURED'});expect(send).not.toHaveBeenCalled();
});
it('yalnız aynı istek kimlikli gerçek makbuz sözleşmesini kabul eder',async()=>{
 const send=vi.fn().mockResolvedValue(new Response(JSON.stringify({success:true,requestId:input.requestId,receipt:'receipt-1'})));
 vi.stubGlobal('fetch',send);expect(await deliverGoogleForm(input)).toBe('receipt-1');
 const options=send.mock.calls[0]![1];expect(JSON.parse(options.body).requestId).toBe(input.requestId);expect(options.redirect).toBe('manual');
});
it.each([{success:true},{success:false},{success:true,requestId:'other',receipt:'x'},{success:true,requestId:input.requestId,receipt:''}])('geçersiz başarı yanıtını kabul etmez %j',async body=>{
 vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(JSON.stringify(body))));
 await expect(deliverGoogleForm(input)).rejects.toMatchObject({code:'INVALID_RECEIPT'});
});
it('yalnız Google sonuç alanına güvenli GET yönlendirmesi yapar; token aktarmaz',async()=>{
 const send=vi.fn().mockResolvedValueOnce(new Response(null,{status:302,headers:{location:'https://script.googleusercontent.com/macros/echo?key=one'}})).mockResolvedValueOnce(new Response(JSON.stringify({success:true,requestId:input.requestId,receipt:'receipt'})));
 vi.stubGlobal('fetch',send);expect(await deliverGoogleForm(input)).toBe('receipt');expect(send.mock.calls[1]![1].body).toBeUndefined();expect(send.mock.calls[1]![1].headers).toBeUndefined();
});
it('başka adrese yönlendirme ve kişisel servis hata metni sızdırılmaz',async()=>{
 vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(null,{status:302,headers:{location:'https://evil.test'}})));
 await expect(deliverGoogleForm(input)).rejects.toMatchObject({code:'UNSAFE_REDIRECT'});
 vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(JSON.stringify({success:false,code:'FORM_NOT_ALLOWED',message:'private'}))));
 await expect(deliverGoogleForm(input)).rejects.toMatchObject({message:'FORM_NOT_ALLOWED',retryable:false});
});
it('ağ ve 503 hataları tekrar denenebilir',async()=>{
 vi.stubGlobal('fetch',vi.fn().mockRejectedValue(new Error('private token')));
 await expect(deliverGoogleForm(input)).rejects.toMatchObject({code:'NETWORK_OR_TIMEOUT',retryable:true});
 vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response('',{status:503})));
 await expect(deliverGoogleForm(input)).rejects.toMatchObject({code:'BRIDGE_HTTP_ERROR',retryable:true});
});
