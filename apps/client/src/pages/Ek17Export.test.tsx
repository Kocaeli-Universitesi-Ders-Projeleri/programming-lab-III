import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,render,screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {Ek17Export} from './Ek17Export';
import {api} from '../services/api';
import {toast} from 'sonner';
vi.mock('../services/api',()=>({api:{post:vi.fn()}}));
vi.mock('sonner',()=>({toast:{success:vi.fn(),error:vi.fn()}}));
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.clearAllMocks();});
const candidate={_id:'synthetic',version:2,data:{name:'Ayşe İpek Çelik'}};
it('does not guess name split or export an empty selection',()=>{
 const {rerender}=render(<Ek17Export applications={[]}/>);expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(true);
 rerender(<Ek17Export applications={[candidate]}/>);
 expect((screen.getByRole('textbox',{name:'Ayşe İpek Çelik adı'}) as HTMLInputElement).value).toBe('');expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(true);
});
it('prefills the approved name parts for Ek-17',()=>{
 render(<Ek17Export applications={[{...candidate,confirmedName:{givenName:'Ayşe İpek',familyName:'Çelik'}}]}/>);
 expect((screen.getByRole('textbox',{name:'Ayşe İpek Çelik adı'}) as HTMLInputElement).value).toBe('Ayşe İpek');
 expect((screen.getByRole('textbox',{name:'Ayşe İpek Çelik soyadı'}) as HTMLInputElement).value).toBe('Çelik');
 expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(false);
});
it('rejects a different full name and submits explicit name split with current version',async()=>{
 render(<Ek17Export applications={[candidate]}/>);const user=userEvent.setup();
 vi.mocked(api.post).mockRejectedValue({response:{data:{message:'Güncel rapor gerekli.'}}});
 await user.type(screen.getByRole('textbox',{name:'Ayşe İpek Çelik adı'}),'Other');await user.type(screen.getByRole('textbox',{name:'Ayşe İpek Çelik soyadı'}),'Çelik');
 expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(true);
 await user.clear(screen.getByRole('textbox',{name:'Ayşe İpek Çelik adı'}));await user.type(screen.getByRole('textbox',{name:'Ayşe İpek Çelik adı'}),'Ayşe İpek');
 await user.click(screen.getByRole('button'));await vi.waitFor(()=>expect(api.post).toHaveBeenCalledWith('/admin/ek17',{applications:[{id:'synthetic',version:2,givenName:'Ayşe İpek',familyName:'Çelik'}]},expect.objectContaining({responseType:'blob'})));
 expect(toast.error).toHaveBeenCalledWith('Güncel rapor gerekli.');expect(toast.success).not.toHaveBeenCalled();
});
it('downloads only a successful generated response',async()=>{
 render(<Ek17Export applications={[candidate]}/>);const user=userEvent.setup();
 const create=vi.fn(()=> 'blob:synthetic');Object.defineProperty(URL,'createObjectURL',{value:create,configurable:true});Object.defineProperty(URL,'revokeObjectURL',{value:vi.fn(),configurable:true});
 const click=vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{});
 vi.mocked(api.post).mockResolvedValue({data:new Blob(['synthetic']),headers:{'content-type':'application/zip'}});
 await user.type(screen.getByRole('textbox',{name:'Ayşe İpek Çelik adı'}),'Ayşe İpek');await user.type(screen.getByRole('textbox',{name:'Ayşe İpek Çelik soyadı'}),'Çelik');
 await user.click(screen.getByRole('button'));await vi.waitFor(()=>expect(click).toHaveBeenCalledOnce());expect(create).toHaveBeenCalledOnce();expect(toast.success).toHaveBeenCalledOnce();
});
