import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { isValidGoogleFormUrl, matchesStudentName, type StudentNameParts } from '@kou/shared';
import { toast } from 'sonner';
import { api } from '../services/api';
import { Button } from '../components/ui/button';
import { confirmAction } from '../components/confirm';
import { showInvalidGoogleFormPopup } from './GoogleFormCard';
import { StudentNameFields } from './StudentNameFields';
type Submission={status:string;attempts:number;lastError?:string;lastAttemptAt?:string;nextAttemptAt?:string;submittedAt?:string;receipt?:string;formUrl?:string;driveFileUrl?:string};
const labels:Record<string,string>={PENDING:'Gönderim bekliyor',SENDING:'Gönderiliyor',SUCCESS:'Gönderildi ve makbuz doğrulandı',FAILED:'Gönderim başarısız',BLOCKED:'Servis yapılandırması bekleniyor'};
const errors:Record<string,string>={BRIDGE_NOT_CONFIGURED:'Kurum Google Form servisi yapılandırılmadı.',BRIDGE_ACCESS_DENIED:'Google Apps Script erişim izni vermedi (401/403). Web uygulamasının erişim ayarlarını kontrol edin.',BRIDGE_NOT_FOUND:'Google Apps Script dağıtım adresi bulunamadı (404). Etkin web uygulaması adresini kontrol edin.',BRIDGE_HTTP_ERROR:'Google Apps Script HTTP hatası döndürdü. Dağıtım adresini ve erişim ayarlarını kontrol edin.',FORM_URL_REQUIRED:'Başvuruya Form URL kaydedilmemiş.',SOURCE_CHANGED:'Başvuru kaynakları değişmiş; komisyon incelemesi gerekli.',NETWORK_OR_TIMEOUT:'Servis yanıtı alınamadı; aynı istek kimliğiyle tekrar denenecek.',INVALID_RECEIPT:'Geçerli gönderim makbuzu alınamadı.',FORM_NOT_ALLOWED:'Bu Form kurum servisinde tanımlı değil.',MAPPING_MISSING:'Form soru eşleştirmeleri eksik.',UNSUPPORTED_QUESTION:'Formda desteklenmeyen soru var.',REQUIRED_FIELD_MISSING:'Zorunlu Form alanı eşleştirilmemiş.',AUTH_FAILED:'Servis yetkilendirmesi başarısız. Apps Script BRIDGE_TOKEN ve sunucu token değerlerini kontrol edin.',TEST_APPLICATION:'Test gönderimi bu ortamda etkin değil.'};
Object.assign(errors,{
 DOCUMENT_CONFIG_MISSING:'Apps Script Drive klasörü ve belge bağlantısı ayarları eksik veya eski dağıtım kullanılıyor.',
 DOCUMENT_UNAVAILABLE:'Ek-16 belgesi okunamadı veya bütünlüğü doğrulanamadı.',
 DOCUMENT_INVALID:'Ek-16 dosyası geçersiz.',
 DOCUMENT_SOURCE_CHANGED:'Daha önce aktarılan Ek-16 dosyası değişmiş.',
 DOCUMENT_CONFLICT:'Drive klasöründe aynı başvuru için çelişen dosyalar var.',
 DOCUMENT_UPLOAD_FAILED:'Ek-16 dosyası Google Drive’a aktarılamadı.',
 DOCUMENT_RECEIPT_MISSING:'Ek-16 dosyasının Drive aktarımı doğrulanamadı.',
 DELIVERY_FAILED:'Google Apps Script Form yanıtını kaydedemedi.',
 GOOGLE_PERMISSION_REQUIRED:'Yayımlanmış Apps Script için Google Form veya Drive izni gerekiyor.',
 FORM_NOT_ACCEPTING:'Google Form şu anda yanıt kabul etmiyor.',
 FORM_ACCESS_FAILED:'Google Form veya teknik soru kimliklerine erişilemedi.',
 FORM_RESPONSE_READ_FAILED:'Mevcut Google Form yanıtları okunamadı.',
 FORM_PREPARE_FAILED:'Google Form yanıt nesnesi hazırlanamadı.',
 FORM_MAPPING_FAILED:'Google Form soru yanıtları oluşturulamadı.',
 FORM_VALIDATE_FAILED:'Google Form soruları denetlenemedi.',
 FORM_SUBMIT_FAILED:'Drive dosyası hazırlanmış olsa bile Google Form yanıtı kaydedilemedi.',
});
export function ApplicationGoogleForm({id,completed,admin,fullName,confirmedName}:{id:string;completed:boolean;admin:boolean;fullName?:string;confirmedName?:StudentNameParts}){
 const cache=useQueryClient();
 const query=useQuery({queryKey:['application-google-form',id],queryFn:async()=> (await api.get<{url:string|null;configured:boolean;submission:Submission|null;testApproval?:boolean;testDeliveryAllowed?:boolean}>(`/applications/${id}/google-form`)).data,refetchInterval:15000});
 const data=query.data,job=data?.submission;
 const canStartTest=Boolean(admin&&completed&&data?.testDeliveryAllowed&&!job);
 const canRetry=Boolean(admin&&completed&&job&&['FAILED','BLOCKED'].includes(job.status)&&(!data?.testApproval||data.testDeliveryAllowed));
 const [url,setUrl]=useState(''),[reason,setReason]=useState(''),[busy,setBusy]=useState(false);
 const [nameParts,setNameParts]=useState<StudentNameParts>({givenName:'',familyName:''});
 const needsName = Boolean(admin && fullName && !matchesStudentName(fullName, confirmedName));
 const hasName = Boolean(needsName && (nameParts.givenName.trim() || nameParts.familyName.trim()));
 const validName = matchesStudentName(fullName, nameParts);
 async function submit(e:FormEvent){
  e.preventDefault();if((!admin||url.trim()||canStartTest&&!data?.url)&&!isValidGoogleFormUrl(url.trim())){await showInvalidGoogleFormPopup();return;}
  if (hasName && !validName) { toast.error('Ad ve soyad başvurudaki tam adla eşleşmelidir.'); return; }
  if(admin&&data?.testApproval&&!await confirmAction('Test başvurusunu Google Form’a gönder?', 'Bu işlem yapılandırılmış Google Form’da gerçek bir yanıt oluşturabilir.'))return;
  setBusy(true);try{
   if(admin)await api.post(`/admin/applications/${id}/google-form/retry`,{reason,...(url.trim()?{url:url.trim()}:{}),...(hasName ? { confirmedName: nameParts } : {}),...(data?.testApproval?{testDelivery:true}:{})});
   else await api.put(`/applications/${id}/google-form`,{url});
   await Promise.all([cache.invalidateQueries({queryKey:['application-google-form',id]}),cache.invalidateQueries({queryKey:['application',id]}),cache.invalidateQueries({queryKey:['applications']})]);
   toast.success(canStartTest?'Test gönderimi kuyruğa alındı.':admin?'Gönderim yeniden kuyruğa alındı.':'Başvuruya ait Form adresi kaydedildi.');
  }catch(error){
   const response=(error as {response?:{data?:{message?:string;code?:string}}}).response?.data;
   if(response?.code==='INVALID_GOOGLE_FORM_URL')await showInvalidGoogleFormPopup(response.message);
   else toast.error(response?.message??'İşlem kaydedilemedi.');
  }finally{setBusy(false);}
 }
 return <section className="panel mt-6"><h2 className="font-semibold">Google Forms gönderimi</h2>
 {query.isPending?<p role="status">Gönderim bilgisi yükleniyor…</p>:query.isError?<p role="alert">Gönderim bilgisi alınamadı.<Button variant="outline" onClick={()=>void query.refetch()}>Yenile</Button></p>:<>
 {data?.testApproval&&<p className="mt-3 text-sm font-medium">Test başvurusu</p>}
 <p className="mt-3 text-sm">Başvuru tamamlanması ve Form gönderimi ayrı takip edilir. Gönderim hatası tamamlanmış başvuruyu geri almaz.</p>
 <p className="mt-3 break-all text-sm">Başvuruya kayıtlı adres: {data?.url||'Kaydedilmemiş'}</p>
 {job?.formUrl&&job.formUrl!==data?.url&&<p className="mt-2 break-all text-sm">Gönderim için komisyonun belirlediği adres: {job.formUrl}</p>}
 {!data?.configured&&<p className="mt-3 text-sm text-amber-800">Kurum gönderim servisi yapılandırılmadı; gerçek gönderim yapılamıyor.</p>}
 <p className="mt-3 text-sm" role="status">{job?(labels[job.status]??job.status):canStartTest?'Bu test başvurusu için gönderim henüz oluşturulmadı.':completed?'Bu başvuru için gönderim kaydı yok; geçmiş başvurular otomatik gönderilmez.':'Başvuru tamamlandığında gönderim işi oluşturulacak.'}</p>
 {job&&<p className="mt-2 text-sm">Deneme sayısı: {job.attempts}{job.submittedAt&&' · Gönderim zamanı: '+new Date(job.submittedAt).toLocaleString('tr-TR')}</p>}
 {job?.lastAttemptAt&&job.status!=='SUCCESS'&&<p className="mt-2 text-sm text-slate-500">Son deneme: {new Date(job.lastAttemptAt).toLocaleString('tr-TR')}</p>}
 {job?.status==='PENDING'&&job.nextAttemptAt&&<p className="mt-2 text-sm text-slate-500">{Date.parse(job.nextAttemptAt)>Date.now()?'Sonraki deneme: '+new Date(job.nextAttemptAt).toLocaleString('tr-TR'):'Gönderim sırası bekleniyor.'}</p>}
 {job?.status==='SUCCESS'&&job.driveFileUrl&&/^https:\/\/drive\.google\.com\/file\/d\/[A-Za-z0-9_-]+\/view$/.test(job.driveFileUrl)&&<a className="mt-2 block text-sm font-medium text-teal" href={job.driveFileUrl} target="_blank" rel="noreferrer">Google Drive’daki Ek-16 belgesini aç</a>}
 {job?.lastError&&job.status!=='SUCCESS'&&<p className="mt-2 text-sm text-amber-800">{errors[job.lastError]??'Servis gönderimi tamamlayamadı. Komisyon kontrol etmelidir.'}</p>}
 {(!admin&&!completed || canRetry || canStartTest)&&<form noValidate onSubmit={submit} className="mt-4 space-y-3">
 {needsName && fullName && <StudentNameFields fullName={fullName} parts={nameParts} disabled={busy} onChange={setNameParts}/>}
 <label className="block text-sm">Google Form URL{admin?' (değişmeyecekse boş bırakın)':''}<input aria-label="Başvuru Google Form URL" type="url" maxLength={500} value={url} onChange={e=>setUrl(e.target.value)} placeholder={data?.url||'https://docs.google.com/forms/...'} className="mt-2 block w-full rounded-lg border border-slate-300 p-3"/></label>
 {admin&&<label className="block text-sm">{canStartTest?'Test gönderimi gerekçesi':'Yeniden deneme gerekçesi'}<textarea minLength={10} maxLength={1000} value={reason} onChange={e=>setReason(e.target.value)} className="mt-2 block w-full rounded-lg border border-slate-300 p-3"/></label>}
 {admin&&data?.testApproval&&needsName&&<p className="text-xs text-slate-500">Ad ve soyad boş bırakılırsa test gönderiminde tam adın son kelimesi soyad olarak kullanılır.</p>}
 <Button disabled={busy||admin&&reason.trim().length<10||hasName&&!validName}>{busy?'Kaydediliyor…':canStartTest?'Test başvurusunu Google Form’a gönder':admin?'Gönderimi yeniden kuyruğa al':'Başvuru adresini kaydet'}</Button></form>}
 </>}
 </section>;
}
