import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,render,screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {MemoryRouter} from 'react-router-dom';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {ApplicationList} from './ApplicationViews';
import {api} from '../services/api';
vi.mock('../services/api',()=>({api:{get:vi.fn()}}));
vi.mock('./Auth',()=>({useAuth:()=>({user:{id:'admin'}})}));
afterEach(()=>{cleanup();vi.clearAllMocks();});
function show(admin=true){
 vi.mocked(api.get).mockResolvedValue({data:{items:[{_id:'synthetic',number:'SYN001',version:1,status:'COMPLETED',data:{name:'Sentetik Öğrenci',academicYear:'2026-2027',department:'Yazılım',startDate:'2026-07-01',endDate:'2026-07-31'},createdAt:'2026-06-01',student:{name:'Sentetik Öğrenci'},googleForm:{status:'NOT_CREATED',sourceChanged:false},ocr:{status:'PARTIAL',lowConfidence:2}}],total:1,pageSize:10}});
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><MemoryRouter><ApplicationList admin={admin}/></MemoryRouter></QueryClientProvider>);
}
it('shows recorded Google/OCR summaries and sends separate name, number and year filters',async()=>{
 show();await screen.findByText('SYN001');
 expect(screen.getByRole('cell',{name:'Gönderim kaydı yok'})).toBeTruthy();expect(screen.getByText('Düşük güven: 2')).toBeTruthy();
 const user=userEvent.setup();await user.type(screen.getByLabelText('Öğrenci adı'),'Sentetik');await user.type(screen.getByLabelText('Öğrenci numarası'),'001');
 await user.type(screen.getByLabelText('Öğretim yılı (örn. 2026-2027)'),'2026-2027');await user.click(screen.getByRole('button',{name:'Filtrele'}));
 await vi.waitFor(()=>expect(api.get).toHaveBeenLastCalledWith('/admin/applications',expect.objectContaining({params:expect.objectContaining({name:'Sentetik',studentNumber:'001',academicYear:'2026-2027',page:1})})));
});
it('student list retains its own endpoint and has no admin filter/delivery columns',async()=>{
 show(false);await screen.findByText('SYN001');
 expect(screen.queryByRole('form',{name:'Başvuru filtreleri'})).toBeNull();
 expect(screen.queryByRole('columnheader',{name:'Google Forms'})).toBeNull();
 expect(api.get).toHaveBeenCalledWith('/students/me/applications',expect.objectContaining({params:{status:undefined,page:1}}));
});
