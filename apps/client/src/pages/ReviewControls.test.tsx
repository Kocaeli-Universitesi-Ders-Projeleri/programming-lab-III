import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReviewControls } from './ReviewControls';
import { api } from '../services/api';
vi.mock('../services/api', () => ({ api: { post: vi.fn(), patch: vi.fn() } }));
vi.mock('../components/confirm', () => ({ confirmAction: vi.fn() }));
import { confirmAction } from '../components/confirm';
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.clearAllMocks(); });
function renderControls(ready = false, testApprovalAllowed = false, googleFormUrl?: string, testDeliveryAllowed = testApprovalAllowed) { const cache = new QueryClient(); render(<QueryClientProvider client={cache}><ReviewControls application={{ _id: 'test', status: 'UNDER_REVIEW', testApprovalAllowed, testDeliveryAllowed, googleFormUrl, data:{name:'Sentetik İpek Öğrenci'}, manualChecks: ready ? { employerSignature: true, employerStamp: true, studentApprovalEmpty: true, advisorApprovalEmpty: true } : undefined }} report={{ engineComplete: true, readyForApproval: ready }}/></QueryClientProvider>); return cache; }
it('rapor hazır değilse onay endpointini çağırmaz', async () => { renderControls(); const button = screen.getByRole('button', { name: 'Başvuruyu onayla ve tamamla' }); expect((button as HTMLButtonElement).disabled).toBe(true); await userEvent.setup().click(button); expect(api.patch).not.toHaveBeenCalled(); });
it('kısmi manuel incelemede işaretlenmeyenleri false gönderir', async () => {
  vi.mocked(api.post).mockResolvedValue({ data: {} }); renderControls(); const user = userEvent.setup();
  await user.click(screen.getByRole('checkbox', { name: 'İşveren imzası var' })); await user.click(screen.getByRole('button', { name: 'Manuel kontrolleri kaydet' }));
  expect(api.post).toHaveBeenCalledWith('/admin/applications/test/review', { employerSignature: true, employerStamp: false, studentApprovalEmpty: false, advisorApprovalEmpty: false }, expect.anything());
});
it('hazır raporda onayı kullanıcı iptal ederse göndermez, kabul ederse gönderir', async () => {
  vi.mocked(api.patch).mockResolvedValue({ data: {} }); const dialog = vi.mocked(confirmAction).mockResolvedValueOnce(false).mockResolvedValueOnce(true); renderControls(true); const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Başvuruyu onayla ve tamamla' })); await vi.waitFor(() => expect(dialog).toHaveBeenCalledTimes(1)); expect(api.patch).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Başvuruyu onayla ve tamamla' })); await vi.waitFor(() => expect(api.patch).toHaveBeenCalledWith('/admin/applications/test/status', { status: 'APPROVED', note: '' }, expect.anything()));
});
it('hatalı raporu yalnız gerekçeli test işlemiyle tamamlar', async () => {
  vi.mocked(confirmAction).mockResolvedValue(true);
  vi.mocked(api.patch).mockResolvedValue({ data: { status: 'COMPLETED' } });
  renderControls(false, true);
  const button = screen.getByRole('button', { name: 'Test için onayla ve tamamla' }) as HTMLButtonElement;
  expect(button.disabled).toBe(true);
  const user = userEvent.setup();
  await user.type(screen.getByRole('textbox', {name:'Test onayı gerekçesi'}), 'Sentetik veri testi');
  await user.click(button);
  await vi.waitFor(() => expect(api.patch).toHaveBeenCalledWith('/admin/applications/test/status', { status: 'APPROVED', note: 'Sentetik veri testi', testApproval: true }, expect.anything()));
});
it('Google Form adresi varsa onayda başvuruyla eşleşen ad ve soyadı gönderir',async()=>{
 renderControls(true,false,'https://forms.gle/synthetic');
 vi.mocked(confirmAction).mockResolvedValue(true);
 vi.mocked(api.patch).mockResolvedValue({data:{status:'COMPLETED'}});
 const button=screen.getByRole('button',{name:'Başvuruyu onayla ve tamamla'}) as HTMLButtonElement;
 expect(button.disabled).toBe(true);
 const user=userEvent.setup();
 await user.type(screen.getByRole('textbox',{name:'Öğrencinin adı'}),'Sentetik İpek');
 await user.type(screen.getByRole('textbox',{name:'Öğrencinin soyadı'}),'Öğrenci');
 await user.click(button);
 expect(api.patch).toHaveBeenCalledWith('/admin/applications/test/status',{
  status:'APPROVED',note:'',confirmedName:{givenName:'Sentetik İpek',familyName:'Öğrenci'},
 },expect.anything());
});
it('Google Form adresi olsa da test onayı yalnız gerekçeyle tamamlanabilir',async()=>{
 renderControls(false,true,'https://forms.gle/synthetic');
 vi.mocked(confirmAction).mockResolvedValue(true);
 vi.mocked(api.patch).mockResolvedValue({data:{status:'COMPLETED'}});
 const button=screen.getByRole('button',{name:'Test için onayla ve tamamla'}) as HTMLButtonElement;
 const user=userEvent.setup();
 await user.type(screen.getByRole('textbox',{name:'Test onayı gerekçesi'}),'Sentetik veri testi');
 expect(button.disabled).toBe(false);
 await user.click(button);
 expect(api.patch).toHaveBeenCalledWith('/admin/applications/test/status',{status:'APPROVED',note:'Sentetik veri testi',testApproval:true},expect.anything());
});
it('test gönderimi kapalı olduğunda atlanan Google Form durumunu gösterir', async () => {
  renderControls(false, true, 'https://forms.gle/synthetic', false);
  vi.mocked(confirmAction).mockResolvedValue(true);
  vi.mocked(api.patch).mockResolvedValue({ data: { status: 'COMPLETED' } });
  expect(screen.getByText(/Google Form durumu Test · Atlandı/)).toBeTruthy();
  const user = userEvent.setup();
  await user.type(screen.getByRole('textbox', { name: 'Test onayı gerekçesi' }), 'Sunum testi');
  await user.click(screen.getByRole('button', { name: 'Test için onayla ve tamamla' }));
  expect(confirmAction).toHaveBeenCalledWith('Test başvurusunu tamamla?', expect.stringContaining('Test · Atlandı'));
  expect(api.patch).toHaveBeenCalledWith('/admin/applications/test/status', { status: 'APPROVED', note: 'Sunum testi', testApproval: true }, expect.anything());
});
