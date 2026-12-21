import { PdfPreview } from '../components/PdfPreview';
import {AdminApplicationFilters,emptyAdminFilters,formDeliveryLabels} from './AdminApplicationFilters';
import { Ek17Export, type Ek17Candidate } from './Ek17Export';
import { ApplicationGoogleForm } from './ApplicationGoogleForm';
import { ReviewControls } from './ReviewControls';
import { ExtractionView } from './ExtractionView';
import { ComparisonView } from './ComparisonView';
import { AdminApplicationActions } from './AdminApplicationActions';
import { ValidationReportView } from './ValidationReportView';
import type { ApplicationValidationReport, StudentNameParts } from '@kou/shared';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { statusLabels, type ApplicationInput, type ApplicationStatus } from '@kou/shared';
import { Download, Eye, FileText, RefreshCw, Search, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../services/api';
import { Button } from '../components/ui/button';
import { useAuth } from './Auth';
interface Doc { _id: string; originalName: string; mime: string; size: number; createdAt: string }
interface RecordData { confirmedName?: StudentNameParts; googleFormUrl?: string | null; testApproval?: boolean; testApprovalAllowed?: boolean; testDeliveryAllowed?: boolean; googleForm?:{status:string;sourceChanged:boolean};ocr?:{status:string;lowConfidence:number}|null; _id: string; number: string; status: ApplicationStatus; data: ApplicationInput; document: Doc; student: { name: string; email?: string }; calculatedDays: number | null; createdAt: string; version: number; documentVersion: number; manualChecks?: Record<string, boolean>; history: { _id: string; status: ApplicationStatus; note: string; at: string }[] }
type Report = Partial<ApplicationValidationReport> & { calculatedDays: number | null; engineComplete: boolean; issues: string[]; warnings: string[] };
export function ApplicationList({ admin = false, completed = false }: { admin?: boolean; completed?: boolean }) {
  const [status, setStatus] = useState(''), [page, setPage] = useState(1);
  const [selected,setSelected] = useState<Record<string,Ek17Candidate>>({});
  const emptyFilters = emptyAdminFilters;
  const [draft, setDraft] = useState(emptyFilters), [filters, setFilters] = useState(emptyFilters);
  const { user } = useAuth(); const base = admin ? '/admin' : '/student';
  const adminParams = admin ? Object.fromEntries(Object.entries(filters).map(([k, v]) => [k, v.trim() || undefined])) : {};
  const q = useQuery({ queryKey: ['applications', user?.id, completed, status, page, adminParams], queryFn: async () => (await api.get<{ items: RecordData[]; total: number; pageSize: number }>(admin && completed ? '/admin/applications/completed' : admin ? '/admin/applications' : '/students/me/applications', { params: { status: completed ? 'COMPLETED' : status || undefined, page, ...adminParams } })).data, refetchInterval: query => admin && query.state.data?.items.some(item => ['PENDING', 'SENDING'].includes(item.googleForm?.status ?? '')) ? 15000 : false });
  const filterControl = 'mt-1 block w-full rounded-lg border border-slate-300 p-2';
  const applyFilters = (event: FormEvent) => { event.preventDefault(); if (draft.startFrom && draft.startTo && draft.startFrom > draft.startTo || draft.endFrom && draft.endTo && draft.endFrom > draft.endTo) { toast.error('Tarih aralığı ters sıralı.'); return; } setFilters(draft); setPage(1); };
  const clearFilters = () => { setDraft(emptyFilters); setFilters(emptyFilters); setPage(1); };
  return <><div className="mb-7 flex flex-wrap items-center justify-between gap-4"><div><h1 className="text-3xl font-semibold text-primary">{completed ? 'Tamamlanan belgeler' : admin ? 'Başvuru yönetimi' : 'Başvurularım'}</h1><p className="mt-3 text-sm text-slate-500">Staj tarihlerini, belge sürümünü ve güncel başvuru durumunu takip edin.</p></div>{!admin && <div className="flex flex-wrap gap-3"><Button asChild variant="outline"><a href="/api/v1/student/ek16-template" download="ek-16.docx"><Download size={16}/>Ek-16 şablonunu indir</a></Button><Button asChild><Link to="/student/upload"><Upload size={16}/>Yeni Ek-16 başvurusu</Link></Button></div>}</div>{admin&&completed&&<Ek17Export applications={Object.values(selected)} onClear={()=>setSelected({})}/>}<section className="panel">{admin && <AdminApplicationFilters value={draft} onChange={setDraft} onApply={applyFilters} onClear={clearFilters}/>}<div className="mb-5 flex flex-wrap items-end justify-between gap-3">{!completed && <label className="text-sm">Başvuru durumu<select value={status} onChange={e => { setStatus(e.target.value); setPage(1); }} className="ml-3 rounded-lg border border-slate-300 p-2"><option value="">Tümü</option>{Object.entries(statusLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>}<Button variant="outline" onClick={() => { if(admin&&completed)setSelected({});void q.refetch(); }} disabled={q.isFetching}><RefreshCw size={16}/>Yenile</Button></div>{q.isPending ? <p role="status" className="animate-pulse py-10 text-slate-500">Başvurular yükleniyor…</p> : q.isError ? <p role="alert" className="py-8 text-danger">Başvurular alınamadı. Yenile düğmesiyle tekrar deneyin.</p> : <>{q.data.items.length ? <div className="overflow-x-auto"><table className="w-full whitespace-nowrap text-left text-sm"><thead className="border-b text-xs text-slate-500"><tr>{[...(admin&&completed?['Ek-17 seç']:[]), 'Başvuru no', ...(admin ? ['Öğrenci', 'Öğrenci no', 'Bölüm', 'Öğretim yılı'] : []), 'Dosya', 'Yükleme tarihi', 'Staj tarihleri', 'Gün', 'Durum', ...(admin?['Google Forms','OCR']:[]), 'İşlem'].map(t => <th key={t} className="px-3 py-3">{t}</th>)}</tr></thead><tbody>{q.data.items.map(a => <tr key={a._id} className="border-b border-slate-100">{admin&&completed&&<td className="px-3 py-4"><input type="checkbox" aria-label={a.data.name+" başvurusunu seç"} checked={Boolean(selected[a._id])} disabled={!selected[a._id]&&Object.keys(selected).length>=100} onChange={e=>setSelected(old=>{const next={...old};if(e.target.checked)next[a._id]=a;else delete next[a._id];return next;})}/></td>}<td className="px-3 py-4 font-medium">{a.number}</td>{admin && <><td className="px-3 py-4">{a.student?.name ?? '—'}</td><td className="px-3 py-4">{a.data.studentNumber || '—'}</td><td className="max-w-48 truncate px-3 py-4" title={a.data.department}>{a.data.department || '—'}</td><td className="px-3 py-4">{a.data.academicYear||'—'}</td></>}<td className="max-w-48 truncate px-3 py-4" title={a.document?.originalName}>{a.document?.originalName ?? '—'}</td><td className="px-3 py-4">{new Date(a.document?.createdAt ?? a.createdAt).toLocaleDateString('tr-TR')}</td><td className="px-3 py-4">{a.data.startDate} – {a.data.endDate}</td><td className="px-3 py-4">{a.calculatedDays ?? 'Takvim eksik'}</td><td className="px-3 py-4"><StatusBadge status={a.status} testApproval={a.testApproval}/></td>{admin&&<><td className="px-3 py-4">{a.googleForm?.status==="SKIPPED_TEST"?"Test · Atlandı":formDeliveryLabels[a.googleForm?.status??"NOT_CREATED"]??"Bilinmeyen durum"}{a.googleForm?.sourceChanged&&<span className="block text-xs text-amber-800">Gönderim kaynağı değişmiş</span>}</td><td className="px-3 py-4">{a.ocr?({EXTRACTED:"Alanlar okundu",PARTIAL:"Kısmi okuma",FAILED:"Okuma başarısız",EXTRACTION_UNAVAILABLE:"Okuma kullanılamıyor"}[a.ocr.status]??a.ocr.status):"Okuma kaydı yok"}{Boolean(a.ocr?.lowConfidence)&&<span className="block text-xs text-amber-800">Düşük güven: {a.ocr?.lowConfidence}</span>}</td></>}<td className="px-3 py-4"><Link to={`${base}/applications/${a._id}`} className="font-medium text-teal">Detay</Link>{!admin && a.status === 'INVALID' && <Link to={`${base}/applications/${a._id}/edit`} className="ml-4 text-teal">Düzelt / yeniden yükle</Link>}</td></tr>)}</tbody></table></div> : <div className="py-12 text-center"><FileText className="mx-auto text-slate-400" size={32}/><h2 className="mt-4 font-semibold">{completed ? 'Tamamlanan belge bulunmuyor' : 'Bu filtrede başvuru bulunmuyor'}</h2><p className="mt-2 text-sm text-slate-500">{admin ? 'Öğrencilerin gönderdiği başvurular burada listelenir.' : 'Yeni Ek-16 başvurusu oluşturarak süreci başlatabilirsiniz.'}</p></div>}<div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500"><span>{q.data.total} başvuru · Sayfa {page}</span><div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => setPage(p => p - 1)} disabled={page === 1}>Önceki</Button><Button size="sm" variant="outline" onClick={() => setPage(p => p + 1)} disabled={page * q.data.pageSize >= q.data.total}>Sonraki</Button></div></div></>}</section></>;
}
export function StatusBadge({ status, testApproval }: { status: ApplicationStatus; testApproval?: boolean }) { return <span className={`rounded-full px-3 py-1 text-xs ${status === 'INVALID' ? 'bg-red-50 text-danger' : status === 'COMPLETED' || status === 'APPROVED' ? 'bg-success/10 text-success' : 'bg-teal/10 text-teal'}`}>{statusLabels[status]}{testApproval && ' · Test'}</span>; }
export function ApplicationDetail() {
  const { id } = useParams(); const { user } = useAuth(); const admin = user?.role === 'ROLE_ADMIN';
  const q = useQuery({ queryKey: ['application', id], queryFn: async () => (await api.get<RecordData>('/applications/' + id)).data });
  const report = useQuery({ queryKey: ['report', id], queryFn: async () => (await api.get<Report>('/applications/' + id + '/report', { timeout: 30000 })).data });
  if (q.isPending) return <p role="status">Başvuru yükleniyor…</p>;
  if (q.isError) return <div className="panel" role="alert">Başvuru alınamadı veya erişim yetkiniz bulunmuyor.<Button className="ml-4" onClick={() => void q.refetch()}>Tekrar dene</Button></div>;
  const a = q.data;
  return <><div className="mb-7 flex flex-wrap items-center justify-between gap-4"><div><Link className="text-sm text-teal" to={admin ? '/admin/applications' : '/student/applications'}>← Başvurulara dön</Link><h1 className="mt-3 break-all text-2xl font-semibold text-primary">{a.number}</h1><p className="mt-2 text-sm text-slate-500">{a.student?.name} · Sürüm {a.documentVersion ?? 1}</p></div><StatusBadge status={a.status} testApproval={a.testApproval}/></div>{!admin && a.status === 'INVALID' && <Button asChild className="mb-5"><Link to={`/student/applications/${id}/edit`}>Düzelt ve yeniden yükle</Link></Button>}
    <div className="grid items-start gap-6 xl:grid-cols-2"><section className="panel min-w-0"><h2 className="mb-4 font-semibold">Yüklenen belge</h2><DocumentViewer key={a.document._id} document={a.document}/></section><section className="panel"><h2 className="font-semibold">Girilen form bilgileri</h2><p className="mt-2 text-xs text-slate-500">Bu alanlar öğrenci tarafından girildi; belgeyle eşleşmeleri manuel incelenmelidir.</p><dl className="mt-5 grid gap-4 sm:grid-cols-2">{Object.entries(a.data).map(([key, value]) => <div key={key}><dt className="text-xs text-slate-500">{fieldLabels[key] ?? key}</dt><dd className="mt-1 break-words text-sm">{key === 'workingDays' ? (value as number[]).map(d => ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'][d]).join(', ') : typeof value === 'boolean' ? value ? 'Evet' : 'Hayır' : String(value === '' || value === null || value === undefined ? '—' : value)}</dd></div>)}</dl></section></div>
    {admin && <ReviewControls key={a.version} application={a} report={report.data}/>}
    <section className="panel mt-6"><h2 className="font-semibold">Doğrulama raporu</h2>{report.isPending ? <p role="status" className="mt-3">Rapor yükleniyor…</p> : report.isError || !report.data ? <p role="alert" className="mt-3 text-danger">Rapor alınamadı.<Button onClick={() => void report.refetch()} variant="outline" className="ml-3">Tekrar dene</Button></p> : <ValidationReportView report={report.data}/>}</section>
    <ExtractionView applicationId={a._id} labels={fieldLabels}/>
    <ComparisonView applicationId={a._id} admin={admin} status={a.status} fieldLabels={fieldLabels}/>
    <ApplicationGoogleForm id={a._id} completed={a.status==='COMPLETED'} admin={admin} fullName={a.data.name} confirmedName={a.confirmedName}/>
    {admin&&a.status==='COMPLETED'&&<Ek17Export applications={[a]}/>}
    {admin && <AdminApplicationActions id={a._id} version={a.version}/>}
    <section className="panel mt-6"><h2 className="font-semibold">Başvuru geçmişi</h2><ol className="mt-4 divide-y divide-slate-100">{a.history.map(h => <li key={h._id} className="py-4"><div className="flex flex-wrap justify-between gap-2"><span className="text-sm font-medium">{statusLabels[h.status]}</span><time className="text-xs text-slate-400">{new Date(h.at).toLocaleString('tr-TR')}</time></div><p className="mt-2 text-sm text-slate-500">{h.note}</p></li>)}</ol></section>
  </>;
}
function DocumentViewer({ document: doc }: { document: Doc }) {
  const [url, setUrl] = useState(''), [busy, setBusy] = useState(false);
  const [restoreFile, setRestoreFile] = useState<File>();
  const cache = useQueryClient();
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  async function preview() {
    setBusy(true);
    try { const response = await api.get(`/documents/${doc._id}/download`, { responseType: 'blob', timeout: 30000 }); setUrl(URL.createObjectURL(new Blob([response.data], { type: doc.mime }))); }
    catch { toast.error('Belge alınamadı.'); } finally { setBusy(false); }
  }
  async function restore() {
    if (!restoreFile) return;
    setBusy(true);
    try {
      const body = new FormData();
      body.append('file', restoreFile);
      await api.post(`/documents/${doc._id}/restore`, body, { timeout: 60000 });
      setRestoreFile(undefined);
      await cache.invalidateQueries({ queryKey: ['application-google-form'] });
      toast.success('Orijinal belge geri yüklendi.');
    } catch (error) {
      toast.error((error as { response?: { data?: { message?: string } } }).response?.data?.message ?? 'Belge geri yüklenemedi.');
    } finally { setBusy(false); }
  }
  return <><p className="break-all text-sm">{doc.originalName}</p><p className="mt-2 text-xs text-slate-500">{(doc.size / 1024 / 1024).toFixed(2)} MB · {doc.mime}</p><div className="mt-4 flex flex-wrap gap-3"><Button asChild variant="outline"><a href={`/api/v1/documents/${doc._id}/download`}><Download size={16}/>Belgeyi indir</a></Button>{(doc.mime.startsWith('image/') || doc.mime === 'application/pdf') && <Button onClick={preview} disabled={busy}><Eye size={16}/>{busy ? 'Açılıyor…' : 'Önizlemeyi aç'}</Button>}</div>{url && (doc.mime === 'application/pdf' ? <PdfPreview key={url} url={url} filename={doc.originalName} title="Yüklenen belge önizlemesi"/> : <img src={url} alt="Yüklenen Ek-16 belgesi" className="mt-5 max-h-[36rem] max-w-full rounded-lg border"/>)}{!doc.mime.startsWith('image/') && doc.mime !== 'application/pdf' && <p className="mt-5 text-sm leading-6 text-slate-500">Word belgeleri tarayıcı içinde görüntülenemez. Dosyayı indirip Word veya uyumlu bir uygulamayla açın.</p>}
    <details className="mt-5 text-sm"><summary className="cursor-pointer font-medium text-teal">Orijinal belgeyi geri yükle</summary>
      <p className="mt-2 text-slate-500">Dosya eksikse daha önce yüklediğiniz dosyanın aynısını seçin.</p>
      <input type="file" aria-label="Geri yüklenecek orijinal belge" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png" disabled={busy} onChange={event => setRestoreFile(event.target.files?.[0])} className="mt-3 block w-full rounded-lg border border-slate-300 p-3"/>
      <Button type="button" variant="outline" className="mt-3" onClick={() => void restore()} disabled={busy || !restoreFile}><Upload size={16}/>Belgeyi geri yükle</Button>
    </details></>;
}
const fieldLabels: Record<string, string> = { neighborhood: "Mahalle", street: "Cadde / sokak", buildingNumber: "Bina numarası", apartmentNumber: "Daire numarası", district: "İlçe", city: "İl", companyNeighborhood: "İşyeri mahallesi", companyStreet: "İşyeri cadde / sokak", companyBuildingNumber: "İşyeri bina numarası", companyApartmentNumber: "İşyeri daire numarası", companyDistrict: "İşyeri ilçesi", companyCity: "İşyeri ili", name: 'Ad soyad', studentNumber: 'Öğrenci numarası', identityNumber: 'TC / yabancı kimlik', nationality: 'Uyruk', department: 'Bölüm', birthDate: 'Doğum tarihi', academicYear: 'Öğretim yılı', semester: 'Yarıyıl', previousInternshipDays: 'Önceki staj günü', email: 'E-posta', phone: 'Telefon', address: 'İkametgâh adresi', healthStatus: 'Sağlık yardımı statüsü', startDate: 'Staj başlangıcı', endDate: 'Staj bitişi', submissionDate: 'Teslim tarihi', workingDays: 'Çalışma günleri', declaredDays: 'Beyan edilen gün', companyName: 'İşyeri', abroad: 'Yurt dışı staj', serviceArea: 'Hizmet alanı', companyPhone: 'İşyeri telefonu', fax: 'Faks', companyEmail: 'İşyeri e-postası', website: 'Web adresi', employeeCount: 'Çalışan sayısı', engineerCount: 'Mühendis sayısı', engineerDepartments: 'Mühendislerin mezun oldukları bölümler', paid: 'Ücret alınıyor', companyAddress: 'İşyeri adresi', employerName: 'Yetkili adı', employerTitle: 'Yetkili unvanı', employerEmail: 'Yetkili e-postası', employerPhone: 'Yetkili telefonu' };
