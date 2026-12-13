import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import JSZip from 'jszip';
import ExcelJS from 'exceljs';
import {expect,it} from 'vitest';
import {renderEk17,buildEk17Files,packageEk17,EK17_TEMPLATE_SHA256,type Ek17Row} from '../src/services/ek17Workbook.js';
const template=await readFile(new URL('../../../ek-17.xlsx',import.meta.url));
function row(n=0):Ek17Row{return {id:String(n),givenName:'Ayşe İpek',familyName:'Çelik',calculatedDays:20,data:{name:'Ayşe İpek Çelik',department:'Yazılım Mühendisliği',academicYear:'2026-2027',identityNumber:'99000000001',nationality:'Almanya',birthDate:'2003-05-09',healthStatus:3,startDate:'2026-07-01',endDate:'2026-07-28',abroad:false,companyName:'Örnek & <İşyeri>',companyAddress:'İzmit / Kocaeli'} as any};}
async function read(bytes:Buffer){const book=new ExcelJS.Workbook();await book.xlsx.load(bytes as any);return book;}
it('real template hash and two-sheet layout are pinned',async()=>{
 expect(createHash('sha256').update(template).digest('hex')).toBe(EK17_TEMPLATE_SHA256);
 const book=await read(template);expect(book.worksheets.map(w=>w.name)).toEqual(['Ek17 Formu','Sayfa2']);
 expect(book.worksheets[1]!.actualRowCount).toBe(0);
});
it('fills real cells, numeric Excel dates and days; preserves Turkish text and blank unknown fields',async()=>{
 const bytes=await renderEk17(template,[row()]);const book=await read(bytes),sheet=book.worksheets[0]!;
 expect(sheet.getCell('C6').value).toBe('Ayşe İpek');expect(sheet.getCell('D6').value).toBe('Çelik');
 expect(sheet.getCell('E6').value).toBe('99000000001\nAlmanya');expect(sheet.getCell('F6').value).toEqual(new Date('2003-05-09T00:00:00Z'));
 expect(sheet.getCell('H6').value).toEqual(new Date('2026-07-01T00:00:00Z'));
 expect(sheet.getCell('I6').value).toEqual(new Date('2026-07-28T00:00:00Z'));
 expect(sheet.getCell('G6').value).toBe('3');expect(sheet.getCell('J6').value).toBe(20);expect(sheet.getCell('L6').value).toBe('H');
 expect(sheet.getCell('M6').value).toBe('Örnek & <İşyeri>\nİzmit / Kocaeli');
 expect(sheet.getCell('K6').value).toBeNull();expect(sheet.getCell('C27').value).toBe('Tarih : ');
 expect(sheet.getCell('C7').value).toBeNull();expect(book.worksheets[1]!.actualRowCount).toBe(0);
 expect(sheet.getCell('B2').value).toBe('KOCAELİ ÜNİVERSİTESİ YAZILIM MÜHENDİSLİĞİ BÖLÜMÜ');
});
it('preserves the template parts outside the first worksheet byte-for-byte',async()=>{
 const original=await JSZip.loadAsync(template),generated=await JSZip.loadAsync(await renderEk17(template,[row()]));
 expect(Object.keys(generated.files).sort()).toEqual(Object.keys(original.files).sort());
 for(const [name,entry] of Object.entries(original.files))if(name!=='xl/worksheets/sheet1.xml')expect(await generated.file(name)!.async('nodebuffer'),name).toEqual(await entry.async('nodebuffer'));
 const before=await original.file('xl/worksheets/sheet1.xml')!.async('string'),after=await generated.file('xl/worksheets/sheet1.xml')!.async('string');
 const strip=(xml:string)=>xml
  .replace(/<c\b[^>]*\br="(?:B2|B3|[C-JLM]6)"[^>]*?(?:\s*\/>|>[\s\S]*?<\/c>)/g,'')
  .replace(/<col min="(?:5|8|9|10|13)" [^>]*\/>/g,'')
  .replace(/<row r="6"[^>]*>/,tag=>tag.replace(/ (?:ht|customHeight)="[^"]*"/g,''))
  .replace('<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>','')
  .replace(' fitToWidth="1" fitToHeight="0"','');
 expect(strip(after)).toBe(strip(before));expect(createHash('sha256').update(await readFile(new URL('../../../ek-17.xlsx',import.meta.url))).digest('hex')).toBe(EK17_TEMPLATE_SHA256);
});
it('widens the dates and wraps business text with room for longer addresses',async()=>{
 const longer = row(1);
 longer.data.companyAddress = 'Örnek Mahallesi Üniversite Caddesi No 42 Bilim ve Teknoloji Merkezi D Blok Kat 3 Daire 12 İzmit / Kocaeli';
 const sheet=(await read(await renderEk17(template,[row(),longer]))).worksheets[0]!;
 const original=(await read(template)).worksheets[0]!;
 for(const col of ['H','I']) expect(sheet.getColumn(col).width).toBeGreaterThanOrEqual(12);
 expect(sheet.getColumn('J').width).toBe(original.getColumn('J').width);
 expect(sheet.getColumn('M').width).toBeGreaterThan(original.getColumn('M').width!);
 for(const ref of ['M6','M7','E6']) {
  expect(sheet.getCell(ref).alignment.wrapText).toBe(true);
  expect(sheet.getCell(ref).alignment.shrinkToFit).toBeFalsy();
 }
 expect(sheet.getRow(6).height).toBeGreaterThanOrEqual(32);
 expect(sheet.getRow(7).height).toBeGreaterThan(sheet.getRow(6).height!);
 expect(sheet.getRow(8).height).toBe(original.getRow(8).height);
 expect(sheet.pageSetup).toMatchObject({orientation:'landscape',fitToPage:true,fitToWidth:1,fitToHeight:0});
});
it('splits at 17 rows and by real department/year without adding sheets or changing second sheet',async()=>{
 const rows=Array.from({length:18},(_,i)=>row(i));rows.push({...row(19),data:{...row().data,academicYear:'2027-2028'}});
 const files=await buildEk17Files(template,rows);expect(files).toHaveLength(3);
 const first=(await read(files[0]!.bytes)).worksheets[0]!,second=(await read(files[1]!.bytes)).worksheets[0]!;
 expect(first.getCell('C22').value).toBe('Ayşe İpek');expect(second.getCell('C6').value).toBe('Ayşe İpek');expect(second.getCell('C7').value).toBeNull();
 const packed=await packageEk17(files);expect(packed.extension).toBe('zip');expect(Object.keys((await JSZip.loadAsync(packed.bytes)).files)).toEqual(files.map(f=>f.name));
 expect((await packageEk17([files[0]!])).extension).toBe('xlsx');
});
it('refuses modified template, ambiguous name split, mixed headers and invalid dates',async()=>{
 await expect(renderEk17(Buffer.from('changed'),[row()])).rejects.toMatchObject({status:503});
 await expect(renderEk17(template,[{...row(),familyName:'Other'}])).rejects.toMatchObject({status:409});
 await expect(renderEk17(template,[row(),{...row(),data:{...row().data,department:'Other'}}])).rejects.toMatchObject({status:400});
 await expect(renderEk17(template,[{...row(),data:{...row().data,birthDate:'2003-02-30'}}])).rejects.toMatchObject({status:409});
});
it('treats formula-like strings as text and does not invent a formula',async()=>{
 const r=row();r.data.companyName='=HYPERLINK("https://invalid.example","x")';
 const bytes=await renderEk17(template,[r]),zip=await JSZip.loadAsync(bytes),xml=await zip.file('xl/worksheets/sheet1.xml')!.async('string');
 expect(xml).not.toContain('<f>');expect((await read(bytes)).worksheets[0]!.getCell('M6').value).toBe(r.data.companyName+'\n'+r.data.companyAddress);
});
it('labels test workbooks and keeps official rows in their own workbook', async () => {
 const files = await buildEk17Files(template, [row(), { ...row(1), testApproval: true }]);
 expect(files.map(f => f.name)).toEqual(['ek17-001.xlsx', 'ek17-test-002.xlsx']);
 const sheet = (await read(files[1]!.bytes)).worksheets[0]!;
 expect(sheet.getCell('B3').value).toMatch(/^TEST/);
 expect(sheet.getCell('C7').value).toBeNull();
});
