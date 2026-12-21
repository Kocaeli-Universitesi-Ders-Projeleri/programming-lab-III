import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { validationFixture } from '../../../server/tests/fixtures/validation';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApplicationFormPage } from './ApplicationForm';
import { api } from '../services/api';
vi.mock('../services/api', () => ({ api: { get: vi.fn(), post: vi.fn(), patch: vi.fn() } }));
vi.mock('../components/confirm', () => ({ confirmAction: vi.fn() }));
import { confirmAction } from '../components/confirm';
afterEach(() => { cleanup(); vi.clearAllMocks(); });
it('admin tamamlanan formu eski teslim tarihiyle dosya zorunlu olmadan günceller', async () => {
  const data = validationFixture().application;
  vi.mocked(api.get).mockImplementation(async path => ({ data: path === '/applications/record' ? { data, version: 7, status: 'COMPLETED' } : { maxDocumentMB: 10 } }));
  vi.mocked(api.patch).mockResolvedValue({ data: { id: 'record' } });
  const dialog = vi.mocked(confirmAction).mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={cache}><MemoryRouter initialEntries={['/admin/applications/record/edit']}><Routes><Route path="/admin/applications/:id/edit" element={<ApplicationFormPage admin/>}/><Route path="/admin/applications/record" element={<h1>Güncel başvuru</h1>}/></Routes></MemoryRouter></QueryClientProvider>);
  await screen.findByRole('heading', { name: 'Komisyon başvuru düzeltmesi' });
  expect((screen.getByLabelText('Evrak teslim tarihi (sistem)') as HTMLInputElement).value).toBe(data.submissionDate);
  fireEvent.change(screen.getByLabelText('İşyeri adı'), { target: { value: 'Düzeltilmiş İşyeri' } });
  fireEvent.change(screen.getByLabelText('Komisyon gerekçesi'), { target: { value: 'Asıl belgeye göre işyeri bilgisi düzeltildi.' } });
  fireEvent.submit(screen.getByRole('button', { name: 'Komisyon düzeltmesini kaydet' }).closest('form')!);
  await vi.waitFor(() => expect(dialog).toHaveBeenCalledTimes(1)); expect(api.patch).not.toHaveBeenCalled();
  fireEvent.submit(screen.getByRole('button', { name: 'Komisyon düzeltmesini kaydet' }).closest('form')!);
  await screen.findByRole('heading', { name: 'Güncel başvuru' });
  const call = vi.mocked(api.patch).mock.calls[0]!;
  expect(call[0]).toBe('/admin/applications/record'); expect((call[1] as FormData).get('version')).toBe('7');
  expect((call[1] as FormData).has('file')).toBe(false); expect(JSON.parse(String((call[1] as FormData).get('data'))).companyName).toBe('Düzeltilmiş İşyeri');
  expect(api.get).not.toHaveBeenCalledWith('/students/me');
  cache.clear();
});
it('öğrenci profilini doldurur ve çalışma günü değişince tatilleri düşerek hesaplar', async () => {
  vi.mocked(api.get).mockImplementation(async path => ({ data: path === '/students/me' ? { user: { name: 'Sentetik Test', email: 'test@example.test' }, profile: { studentNumber: '12345', department: 'Yazılım Mühendisliği', address: 'Örnek Mahallesi Test Sokak No:1 D:2 İzmit Kocaeli' } } : { maxDocumentMB: 10 } }));
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={cache}><MemoryRouter><ApplicationFormPage/></MemoryRouter></QueryClientProvider>);
  await screen.findByLabelText('Ad soyad');
  expect((screen.getByLabelText('Ad soyad') as HTMLInputElement).value).toBe('Sentetik Test');
  expect((screen.getByLabelText('İkametgâh mahallesi') as HTMLInputElement).value).toBe('Örnek Mahallesi');
  expect((screen.getByLabelText('İkametgâh daire numarası (yoksa Müstakil)') as HTMLInputElement).value).toBe('2');
  expect((screen.getByLabelText('İkametgâh ili') as HTMLInputElement).value).toBe('Kocaeli');
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Staj başlangıcı'), '2026-07-13'); await user.type(screen.getByLabelText('Staj bitişi'), '2026-07-17');
  expect(screen.getByText('Hesaplanan gün: 4')).toBeDefined();
  await user.click(screen.getByRole('checkbox', { name: 'Cuma' }));
  expect(screen.getByText('Hesaplanan gün: 3')).toBeDefined();
  await user.click(screen.getByRole('button', { name: 'Başvuruyu ve belgeyi kaydet' }));
  expect(api.post).not.toHaveBeenCalled();
  cache.clear();
});
it('belge alanlarını yalnız açık onayla forma aktarır ve ham okuma değerini korur', async () => {
  const components = [
    ['neighborhood', 'İkametgâh mahallesi', 'Örnek Mahallesi'], ['street', 'İkametgâh cadde / sokak', 'Test Sokak'],
    ['buildingNumber', 'İkametgâh bina numarası', '1'], ['apartmentNumber', 'İkametgâh daire numarası (yoksa Müstakil)', '2'],
    ['district', 'İkametgâh ilçesi', 'İzmit'], ['city', 'İkametgâh ili', 'Kocaeli'],
    ['companyNeighborhood', 'İşyeri mahallesi', 'Merkez Mahallesi'], ['companyStreet', 'İşyeri cadde / sokak', 'Üniversite Caddesi'],
    ['companyBuildingNumber', 'İşyeri bina numarası', '12'], ['companyApartmentNumber', 'İşyeri daire numarası (yoksa Müstakil)', '4'],
    ['companyDistrict', 'İşyeri ilçesi / bölgesi', 'Gebze'], ['companyCity', 'İşyeri ili / şehri', 'Kocaeli'],
  ] as const;
  vi.mocked(api.get).mockImplementation(async path => ({ data: path === '/students/me' ? { user: { name: 'Manuel Ad', email: 'test@example.test' }, profile: { studentNumber: '00123' } } : { maxDocumentMB: 10 } }));
  vi.mocked(api.post).mockResolvedValue({ data: { status: 'PARTIAL', extractorName: 'DocxExtractor', extractorVersion: '1', templateVersion: 'unverified', templateVerified: false, rawText: 'Ad soyad: Belgedeki Ad', extractionErrors: [], fieldSources: [], extractedFields: [
    { fieldName: 'name', rawValue: 'Belgedeki Ad', normalizedValue: 'Belgedeki Ad', sourceLocation: null, extractionStatus: 'EXTRACTED' },
    { fieldName: 'academicYear', rawValue: '2025-2026', normalizedValue: '2025-2026', sourceLocation: { kind: 'DOCX_CELL', table: 1, row: 3, column: 4 }, extractionStatus: 'EXTRACTED' },
    ...components.map(([fieldName, , value]) => ({ fieldName, rawValue: value, normalizedValue: value, sourceLocation: { kind: 'DOCX_CELL', table: 1, row: 5, column: 2 }, extractionStatus: 'EXTRACTED' })),
  ] } });
  const dialog = vi.mocked(confirmAction).mockResolvedValueOnce(true);
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={cache}><MemoryRouter><ApplicationFormPage/></MemoryRouter></QueryClientProvider>);
  await screen.findByLabelText('Ad soyad');
  await userEvent.setup().upload(screen.getByLabelText('Ek-16 belgesi'), new File(['synthetic'], 'ek16.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
  fireEvent.click(screen.getByRole('button', { name: 'Belgeden alanları oku' }));
  await screen.findByText('Belgedeki Ad');
  expect(screen.getByRole('row', { name: /^Öğretim yılı 2025-2026/ })).toBeDefined();
  expect(screen.getByPlaceholderText('Örn. 2026-2027')).toBe(screen.getByLabelText('Öğretim yılı'));
  expect((screen.getByLabelText('Ad soyad') as HTMLInputElement).value).toBe('Manuel Ad');
  expect((screen.getByLabelText('İkametgâh mahallesi') as HTMLInputElement).value).toBe('');
  expect((screen.getByLabelText('İşyeri mahallesi') as HTMLInputElement).value).toBe('');
  fireEvent.click(screen.getByRole('button', { name: 'Okunan değerleri forma aktar' }));
  expect(dialog).toHaveBeenCalled(); await vi.waitFor(() => expect((screen.getByLabelText('Ad soyad') as HTMLInputElement).value).toBe('Belgedeki Ad'));
  for (const [, label, value] of components) expect((screen.getByLabelText(label) as HTMLInputElement).value).toBe(value);
  fireEvent.change(screen.getByLabelText('Ad soyad'), { target: { value: 'Düzeltilmiş Ad' } });
  expect(screen.getByText('Belgedeki Ad')).toBeDefined();
  cache.clear();
});

function setupOcrForm(){
 vi.mocked(api.get).mockImplementation(async path=>({data:path==='/students/me'?{user:{name:'Manuel Ad',email:'test@example.test'},profile:{studentNumber:'00123'}}:{maxDocumentMB:10}}));
 const cache=new QueryClient({defaultOptions:{queries:{retry:false}}});
 render(<QueryClientProvider client={cache}><MemoryRouter><ApplicationFormPage/></MemoryRouter></QueryClientProvider>);
 return cache;
}
const ocrResponse=()=>({status:'PARTIAL',recognitionMethod:'OCR',extractorName:'ImageOcrExtractor',extractorVersion:'1.2.0',templateVersion:'unverified',templateVerified:false,rawText:'',extractionErrors:[],fieldSources:[],extractedFields:[
 {fieldName:'name',rawValue:'Düşük Güvenli Ad',normalizedValue:'Düşük Güvenli Ad',confidence:60,reviewRequired:true,extractionStatus:'LOW_CONFIDENCE',sourceLocation:{kind:'OCR_LINE',page:1}},
 {fieldName:'phone',rawValue:'+905550000001',normalizedValue:'+905550000001',confidence:99,reviewRequired:false,extractionStatus:'EXTRACTED',sourceLocation:{kind:'OCR_LINE',page:1}}
]});
it('OCR düşük güvenli adı onayla bile aktarmaz; güvenli alan açık onayla aktarılır',async()=>{
 const cache=setupOcrForm();await screen.findByLabelText('Ad soyad');const user=userEvent.setup();
 let finishReading!: () => void;
 vi.mocked(api.post).mockImplementation(async () => {
  await new Promise<void>(resolve => { finishReading = resolve; });
  return {data:ocrResponse()};
 });
 vi.mocked(confirmAction).mockResolvedValue(true);
 await user.upload(screen.getByLabelText('Ek-16 belgesi'),new File(['synthetic'],'first.png',{type:'image/png'}));
 await user.click(screen.getByRole('button',{name:'Belgeden alanları oku'}));
 expect(screen.getByRole('progressbar',{name:'Belge okuma ilerlemesi'})).toBeDefined();
 expect((screen.getByRole('button',{name:'Belge okunuyor…'}) as HTMLButtonElement).disabled).toBe(true);
 await act(async () => finishReading());
 await screen.findByText('Düşük Güvenli Ad');
 expect(screen.queryByRole('progressbar',{name:'Belge okuma ilerlemesi'})).toBeNull();
 await user.click(screen.getByRole('button',{name:'Okunan değerleri forma aktar'}));
 await vi.waitFor(()=>expect((screen.getByLabelText('Telefon (+90)') as HTMLInputElement).value).toBe('+905550000001'));
 expect((screen.getByLabelText('Ad soyad') as HTMLInputElement).value).toBe('Manuel Ad');cache.clear();
});
it('aktarım onayı beklerken dosya değişirse eski OCR sonucu forma aktarılmaz',async()=>{
 const cache=setupOcrForm();await screen.findByLabelText('Ad soyad');const user=userEvent.setup();
 vi.mocked(api.post).mockResolvedValue({data:ocrResponse()});
 let resolve!:(value:boolean)=>void;vi.mocked(confirmAction).mockImplementation(()=>new Promise(r=>{resolve=r;}));
 await user.upload(screen.getByLabelText('Ek-16 belgesi'),new File(['synthetic-a'],'first.png',{type:'image/png'}));
 await user.click(screen.getByRole('button',{name:'Belgeden alanları oku'}));await screen.findByText('Düşük Güvenli Ad');
 await user.click(screen.getByRole('button',{name:'Okunan değerleri forma aktar'}));await vi.waitFor(()=>expect(confirmAction).toHaveBeenCalledOnce());
 await user.upload(screen.getByLabelText('Ek-16 belgesi'),new File(['synthetic-b'],'second.png',{type:'image/png'}));
 await act(async()=>resolve(true));
 expect(screen.queryByText('Düşük Güvenli Ad')).toBeNull();expect(screen.queryByRole('button',{name:'Okunan değerleri forma aktar'})).toBeNull();
 expect((screen.getByLabelText('Telefon (+90)') as HTMLInputElement).value).toBe('');
 expect((screen.getByLabelText('Ad soyad') as HTMLInputElement).value).toBe('Manuel Ad');cache.clear();
});
