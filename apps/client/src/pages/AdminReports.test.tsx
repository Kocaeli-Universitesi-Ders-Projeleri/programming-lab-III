import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,render,screen,within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {AdminReports} from './AdminReports';
import {api} from '../services/api';
vi.mock('../services/api',()=>({api:{get:vi.fn()}}));
vi.mock('./Auth',()=>({useAuth:()=>({user:{id:'admin'}})}));
afterEach(()=>{cleanup();vi.clearAllMocks();});
const data={total:4,completed:1,awaitingReview:2,missing:1,invalid:1,assessed:2,unassessed:2,generatedAt:'2026-12-10T12:00:00Z',policy:'FINAL',byAcademicYearAndStatus:[{academicYear:'2026-2027',status:'COMPLETED',count:1},{academicYear:'UNSPECIFIED',status:'UNDER_REVIEW',count:2}]};
function show(){render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><AdminReports/></QueryClientProvider>);}
it('renders API counts and unspecified year honestly without inventing a category',async()=>{
 vi.mocked(api.get).mockResolvedValue({data});show();await screen.findByText('2026-2027');
 const label=screen.getByText('Toplam başvuru');expect(within(label.parentElement!).getByText('4')).toBeTruthy();
 expect(screen.getByText('Belirtilmemiş')).toBeTruthy();expect(screen.getByText(/Eksik ve hatalı sayıları örtüşebilir/)).toBeTruthy();
 expect(screen.getByText(/kaydedilmiş 2 rapora dayanır/)).toBeTruthy();
});
it('applies academic year, end range and Google delivery filters only on submit, then clears them',async()=>{
 vi.mocked(api.get).mockResolvedValue({data});show();await screen.findByText('2026-2027');const user=userEvent.setup();
 await user.type(screen.getByLabelText('Öğretim yılı (örn. 2026-2027)'),'2026-2027');
 await user.type(screen.getByLabelText('Staj bitişi (en geç)'),'2026-09-30');
 await user.selectOptions(screen.getByLabelText('Google Forms durumu'),'FAILED');
 expect(api.get).toHaveBeenCalledOnce();await user.click(screen.getByRole('button',{name:'Filtrele'}));
 await vi.waitFor(()=>expect(api.get).toHaveBeenLastCalledWith('/admin/reports/applications',expect.objectContaining({params:expect.objectContaining({academicYear:'2026-2027',endTo:'2026-09-30',googleFormStatus:'FAILED'})})));
 await user.click(screen.getByRole('button',{name:'Filtreleri temizle'}));
 expect((screen.getByLabelText('Öğretim yılı (örn. 2026-2027)') as HTMLInputElement).value).toBe('');
});
it('report error is shown as error, never zero counts',async()=>{
 vi.mocked(api.get).mockRejectedValue({response:{data:{message:'Rapor süre sınırını aştı.'}}});show();
 expect((await screen.findByRole('alert')).textContent).toContain('Rapor süre sınırını aştı.');
 expect(screen.queryByText('Toplam başvuru')).toBeNull();
});
