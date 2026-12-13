import {useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {statusLabels,type ApplicationStatus} from '@kou/shared';
import {api} from '../services/api';
import {Button} from '../components/ui/button';
import {useAuth} from './Auth';
import {AdminApplicationFilters,emptyAdminFilters} from './AdminApplicationFilters';
interface Report{total:number;completed:number;awaitingReview:number;missing:number;invalid:number;assessed:number;unassessed:number;generatedAt:string;policy:string;byAcademicYearAndStatus:{academicYear:string;status:string;count:number}[]}
export function AdminReports(){
 const {user}=useAuth();
 const [draft,setDraft]=useState({...emptyAdminFilters}),[status,setStatus]=useState('');
 const [applied,setApplied]=useState({...emptyAdminFilters,status:''});
 const query=useQuery({queryKey:['admin-application-report',user?.id,applied],retry:false,queryFn:async()=>{
  const params=Object.fromEntries(Object.entries(applied).map(([k,v])=>[k,v.trim()||undefined]));
  return (await api.get<Report>('/admin/reports/applications',{params,timeout:30000})).data;
 }});
 return <section className="panel mt-6" aria-label="Başvuru raporları"><h2 className="font-semibold">Başvuru raporları</h2>
 <p className="mt-2 text-sm text-slate-500">Bu bölümün filtrelerine uyan, silinmemiş başvuruların kayıtlı verileri hesaplanır. Eksik ve hatalı sayıları örtüşebilir; imza/kaşe beklemesi eksik belge olarak sayılmaz.</p>
 <label className="my-4 block text-sm">Rapor başvuru durumu<select className="ml-3 rounded-lg border border-slate-300 p-2" value={status} onChange={e=>setStatus(e.target.value)}><option value="">Tümü</option>{Object.entries(statusLabels).map(([key,title])=><option value={key} key={key}>{title}</option>)}</select></label>
 <AdminApplicationFilters label="Rapor filtreleri" value={draft} onChange={setDraft} onApply={e=>{e.preventDefault();setApplied({...draft,status});}} onClear={()=>{setDraft({...emptyAdminFilters});setStatus('');setApplied({...emptyAdminFilters,status:''});}}/>
 <Button size="sm" variant="outline" disabled={query.isFetching} onClick={()=>void query.refetch()}>Raporu yenile</Button>
 {query.isPending?<p role="status" className="mt-4">Rapor hesaplanıyor…</p>:query.isError?<p role="alert" className="mt-4 text-danger">{(query.error as {response?:{data?:{message?:string}}}).response?.data?.message??'Rapor alınamadı. Filtreleri kontrol edip yeniden deneyin.'}</p>:<>
 <dl className="mt-5 grid gap-4 sm:grid-cols-3">{[['Toplam başvuru',query.data.total],['Tamamlanan',query.data.completed],['İnceleme bekleyen / incelenen',query.data.awaitingReview],['Eksik alanı olan',query.data.missing],['Hatalı / uyuşmayan alanı olan',query.data.invalid],['Raporu eksik / eski',query.data.unassessed]].map(([label,value])=><div key={label} className="rounded-lg bg-slate-50 p-3"><dt className="text-xs text-slate-500">{label}</dt><dd className="mt-2 text-xl font-semibold">{value}</dd></div>)}</dl>
 <p className="mt-3 text-xs text-slate-500">Eksik/hatalı ölçümleri, güncel {query.data.policy} politikasıyla kaydedilmiş {query.data.assessed} rapora dayanır. Yeniden doğrulama yapılmaz; raporsuz/eski kayıtlar temiz sayılmaz. Oluşturulma: {new Date(query.data.generatedAt).toLocaleString('tr-TR')}</p>
 <h3 className="mt-5 font-medium">Öğretim yılı ve durum dağılımı</h3>
 {query.data.byAcademicYearAndStatus.length?<div className="mt-3 overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{['Öğretim yılı','Durum','Başvuru'].map(t=><th className="border-b p-2" key={t}>{t}</th>)}</tr></thead><tbody>{query.data.byAcademicYearAndStatus.map(row=><tr key={row.academicYear+':'+row.status}><td className="border-b p-2">{row.academicYear==='UNSPECIFIED'?'Belirtilmemiş':row.academicYear}</td><td className="border-b p-2">{statusLabels[row.status as ApplicationStatus]??row.status}</td><td className="border-b p-2">{row.count}</td></tr>)}</tbody></table></div>:<p className="mt-3 text-sm text-slate-500">Bu filtrelerde başvuru bulunmuyor.</p>}
 </>}
 </section>;
}
