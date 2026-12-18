import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { matchesStudentName, type ApplicationStatus, type ApplicationValidationReport, type ManualChecks, type StudentNameParts } from '@kou/shared';
import { toast } from 'sonner';
import { api } from '../services/api';
import { Button } from '../components/ui/button';
import { confirmAction } from '../components/confirm';
import { StudentNameFields } from './StudentNameFields';
interface ReviewData { _id: string; status: ApplicationStatus; manualChecks?: Record<string, boolean>; testApprovalAllowed?: boolean; testDeliveryAllowed?: boolean; testApproval?: boolean; googleFormUrl?: string | null; data?: { name: string }; confirmedName?: StudentNameParts }
type ReviewReport = Partial<ApplicationValidationReport>;
const labels: Record<keyof ManualChecks, string> = { employerSignature: 'İşveren imzası var', employerStamp: 'İşveren kaşesi var', studentApprovalEmpty: 'Öğrenci onay alanı boş', advisorApprovalEmpty: 'Staj danışmanı onay alanı boş' };
export function ReviewControls({ application: a, report }: { application: ReviewData; report?: ReviewReport | null }) {
  const [busy, setBusy] = useState(false), [note, setNote] = useState(''), [testNote, setTestNote] = useState('');
  const [checks, setChecks] = useState<Record<string, boolean>>({ employerSignature: false, employerStamp: false, studentApprovalEmpty: false, advisorApprovalEmpty: false, ...a.manualChecks });
  const fullName = a.data?.name;
  const [nameParts, setNameParts] = useState<StudentNameParts>(() => matchesStudentName(fullName, a.confirmedName) ? a.confirmedName : { givenName: '', familyName: '' });
  const cache = useQueryClient();
  const ready = report?.readyForApproval === true && Object.keys(labels).every(k => checks[k] === true);
  const testDeliveryAllowed = a.testDeliveryAllowed ?? a.testApprovalAllowed;
  const needsName = Boolean(a.googleFormUrl && fullName && (!a.testApproval || testDeliveryAllowed));
  const validName = matchesStudentName(fullName, nameParts);
  const mayTest = a.testApprovalAllowed && ['UNDER_REVIEW', 'INVALID', 'APPROVED'].includes(a.status);
  async function action(operation: ApplicationStatus | 'review' | 'validate', testApproval = false) {
    if (operation === 'INVALID' && !note.trim()) { toast.error('Düzeltme gerekçesi girin.'); return; }
    if (testApproval && !testNote.trim()) { toast.error('Test onayı için gerekçe girin.'); return; }
    const completes = operation === 'APPROVED' || operation === 'COMPLETED';
    if (completes && !await confirmAction(testApproval ? 'Test başvurusunu tamamla?' : 'Başvuruyu tamamla?',
      testApproval
        ? (testDeliveryAllowed ? 'Başvuru test olarak tamamlanacak ve Google Form’a gerçek gönderim için kuyruğa alınacak.' : 'Başvuru test olarak tamamlanacak. Google Form durumu Test · Atlandı olarak görünecek.')
        : 'Başvuru tamamlanacak ve öğrenci değişikliklerine kapatılacak.')) return;
    setBusy(true);
    try {
      const path = `/admin/applications/${a._id}`;
      if (operation === 'review') await api.post(path + '/review', checks, { timeout: 30000 });
      else if (operation === 'validate') await api.post(path + '/validate', {}, { timeout: 30000 });
      else await api.patch(path + '/status', { status: operation, note: testApproval ? testNote.trim() : note,
        ...(testApproval ? { testApproval: true } : {}),
        ...(completes && needsName && validName ? { confirmedName: nameParts } : {}),
      }, { timeout: 30000 });
      await Promise.all([cache.invalidateQueries({ queryKey: ['applications'] }), cache.invalidateQueries({ queryKey: ['dashboard'] }),
        ...['report', 'application', 'application-google-form', 'application-audit'].map(key => cache.invalidateQueries({ queryKey: [key, a._id] }))]);
      toast.success(testApproval ? 'Başvuru test olarak tamamlandı.' : completes ? 'Başvuru tamamlandı.' : 'İşlem kaydedildi.');
    } catch (e) { toast.error((e as { response?: { data?: { message?: string } } }).response?.data?.message ?? 'İşlem kaydedilemedi.'); }
    finally { setBusy(false); }
  }
  return <section className="panel mt-6"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-semibold">Komisyon incelemesi</h2>{a.status !== 'COMPLETED' && <Button variant="outline" disabled={busy} onClick={() => void action('validate')}>Raporu yeniden doğrula</Button>}</div>
    {a.status === 'UPLOADED' && <Button className="mt-4" disabled={busy} onClick={() => void action('UNDER_REVIEW')}>İncelemeyi başlat</Button>}
    {needsName && fullName && (mayTest || ready && (a.status === 'UNDER_REVIEW' || a.status === 'APPROVED')) && <StudentNameFields fullName={fullName} parts={nameParts} disabled={busy} onChange={setNameParts}/>}
    {a.status === 'UNDER_REVIEW' && <><fieldset className="mt-5"><legend className="mb-4 text-sm text-slate-500">Orijinal belgeyi form bilgileriyle karşılaştırın ve görsel kontrolleri kaydedin.</legend><div className="grid gap-4 sm:grid-cols-2">{Object.entries(labels).map(([key, label]) => <label key={key} className="flex items-start gap-2 text-sm"><input type="checkbox" checked={Boolean(checks[key])} disabled={busy} onChange={e => setChecks({ ...checks, [key]: e.target.checked })}/>{label}</label>)}</div></fieldset><Button className="mt-5" variant="outline" disabled={busy} onClick={() => void action('review')}>Manuel kontrolleri kaydet</Button>
      <label className="mt-6 block text-sm">Düzeltme gerekçesi<textarea value={note} disabled={busy} onChange={e => setNote(e.target.value)} maxLength={1000} className="mt-2 block w-full rounded-lg border border-slate-300 p-3"/></label><div className="mt-4 flex flex-wrap gap-3"><Button variant="outline" disabled={busy} onClick={() => void action('INVALID')}>Düzeltme için öğrenciye gönder</Button><Button disabled={busy || !ready || needsName && !validName} onClick={() => void action('APPROVED')}>Başvuruyu onayla ve tamamla</Button></div>
      {!ready && <p className="mt-4 text-sm leading-6 text-slate-500">Onay için doğrulamalar geçmeli, karşılaştırma güncel olmalı ve gerekiyorsa gerekçeli inceleme kaydedilmeli. Dört manuel kontrolü de kaydedin.</p>}</>}
    {a.status === 'APPROVED' && <Button className="mt-5" disabled={busy || !ready || needsName && !validName} onClick={() => void action('COMPLETED')}>Tamamlandı olarak işaretle</Button>}
    {a.status === 'INVALID' && <p className="mt-5 text-sm text-slate-500">Öğrencinin formu ve belgeyi düzelterek yeniden göndermesi bekleniyor.</p>}
    {mayTest && <div className="mt-6 border-t border-slate-200 pt-5">
      <label className="block text-sm">Test onayı gerekçesi<textarea value={testNote} disabled={busy} onChange={e => setTestNote(e.target.value)} maxLength={1000} className="mt-2 block w-full rounded-lg border border-slate-300 p-3"/></label>
      <p className="mt-2 text-sm text-slate-500">Doğrulama hataları raporda kalır. {testDeliveryAllowed ? 'Test kaydı Google Form gönderim kuyruğuna alınır.' : 'Google Form durumu Test · Atlandı olarak görünecek.'}{testDeliveryAllowed && needsName && ' Ad ve soyad doğrulanmadıysa test gönderiminde tam adın son kelimesi soyad olarak kullanılır.'}</p>
      <Button className="mt-4" variant="outline" disabled={busy || !testNote.trim()} onClick={() => void action(a.status === 'APPROVED' ? 'COMPLETED' : 'APPROVED', true)}>Test için onayla ve tamamla</Button>
    </div>}
    {a.status === 'COMPLETED' && <p className="mt-5 text-sm text-success">Başvuru öğrenci değişikliklerine kapalıdır. Komisyonun gerekçeli içerik düzeltmesi başvuruyu yeniden incelemeye alır.</p>}
  </section>;
}
