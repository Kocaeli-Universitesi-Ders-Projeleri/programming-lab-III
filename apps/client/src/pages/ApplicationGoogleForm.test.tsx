import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,render,screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {ApplicationGoogleForm} from './ApplicationGoogleForm';
import {api} from '../services/api';
vi.mock('../services/api',()=>({api:{get:vi.fn(),put:vi.fn(),post:vi.fn()}}));
vi.mock('sonner',()=>({toast:{success:vi.fn(),error:vi.fn()}}));
afterEach(()=>{cleanup();vi.clearAllMocks();});
function show(submission:any=null,admin=false){
 vi.mocked(api.get).mockResolvedValue({data:{url:null,configured:false,submission}});
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><ApplicationGoogleForm id="synthetic" completed={true} admin={admin}/></QueryClientProvider>);
}
it('missing service and pending delivery never appear as sent',async()=>{
 show({status:'PENDING',attempts:0});await screen.findByText('Gönderim bekliyor');
 expect(screen.queryByText('Gönderildi ve makbuz doğrulandı')).toBeNull();expect(screen.getByText(/Kurum gönderim servisi yapılandırılmadı/)).toBeTruthy();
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
