import {useState,type FormEvent} from 'react';
import {matchesStudentName,type StudentNameParts} from '@kou/shared';
import {toast} from 'sonner';
import {api} from '../services/api';
import {Button} from '../components/ui/button';
export interface Ek17Candidate {_id:string;version:number;data:{name:string};testApproval?:boolean;confirmedName?:StudentNameParts}
const emptyName:StudentNameParts={givenName:'',familyName:''};
export function Ek17Export({applications,onClear}:{applications:Ek17Candidate[];onClear?:()=>void}){
  const [names,setNames]=useState<Record<string,StudentNameParts>>({});
  const [busy,setBusy]=useState(false);
  const confirmedNameFor=(a:Ek17Candidate)=>matchesStudentName(a.data.name,a.confirmedName)?a.confirmedName:emptyName;
  const nameFor=(a:Ek17Candidate)=>names[a._id]??confirmedNameFor(a);
  const valid=applications.length>0&&applications.length<=100&&applications.every(a=>matchesStudentName(a.data.name,nameFor(a)));
  async function submit(event:FormEvent){
    event.preventDefault();if(!valid||busy)return;setBusy(true);
    try{
      const response=await api.post('/admin/ek17',{applications:applications.map(a=>({id:a._id,version:a.version,...nameFor(a)}))},{responseType:'blob',timeout:120000});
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
    <p className="mt-2 text-sm text-slate-500">Ad ve soyadın birleşimi kayıtlı tam adla eşleşmelidir. Onayda doğrulanan ad ve soyad otomatik gelir.</p>
    <form onSubmit={submit} className="mt-4 space-y-4">
      {applications.map(a=><fieldset key={a._id} className="rounded-lg border border-slate-200 p-3"><legend className="px-1 text-sm font-medium">{a.data.name}</legend><div className="grid gap-3 sm:grid-cols-2">{(['givenName','familyName'] as const).map(key=><label key={key} className="text-sm">{key==='givenName'?'Adı':'Soyadı'}<input aria-label={a.data.name+' '+(key==='givenName'?'adı':'soyadı')} value={nameFor(a)[key]} onChange={e=>{const value=e.target.value;setNames(old=>({...old,[a._id]:{...(old[a._id]??confirmedNameFor(a)),[key]:value}}));}} required maxLength={500} className="mt-1 block w-full rounded-lg border border-slate-300 p-2"/></label>)}</div></fieldset>)}
      <div className="flex flex-wrap gap-3"><Button disabled={!valid||busy}>{busy?'Oluşturuluyor…':'Ek-17 oluştur ve indir'}</Button>{onClear&&<Button type="button" variant="outline" disabled={busy} onClick={onClear}>Seçimi temizle</Button>}</div>
    </form>
  </section>;
}
