import type {FormEvent} from 'react';
import {Button} from '../components/ui/button';
export const emptyAdminFilters={q:'',name:'',studentNumber:'',department:'',academicYear:'',startFrom:'',startTo:'',endFrom:'',endTo:'',googleFormStatus:''};
export type AdminFilters=typeof emptyAdminFilters;
export const formDeliveryLabels:Record<string,string>={NOT_CREATED:'Gönderim kaydı yok',PENDING:'Bekliyor',SENDING:'Gönderiliyor',SUCCESS:'Gönderildi',FAILED:'Başarısız',BLOCKED:'Yapılandırma bekliyor'};
export function AdminApplicationFilters({value,onChange,onApply,onClear,label='Başvuru filtreleri'}:{value:AdminFilters;onChange:(value:AdminFilters)=>void;onApply:(e:FormEvent)=>void;onClear:()=>void;label?:string}){
 const fields:{key:keyof AdminFilters;title:string;type?:string}[]=[
 {key:'q',title:'Genel arama (ad, öğrenci no, e-posta, başvuru no)'},{key:'name',title:'Öğrenci adı'},{key:'studentNumber',title:'Öğrenci numarası'},{key:'department',title:'Bölüm'},{key:'academicYear',title:'Öğretim yılı (örn. 2026-2027)'},
 {key:'startFrom',title:'Staj başlangıcı (en erken)',type:'date'},{key:'startTo',title:'Staj başlangıcı (en geç)',type:'date'},{key:'endFrom',title:'Staj bitişi (en erken)',type:'date'},{key:'endTo',title:'Staj bitişi (en geç)',type:'date'}];
 return <form onSubmit={onApply} aria-label={label} className="mb-5 grid gap-3 border-b border-slate-100 pb-5 text-sm sm:grid-cols-2 lg:grid-cols-5">
 {fields.map(f=><label key={f.key}>{f.title}<input type={f.type??'text'} value={value[f.key]} maxLength={100} onChange={e=>onChange({...value,[f.key]:e.target.value})} className="mt-1 block w-full rounded-lg border border-slate-300 p-2"/></label>)}
 <label>Google Forms durumu<select value={value.googleFormStatus} onChange={e=>onChange({...value,googleFormStatus:e.target.value})} className="mt-1 block w-full rounded-lg border border-slate-300 p-2"><option value="">Tümü</option>{Object.entries(formDeliveryLabels).map(([key,title])=><option key={key} value={key}>{title}</option>)}</select></label>
 <div className="flex gap-2 sm:col-span-2 lg:col-span-5"><Button type="submit" size="sm">Filtrele</Button><Button type="button" size="sm" variant="outline" onClick={onClear}>Filtreleri temizle</Button></div>
 </form>;
}
