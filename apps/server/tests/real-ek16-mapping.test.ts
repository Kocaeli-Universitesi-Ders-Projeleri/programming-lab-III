import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import yauzl from 'yauzl';
import * as CFB from 'cfb';
import { XMLParser, XMLBuilder } from 'fast-xml-parser';
import { DocxExtractor } from '../src/services/extraction/extractors.js';
import { canonicalEk16, REAL_TEMPLATE_VERSION } from '../src/services/extraction/realEk16Mapping.js';
import { extractionResult } from '../src/services/extraction/fieldMapping.js';
import type { ExtractionSegment } from '@kou/shared';
type Node = Record<string, any>;
const template = fileURLToPath(new URL('../../../ek-16.docx', import.meta.url));
const ek17 = fileURLToPath(new URL('../../../ek-17.xlsx', import.meta.url));
async function entries(bytes: Buffer) {
  return new Promise<Map<string,Buffer>>((resolve,reject)=>yauzl.fromBuffer(bytes,{lazyEntries:true},(error,zip)=>{
    if(error||!zip)return reject(error);const result=new Map<string,Buffer>();
    zip.on('error',reject);zip.on('end',()=>resolve(result));
    zip.on('entry',entry=>zip.openReadStream(entry,(error,stream)=>{
      if(error||!stream)return reject(error);const chunks:Buffer[]=[];stream.on('data',chunk=>chunks.push(chunk));stream.on('error',reject);
      stream.on('end',()=>{result.set(entry.fileName,Buffer.concat(chunks));zip.readEntry();});
    }));zip.readEntry();
  }));
}
type Change = [number,number,number,string];
const filled:Change[]=[
  [0,0,1,'10000000146 / TR'],[0,0,3,'Yazılım Mühendisliği'],
  [0,1,1,'Özgür Şahin'],[0,1,3,'20'],[0,2,1,'15.01.2003'],[0,2,3,'2026-2027'],
  [0,3,1,'0012345'],[0,3,3,'student@example.test\n+90 555 000 00 01'],
  [0,4,1,'Örnek Mahallesi Test Sokak'],[0,4,3,'1-☐ 2-☑ 3-☐ 4-☐ 5-☐ 6-☐'],
  [1,0,1,'Sentetik İşletme'],[1,0,3,'H'],[1,1,1,'Yazılım'],[1,1,3,'01.07.2027'],
  [1,2,1,'+90 555 000 00 02'],[1,2,3,'31.07.2027'],[1,3,1,''],[1,3,3,'22'],
  [1,4,1,'company@example.test'],[1,4,3,'E'],[1,5,1,'https://example.test'],[1,5,3,'25'],
  [1,6,1,'5'],[1,6,3,'E'],[1,7,1,'İşletme Adresi'],
  [2,0,1,'Çağrı Öztürk'],[2,1,1,'Yazılım Müdürü'],[2,2,1,'employer@example.test'],[2,3,1,'+90 555 000 00 03'],
  [3,0,1,'Adı: Yanlış Kişi Soyadı: Onay Alanı']
];
async function fixture(changes:Change[]=[],control=false) {
  const original=await readFile(template),files=await entries(original);
  const options={preserveOrder:true,ignoreAttributes:false,parseTagValue:false,parseAttributeValue:false,trimValues:false};
  const tree=new XMLParser(options).parse(files.get('word/document.xml')!.toString('utf8')) as Node[];
  const tables:Node[][]=[];
  function visit(nodes:Node[]){for(const node of nodes)for(const [tag,value]of Object.entries(node))if(tag==='w:tbl')tables.push(value);else if(Array.isArray(value))visit(value);}
  visit(tree);
  for(const[t,r,c,text]of [...filled,...changes]){
    const cell=tables[t]!.filter(node=>node['w:tr'])[r]!['w:tr'].filter((node:Node)=>node['w:tc'])[c];
    const properties=cell['w:tc'].filter((node:Node)=>node['w:tcPr']);
    cell['w:tc']=[...properties,{'w:p':[{'w:r':[{'w:t':[{'#text':text}]}]}]}];
  }
  if(control){
    const cell=tables[0]!.filter(node=>node['w:tr'])[4]!['w:tr'].filter((node:Node)=>node['w:tc'])[3];
    cell['w:tc']=[{'w:p':[{'w:r':[{'w:t':[{'#text':'3-'}]}]},{'w:sdt':[{'w:sdtPr':[{'w14:checkbox':[{'w14:checked':[],':@':{'@_w14:val':'1'}}]}]},{'w:sdtContent':[{'w:r':[{'w:t':[{'#text':'☐'}]}]}]}]}]}];
  }
  files.set('word/document.xml',Buffer.from(new XMLBuilder(options).build(tree)));
  const zip=CFB.utils.cfb_new();for(const[name,bytes]of files)CFB.utils.cfb_add(zip,name,bytes);
  return Buffer.from(CFB.write(zip,{type:'buffer',fileType:'zip'}));
}
async function extract(changes:Change[]=[],control=false){return new DocxExtractor().extract(await fixture(changes,control));}
const field=(result:Awaited<ReturnType<typeof extract>>,name:string)=>result.extractedFields.find(f=>f.fieldName===name)!;
it('recognizes the PDF form columns, multiline values, encoding and approval dates from native text', () => {
  const segments: ExtractionSegment[] = [];
  const add = (x: number, y: number, text: string) => segments.push({ text, location: { kind: 'PDF_LINE', page: 1, x, y, pieces: [{ text, x, y, width: text.length * 3, height: 8 }] } });
  const pair = (x: number, valueX: number, y: number, label: string, value: string) => { add(x,y,label); add(valueX,y,value); };
  add(280, 630, 'ÖĞRENCĠNĠN');
  const studentRows = [
    ['T.C. KĠMLĠK NO/ UYRUĞU', '10000000146 / TR', 'BÖLÜMÜ', 'Yazılım Mühendisliği'],
    ['ADI SOYADI', 'Özgür Şahin', 'DAHA ÖNCE YAPTIĞI STAJ GÜN SAYISI', '0'],
    ['DOĞUM TARĠHĠ', '15.01.2003', 'ÖĞRETĠM YILI', '2026-2027'],
    ['ÖĞRENCĠ NUMARASI', '0012345', 'E-POSTA ADRESĠ /TELEFON NO', 'student@example.test /'],
    ['ĠKAMETGÂH ADRESĠ', 'Örnek Mahallesi Test Sokak', 'SAĞLIK YARDIM STATÜSÜ (*)', '1-☐ 2-☒'],
  ];
  studentRows.forEach(([left,value,right,rightValue], index) => {
    const y = 610-index*20;
    pair(76,202,y,left!,value!); pair(282,431,y,right!,rightValue!);
  });
  add(431, 541, '+905550000001');
  add(202, 520, 'No: 1 Daire: 2 Ġzmit / Kocaeli');
  add(270, 480, 'STAJ YAPILAN YERĠN');
  const companyRows = [
    ['Adı', 'Sentetik BiliĢim', 'YurtdıĢı Stajımı? (E/H)', 'H'],
    ['Hizmet Alanı', 'Yazılım', 'Staj BaĢlama Tarih', '01.07.2027'],
    ['Telefon No', '+905550000002', 'Staj BitiĢ Tarihi', '31.07.2027'],
    ['Faks No', '', 'Staj Gün Sayısı', '22'],
    ['E-Posta Adresi', 'company@example.test', 'Hafta Sonu ÇalıĢılıyor mu? (E / H)', 'H'],
    ['Web Adresi', 'www.example.test', 'ÇalıĢan Sayısı', '25'],
    ['Mühendis Sayısı', '5', 'Ücret Alıyor mu?', 'E'],
  ];
  companyRows.forEach(([left,value,right,rightValue], index) => {
    const y = 460-index*20;
    pair(76,190,y,left!,value!); pair(309,444,y,right!,rightValue!);
  });
  add(366, 440, 'i');
  pair(76,190,320,'Adres Bilgisi','Merkez Mahallesi Test Cadde No: 3 Daire: 4 Gebze / Kocaeli');
  add(250,300,'ĠġVEREN VEYA YETKĠLĠNĠN');
  pair(79,197,280,'Adı Soyadı','Çağrı Öztürk');
  pair(79,197,260,'Görev / Unvanı','Yazılım Müdürü');
  pair(79,197,240,'E-Posta adresi','employer@example.');
  add(197,232,'test'); add(314,240,'Ġmza / KaĢe');
  pair(79,197,220,'Telefon No','+905550000003');
  add(145,200,'ÖĞRENCĠNĠN ONAYI'); add(383,200,'STAJ DANIġMANI ONAYI');
  add(76,160,'Tarih: 01.06.2027'); add(313,160,'Tarih: 02.06.2027'); add(71,100,'ÖNEMLĠ NOT:');
  const result = extractionResult('PdfExtractor', segments);
  expect(result.templateVersion).toBe(REAL_TEMPLATE_VERSION);
  for (const [name,value] of Object.entries({ name:'Özgür Şahin', studentNumber:'0012345', nationality:'TR', healthStatus:'2', phone:'+905550000001', companyName:'Sentetik Bilişim', startDate:'2027-07-01', employerEmail:'employer@example.test', employerName:'Çağrı Öztürk', apartmentNumber:'2', companyApartmentNumber:'4' })) {
    expect(field(result,name),name).toMatchObject({ normalizedValue:value, extractionStatus:'EXTRACTED', sourceLocation:{kind:'PDF_LINE',page:1} });
  }
  expect(result.manualReviewFields?.filter(item => item.fieldName.endsWith('ApprovalEmpty')).map(item => item.observed)).toEqual(['CONTENT_PRESENT','CONTENT_PRESENT']);
  expect(field(result,'website')).toMatchObject({ rawValue:'www.example.test', normalizedValue:'https://www.example.test' });
  expect(result.status).toBe('EXTRACTED');
});
it('gerçek boş Ek-16 yapısını tanır; açıklama ve onay metinlerini öğrenci verisi saymaz',async()=>{
  const result=await new DocxExtractor().extract(await readFile(template));
  expect(result.templateVersion).toBe(REAL_TEMPLATE_VERSION);
  expect(result.extractedFields.every(f=>f.extractionStatus==='MISSING')).toBe(true);
  expect(result.templateVerified).toBe(false);
  expect(result.manualReviewFields?.map(field => field.observed)).toEqual(['EMPTY', 'EMPTY', 'EMPTY', 'EMPTY']);
});
it('gerçek şablonun bellek içi dolu kopyasında üç tabloyu ve Türkçe verileri ayırır',async()=>{
  const result=await extract();
  expect(result.templateVersion).toBe(REAL_TEMPLATE_VERSION);
  for(const [name,value]of Object.entries({name:'Özgür Şahin',identityNumber:'10000000146',nationality:'TR',department:'Yazılım Mühendisliği',studentNumber:'0012345',previousInternshipDays:'20',birthDate:'2003-01-15',academicYear:'2026-2027',email:'student@example.test',phone:'+90 555 000 00 01',healthStatus:'2',companyName:'Sentetik İşletme',companyPhone:'+90 555 000 00 02',companyEmail:'company@example.test',companyAddress:'İşletme Adresi',startDate:'2027-07-01',endDate:'2027-07-31',declaredDays:'22',engineerCount:'5',employeeCount:'25',abroad:'false',paid:'true',employerName:'Çağrı Öztürk',employerTitle:'Yazılım Müdürü',employerPhone:'+90 555 000 00 03',employerEmail:'employer@example.test'}))expect(field(result,name),name).toMatchObject({normalizedValue:value,extractionStatus:'EXTRACTED'});
  expect(field(result,'name').sourceLocation).toMatchObject({table:1,row:2,column:2});
  expect(field(result,'employerName').sourceLocation).toMatchObject({table:3,row:1,column:2});
  expect(result.extractedFields.some(f=>f.fieldName==='workingDays')).toBe(false);
});
it('iki adres hücresinden ayrı ayrı altı bileşeni çıkarır ve özgün adresi korur', async () => {
  const address = 'Örnek Mahallesi Test Sokak No:1 D:2 İzmit Kocaeli';
  const companyAddress = 'Merkez Mah. Üniversite Cd. No:12/4, Gebze / Kocaeli';
  const result = await extract([[0,4,1,address], [1,7,1,companyAddress]]);
  const expected = {
    address, neighborhood: 'Örnek Mahallesi', street: 'Test Sokak', buildingNumber: '1', apartmentNumber: '2', district: 'İzmit', city: 'Kocaeli',
    companyAddress, companyNeighborhood: 'Merkez Mah.', companyStreet: 'Üniversite Cd.', companyBuildingNumber: '12', companyApartmentNumber: '4', companyDistrict: 'Gebze', companyCity: 'Kocaeli',
  };
  for (const [key, value] of Object.entries(expected)) {
    expect(field(result, key), key).toMatchObject({ normalizedValue: value, extractionStatus: 'EXTRACTED', confidence: null, reviewRequired: false });
  }
  expect(field(result, 'neighborhood').sourceLocation).toEqual(field(result, 'address').sourceLocation);
  expect(field(result, 'companyApartmentNumber').sourceLocation).toEqual(field(result, 'companyAddress').sourceLocation);
});
it('adresin yazılmamış bileşenlerini tahmin etmez ve açık müstakil bilgisini okur', async () => {
  const result = await extract([[0,4,1,'Örnek Mah. Test Sokak No:1 A Blok'], [1,7,1,'Merkez Mah. Test Cad. No:2 Müstakil Kocaeli/Gebze']]);
  expect(field(result, 'apartmentNumber')).toMatchObject({ normalizedValue: null, extractionStatus: 'MISSING' });
  expect(field(result, 'district').extractionStatus).toBe('MISSING');
  expect(field(result, 'city').extractionStatus).toBe('MISSING');
  expect(field(result, 'companyApartmentNumber')).toMatchObject({ normalizedValue: 'Müstakil', extractionStatus: 'EXTRACTED' });
  expect(field(result, 'companyDistrict').normalizedValue).toBe('Gebze');
  expect(field(result, 'companyCity').normalizedValue).toBe('Kocaeli');
  const incomplete = await extract();
  expect(field(incomplete, 'district').extractionStatus).toBe('MISSING');
  expect(field(incomplete, 'companyCity').extractionStatus).toBe('MISSING');
});
it('birleşik kimlik hücresinde uyruk yoksa TC varsaymaz',async()=>{
  const result=await extract([[0,0,1,'10000000146']]);
  expect(field(result,'identityNumber').extractionStatus).toBe('EXTRACTED');
  expect(field(result,'nationality').extractionStatus).toBe('MISSING');
});
it('yabancı kimliği ve açık uyruk bilgisini ayırır',async()=>{
  const result=await extract([[0,0,1,'99123456789 / Almanya']]);
  expect(field(result,'nationality').normalizedValue).toBe('Almanya');
  expect(field(result,'identityNumber').normalizedValue).toBe('99123456789');
});
it('birleşik iletişim hücresinde tek başına e-posta telefon üretmez',async()=>{
  const result=await extract([[0,3,3,'student@example.test']]);
  expect(field(result,'email').extractionStatus).toBe('EXTRACTED');
  expect(field(result,'phone').extractionStatus).toBe('MISSING');
  expect(field(result,'companyPhone').normalizedValue).toBe('+90 555 000 00 02');
});
it('birleşik hücrede çelişen iki e-postadan birini seçmez',async()=>{
  expect(field(await extract([[0,3,3,'one@example.test two@example.test']]),'email').extractionStatus).toBe('AMBIGUOUS');
});
it('işaretlenmemiş veya birden çok sağlık statüsünü tahmin etmez',async()=>{
  expect(field(await extract([[0,4,3,'1-☐ 2-☐ 3-☐ 4-☐ 5-☐ 6-☐']]),'healthStatus').extractionStatus).toBe('MISSING');
  expect(field(await extract([[0,4,3,'1-☑ 2-☑ 3-☐']]),'healthStatus').extractionStatus).toBe('AMBIGUOUS');
});
it('Word content-control kutucuğunun gerçek checked durumunu okur',async()=>{
  expect(field(await extract([],true),'healthStatus').normalizedValue).toBe('3');
});
it('E/H seçeneklerini gösteren boş hücreyi seçim saymaz, iki seçimi belirsiz sayar',async()=>{
  expect(field(await extract([[1,0,3,'E / H']]),'abroad').extractionStatus).toBe('MISSING');
  expect(field(await extract([[1,6,3,'E ☑ H ☑']]),'paid').extractionStatus).toBe('AMBIGUOUS');
});
it('geçersiz tarih ve birden çok kimlik doğru değer sayılmaz',async()=>{
  const result=await extract([[0,0,1,'10000000146 / 99123456789'],[1,1,3,'31.02.2027']]);
  expect(field(result,'identityNumber').extractionStatus).toBe('INVALID');
  expect(field(result,'startDate').extractionStatus).toBe('INVALID');
});
it('sadece tablo numarasıyla şablon tanımaz; eksik veya yinelenen yapıda genel okuyucu korunur',async()=>{
  const result=await extract();const segments=result.fieldSources;
  expect(canonicalEk16(segments.filter(s=>!(s.location.table===1&&s.location.row===1)))).toBeNull();
  expect(canonicalEk16([...segments,...segments.filter(s=>s.location.table===1).map(s=>({...s,location:{...s.location,table:99}}))])).toBeNull();
});
it('orijinal Ek-16/Ek-17 dosyaları bütün test kopyalamalarında korunur',async()=>{
  const hash=async(p:string)=>createHash('sha256').update(await readFile(p)).digest('hex');
  const before=await Promise.all([hash(template),hash(ek17)]);await extract();
  expect(await Promise.all([hash(template),hash(ek17)])).toEqual(before);
});

it('gerçek şablonun sentetik dolu kopyası mevcut güvenlik ve worker akışından geçer',async()=>{
  const {inspectDocument,inspectExtraction}=await import('../src/services/inspection.js');
  const bytes=await fixture([[0,4,1,'Örnek Mahallesi Test Sokak No:1 D:2 İzmit Kocaeli'], [1,7,1,'Merkez Mah. Üniversite Cd. No:12/4, Gebze/Kocaeli']]);
  await expect(inspectDocument(bytes,'ek16.docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document')).resolves.toMatchObject({ext:'docx'});
  const result=await inspectExtraction(bytes,'ek16.docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  expect(result.templateVersion).toBe(REAL_TEMPLATE_VERSION);
  expect(field(result,'employerName').normalizedValue).toBe('Çağrı Öztürk');
  expect(field(result,'district').normalizedValue).toBe('İzmit');
  expect(field(result,'companyApartmentNumber').normalizedValue).toBe('4');
},30000);
