import {useState,type FormEvent} from 'react';
import {toast} from 'sonner';
import {api} from '../services/api';
import {Button} from '../components/ui/button';
export interface Ek17Candidate {_id:string;version:number;data:{name:string};testApproval?:boolean}
const normalize=(s:string)=>s.normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleUpperCase('tr-TR');
export function Ek17Export({applications,onClear}:{applications:Ek17Candidate[];onClear?:()=>void}){
  const [names,setNames]=useState<Record<string,{givenName:string;familyName:string}>>({});
  const [busy,setBusy]=useState(false);
  const valid=applications.length>0&&applications.length<=100&&applications.every(a=>{
    const n=names[a._id];return n?.givenName.trim()&&n.familyName.trim()&&normalize(n.givenName+' '+n.familyName)===normalize(a.data.name);
  });
  async function submit(event:FormEvent){
    event.preventDefault();if(!valid||busy)return;setBusy(true);
    try{
      const response=await api.post('/admin/ek17',{applications:applications.map(a=>({id:a._id,version:a.version,...names[a._id]}))},{responseType:'blob',timeout:120000});
      const mime=String(response.headers?.['content-type']??'');
      const url=URL.createObjectURL(new Blob([response.data],{type:mime}));
      const anchor=document.createElement('a');anchor.href=url;
      const prefix=applications.some(a=>a.testApproval)?'ek17-test':'ek17';
      anchor.download=prefix+(mime.includes('zip')?'-toplu.zip':'.xlsx');document.body.appendChild(anchor);
      try{anchor.click();}finally{anchor.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
      toast.success('Ek-17 çıktısı oluşturuldu; indirme başlatıldı.');
    }catch(error){
      let message='Ek-17 üretilemedi. Başvuru doğrulamalarını kontrol edin.';
      const data=(error as {response?:{data?:unknown}}).response?.data;
      try{const body=data instanceof Blob?JSON.parse(await data.text()):data;if(body&&typeof body==='object'&&'message' in body&&typeof body.message==='string')message=body.message;}catch{/* Keep the safe fallback. */}
      toast.error(message);
    }finally{setBusy(false);}
  }
  return <section className="panel my-6" aria-label="Ek-17 üretimi"><h2 className="font-semibold">Ek-17 Excel üretimi</h2>
    <p className="mt-3 text-sm">{applications.length} başvuru seçili. Bölüm ve öğretim yılına göre, dosya başına en fazla 17 öğrenci yerleştirilir. Birden fazla dosya ZIP olarak indirilir. Seçimler sayfalar arasında korunur; Yenile seçimi temizler.</p>
    <p className="mt-2 text-sm text-slate-500">Ad ve soyad ayrı saklanmadığından aşağıda doğrulayın; birleşimleri kayıtlı tam adla aynı olmalıdır. Şablonun boş ikinci sayfası korunur. Devam edilmeyen günler ve düzenleyen/imza bilgileri bilinmediği için boş kalır.</p>
    <form onSubmit={submit} className="mt-4 space-y-4">
      {applications.map(a=><fieldset key={a._id} className="rounded-lg border border-slate-200 p-3"><legend className="px-1 text-sm font-medium">{a.data.name}</legend><div className="grid gap-3 sm:grid-cols-2">{(['givenName','familyName'] as const).map(key=><label key={key} className="text-sm">{key==='givenName'?'Adı':'Soyadı'}<input aria-label={a.data.name+' '+(key==='givenName'?'adı':'soyadı')} value={names[a._id]?.[key]??''} onChange={e=>setNames(old=>({...old,[a._id]:{...(old[a._id]??{givenName:'',familyName:''}),[key]:e.target.value}}))} required maxLength={500} className="mt-1 block w-full rounded-lg border border-slate-300 p-2"/></label>)}</div></fieldset>)}
      <div className="flex flex-wrap gap-3"><Button disabled={!valid||busy}>{busy?'Oluşturuluyor…':'Ek-17 oluştur ve indir'}</Button>{onClear&&<Button type="button" variant="outline" disabled={busy} onClick={onClear}>Seçimi temizle</Button>}</div>
    </form>
  </section>;
}
