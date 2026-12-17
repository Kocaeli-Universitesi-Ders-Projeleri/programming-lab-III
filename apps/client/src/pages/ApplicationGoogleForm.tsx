import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { isValidGoogleFormUrl, matchesStudentName, type StudentNameParts } from '@kou/shared';
import { toast } from 'sonner';
import { api } from '../services/api';
import { Button } from '../components/ui/button';
import { showInvalidGoogleFormPopup } from './GoogleFormCard';
import { StudentNameFields } from './StudentNameFields';
type Submission={status:string;attempts:number;lastError?:string;submittedAt?:string;receipt?:string;formUrl?:string};
const labels:Record<string,string>={PENDING:'Gönderim bekliyor',SENDING:'Gönderiliyor',SUCCESS:'Gönderildi ve makbuz doğrulandı',FAILED:'Gönderim başarısız',BLOCKED:'Servis yapılandırması bekleniyor'};
const errors:Record<string,string>={BRIDGE_NOT_CONFIGURED:'Kurum Google Form servisi yapılandırılmadı.',FORM_URL_REQUIRED:'Başvuruya Form URL kaydedilmemiş.',SOURCE_CHANGED:'Başvuru kaynakları değişmiş; komisyon incelemesi gerekli.',NETWORK_OR_TIMEOUT:'Servis yanıtı alınamadı; aynı istek kimliğiyle tekrar denenecek.',INVALID_RECEIPT:'Geçerli gönderim makbuzu alınamadı.',FORM_NOT_ALLOWED:'Bu Form kurum servisinde tanımlı değil.',MAPPING_MISSING:'Form soru eşleştirmeleri eksik.',UNSUPPORTED_QUESTION:'Formda desteklenmeyen soru var.',REQUIRED_FIELD_MISSING:'Zorunlu Form alanı eşleştirilmemiş.',AUTH_FAILED:'Servis yetkilendirmesi başarısız.'};
export function ApplicationGoogleForm({id,completed,admin,fullName,confirmedName}:{id:string;completed:boolean;admin:boolean;fullName?:string;confirmedName?:StudentNameParts}){
 const cache=useQueryClient();
 const query=useQuery({queryKey:['application-google-form',id],queryFn:async()=> (await api.get<{url:string|null;configured:boolean;submission:Submission|null;testApproval?:boolean}>(`/applications/${id}/google-form`)).data,refetchInterval:15000});
 const [url,setUrl]=useState(''),[reason,setReason]=useState(''),[busy,setBusy]=useState(false);
 const [nameParts,setNameParts]=useState<StudentNameParts>({givenName:'',familyName:''});
 const needsName = Boolean(admin && fullName && !matchesStudentName(fullName, confirmedName));
 const hasName = Boolean(needsName && (nameParts.givenName.trim() || nameParts.familyName.trim()));
 const validName = matchesStudentName(fullName, nameParts);
 async function submit(e:FormEvent){
  e.preventDefault();if((!admin||url.trim())&&!isValidGoogleFormUrl(url)){await showInvalidGoogleFormPopup();return;}
  if (hasName && !validName) { toast.error('Ad ve soyad başvurudaki tam adla eşleşmelidir.'); return; }
  setBusy(true);try{
   if(admin)await api.post(`/admin/applications/${id}/google-form/retry`,{reason,...(url.trim()?{url:url.trim()}:{}),...(hasName ? { confirmedName: nameParts } : {})});
   else await api.put(`/applications/${id}/google-form`,{url});
   await Promise.all([cache.invalidateQueries({queryKey:['application-google-form',id]}),cache.invalidateQueries({queryKey:['application',id]})]);
   toast.success(admin?'Gönderim yeniden kuyruğa alındı.':'Başvuruya ait Form adresi kaydedildi.');
  }catch(error){
   const response=(error as {response?:{data?:{message?:string;code?:string}}}).response?.data;
   if(response?.code==='INVALID_GOOGLE_FORM_URL')await showInvalidGoogleFormPopup(response.message);
   else toast.error(response?.message??'İşlem kaydedilemedi.');
  }finally{setBusy(false);}
 }
 const data=query.data,job=data?.submission;
 return <section className="panel mt-6"><h2 className="font-semibold">Google Forms gönderimi</h2>
 {query.isPending?<p role="status">Gönderim bilgisi yükleniyor…</p>:query.isError?<p role="alert">Gönderim bilgisi alınamadı.<Button variant="outline" onClick={()=>void query.refetch()}>Yenile</Button></p>:data?.testApproval?<p role="status" className="mt-3 text-sm">Test başvurusu · Google Form gönderimi atlandı.</p>:<>
 <p className="mt-3 text-sm">Başvuru tamamlanması ve Form gönderimi ayrı takip edilir. Gönderim hatası tamamlanmış başvuruyu geri almaz.</p>
 <p className="mt-3 break-all text-sm">Başvuruya kayıtlı adres: {data?.url||'Kaydedilmemiş'}</p>
 {job?.formUrl&&job.formUrl!==data?.url&&<p className="mt-2 break-all text-sm">Gönderim için komisyonun belirlediği adres: {job.formUrl}</p>}
 {!data?.configured&&<p className="mt-3 text-sm text-amber-800">Kurum gönderim servisi yapılandırılmadı; gerçek gönderim yapılamıyor.</p>}
 <p className="mt-3 text-sm" role="status">{job?(labels[job.status]??job.status):completed?'Bu başvuru için gönderim kaydı yok; geçmiş başvurular otomatik gönderilmez.':'Başvuru tamamlandığında gönderim işi oluşturulacak.'}</p>
 {job&&<p className="mt-2 text-sm">Deneme sayısı: {job.attempts}{job.submittedAt&&' · Gönderim zamanı: '+new Date(job.submittedAt).toLocaleString('tr-TR')}</p>}
 {job?.lastError&&job.status!=='SUCCESS'&&<p className="mt-2 text-sm text-amber-800">{errors[job.lastError]??'Servis gönderimi tamamlayamadı. Komisyon kontrol etmelidir.'}</p>}
 {(!admin&&!completed || admin&&completed&&job&&['FAILED','BLOCKED'].includes(job.status))&&<form noValidate onSubmit={submit} className="mt-4 space-y-3">
 {needsName && fullName && <StudentNameFields fullName={fullName} parts={nameParts} disabled={busy} onChange={setNameParts}/>}
 <label className="block text-sm">Google Form URL{admin?' (değişmeyecekse boş bırakın)':''}<input aria-label="Başvuru Google Form URL" type="url" maxLength={500} value={url} onChange={e=>setUrl(e.target.value)} placeholder={data?.url||'https://docs.google.com/forms/...'} className="mt-2 block w-full rounded-lg border border-slate-300 p-3"/></label>
 {admin&&<label className="block text-sm">Yeniden deneme gerekçesi<textarea minLength={10} maxLength={1000} value={reason} onChange={e=>setReason(e.target.value)} className="mt-2 block w-full rounded-lg border border-slate-300 p-3"/></label>}
 <Button disabled={busy||admin&&reason.trim().length<10||hasName&&!validName}>{busy?'Kaydediliyor…':admin?'Gönderimi yeniden kuyruğa al':'Başvuru adresini kaydet'}</Button></form>}
 </>}
 </section>;
}
