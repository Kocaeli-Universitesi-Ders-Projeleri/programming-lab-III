import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,render,screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {ApplicationGoogleForm} from './ApplicationGoogleForm';
import {api} from '../services/api';
import Swal from 'sweetalert2';
import {confirmAction} from '../components/confirm';
vi.mock('../services/api',()=>({api:{get:vi.fn(),put:vi.fn(),post:vi.fn()}}));
vi.mock('sonner',()=>({toast:{success:vi.fn(),error:vi.fn()}}));
vi.mock('sweetalert2',()=>({default:{fire:vi.fn()}}));
vi.mock('../components/confirm',()=>({confirmAction:vi.fn()}));
afterEach(()=>{cleanup();vi.clearAllMocks();});
function show(submission:any=null,admin=false,completed=true){
 vi.mocked(api.get).mockResolvedValue({data:{url:null,configured:false,submission}});
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><ApplicationGoogleForm id="synthetic" completed={completed} admin={admin}/></QueryClientProvider>);
}
it('shows a popup when the application Form address is invalid', async () => {
 show(null,false,false);
 const field = await screen.findByRole('textbox',{name:'Başvuru Google Form URL'});
 const user = userEvent.setup();
 await user.type(field,'not-a-form');
 await user.click(screen.getByRole('button',{name:'Başvuru adresini kaydet'}));
 expect(Swal.fire).toHaveBeenCalledWith(expect.objectContaining({title:'Geçersiz Google Form adresi'}));
 expect(api.put).not.toHaveBeenCalled();
});
it('missing service and pending delivery never appear as sent',async()=>{
 show({status:'PENDING',attempts:0});await screen.findByText('Gönderim bekliyor');
 expect(screen.queryByText('Gönderildi ve makbuz doğrulandı')).toBeNull();expect(screen.getByText(/Kurum gönderim servisi yapılandırılmadı/)).toBeTruthy();
});
it('shows the next scheduled attempt for a waiting delivery',async()=>{
 const nextAttemptAt=new Date(Date.now()+60000).toISOString();
 show({status:'PENDING',attempts:1,nextAttemptAt});
 await screen.findByText('Gönderim bekliyor');
 expect(screen.getByText('Sonraki deneme: '+new Date(nextAttemptAt).toLocaleString('tr-TR'))).toBeTruthy();
});
it('completed historical application has no invented success or student edit form',async()=>{
 show();await screen.findByText(/geçmiş başvurular otomatik gönderilmez/);
 expect(screen.queryByRole('textbox')).toBeNull();expect(screen.queryByText('Gönderildi ve makbuz doğrulandı')).toBeNull();
});
it('successful job displays verified status and offers no retry',async()=>{
 show({status:'SUCCESS',attempts:1,receipt:'receipt'},true);await screen.findByText('Gönderildi ve makbuz doğrulandı');
 expect(screen.queryByRole('button',{name:'Gönderimi yeniden kuyruğa al'})).toBeNull();
});
it('admin retry requires a reason and queues the same application',async()=>{
 show({status:'FAILED',attempts:5},true);vi.mocked(api.post).mockResolvedValue({data:{}});
 const user=userEvent.setup(),button=await screen.findByRole('button',{name:'Gönderimi yeniden kuyruğa al'});
 expect((button as HTMLButtonElement).disabled).toBe(true);
 await user.type(screen.getByRole('textbox',{name:'Yeniden deneme gerekçesi'}),'Synthetic retry reason');await user.click(button);
 await vi.waitFor(()=>expect(api.post).toHaveBeenCalledWith('/admin/applications/synthetic/google-form/retry',{reason:'Synthetic retry reason'}));
 expect(screen.queryByText('Gönderildi ve makbuz doğrulandı')).toBeNull();
});
it('admin can queue a completed test application with explicit confirmation',async()=>{
 vi.mocked(api.get).mockResolvedValue({data:{url:'https://forms.gle/synthetic',configured:true,submission:null,testApproval:true,testDeliveryAllowed:true}});
 vi.mocked(api.post).mockResolvedValue({data:{}});
 vi.mocked(confirmAction).mockResolvedValue(true);
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><ApplicationGoogleForm id="synthetic" completed admin fullName="Sentetik İpek Öğrenci"/></QueryClientProvider>);
 const button=await screen.findByRole('button',{name:'Test başvurusunu Google Form’a gönder'}) as HTMLButtonElement;
 const user=userEvent.setup();
 expect(button.disabled).toBe(true);
 await user.type(screen.getByRole('textbox',{name:'Test gönderimi gerekçesi'}),'Synthetic delivery test');
 await user.click(button);
 await vi.waitFor(()=>expect(api.post).toHaveBeenCalledWith('/admin/applications/synthetic/google-form/retry',{reason:'Synthetic delivery test',testDelivery:true}));
 expect(confirmAction).toHaveBeenCalled();
});
it('test jobs show their real delivery state',async()=>{
 vi.mocked(api.get).mockResolvedValue({data:{url:'https://forms.gle/synthetic',configured:true,submission:{status:'SUCCESS',attempts:1,receipt:'receipt'},testApproval:true,testDeliveryAllowed:true}});
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><ApplicationGoogleForm id="synthetic" completed admin/></QueryClientProvider>);
 await screen.findByText('Gönderildi ve makbuz doğrulandı');
 expect(screen.queryByRole('button',{name:'Test başvurusunu Google Form’a gönder'})).toBeNull();
});
