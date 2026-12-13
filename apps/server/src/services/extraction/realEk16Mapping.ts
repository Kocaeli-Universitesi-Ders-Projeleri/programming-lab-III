import type { ExtractionSegment } from '@kou/shared';
export const REAL_TEMPLATE_VERSION = 'kou-ek16-table-map-v1';
const key = (s: string) => s.normalize('NFKC').toLocaleLowerCase('tr-TR').replace(/[^\p{L}\p{N}]/gu, '');
type Cell = ExtractionSegment;
type Rule = [number, number, string, string];
const cell = (cells: Cell[], row: number, column: number) => cells.find(c=>c.location.row===row && c.location.column===column);
const student: Rule[] = [[1,3,'BÖLÜMÜ','Bölüm'],[2,1,'ADI SOYADI','Ad soyad'],[2,3,'DAHA ÖNCE YAPTIĞI STAJ GÜN SAYISI','Önceki staj günü'],[3,1,'DOĞUM TARİHİ','Doğum tarihi'],[3,3,'ÖĞRETİM YILI','Öğretim yılı'],[4,1,'ÖĞRENCİ NUMARASI','Öğrenci no'],[5,1,'İKAMETGÂH ADRESİ','İkametgâh adresi']];
const company: Rule[] = [[1,1,'Adı','İşyeri adı'],[2,1,'Hizmet Alanı','Hizmet alanı'],[2,3,'Staj Başlama Tarihi','Staj başlangıç tarihi'],[3,1,'Telefon No','İşyeri telefonu'],[3,3,'Staj Bitiş Tarihi','Staj bitiş tarihi'],[4,1,'Faks No','Faks'],[4,3,'Staj Gün Sayısı','Staj gün sayısı'],[5,1,'E-Posta Adresi','İşyeri e-postası'],[6,1,'Web Adresi','Web adresi'],[6,3,'Çalışan Sayısı','Çalışan sayısı'],[7,1,'Mühendis Sayısı','Mühendis sayısı'],[8,1,'Adres Bilgisi','İşyeri adresi']];
const employer: Rule[] = [[1,1,'Adı Soyadı','Yetkili ad soyad'],[2,1,'Görev / Unvanı','Görev / unvan'],[3,1,'E-Posta adresi','Yetkili e-postası'],[4,1,'Telefon No','Yetkili telefonu']];
/** Accept only a complete known label/coordinate signature, never table number alone. */
export function canonicalEk16(segments: ExtractionSegment[]) {
  const tables = new Map<number, Cell[]>();
  for (const s of segments) if(s.location.kind === 'DOCX_CELL' && s.location.table !== undefined) tables.set(s.location.table,[...(tables.get(s.location.table) ?? []),s]);
  const matches = (cells: Cell[], rules: Rule[]) => rules.every(([r,c,label])=>key(cell(cells,r,c)?.text ?? '')===key(label));
  const students=[...tables.values()].filter(t=>matches(t,student) && key(cell(t,1,1)?.text ?? '')===key('T.C. KİMLİK NO/ UYRUĞU') && key(cell(t,4,3)?.text ?? '')===key('E-POSTA ADRESİ /TELEFON NO') && key(cell(t,5,3)?.text ?? '').startsWith(key('SAĞLIK YARDIM STATÜSÜ')));
  const companies=[...tables.values()].filter(t=>matches(t,company) && key(cell(t,1,3)?.text ?? '').startsWith(key('Yurtdışı Stajımı')) && key(cell(t,5,3)?.text ?? '').startsWith(key('Hafta Sonu Çalışılıyor mu')) && key(cell(t,7,3)?.text ?? '').startsWith(key('Ücret Alıyor mu')));
  const employers=[...tables.values()].filter(t=>matches(t,employer));
  if(students.length!==1 || companies.length!==1 || employers.length!==1)return null;
  const output: ExtractionSegment[]=[];
  const emit=(label: string,value: string,source?: Cell)=>{if(source)output.push({text:label+': '+value,location:source.location});};
  const copy=(cells: Cell[],rules: Rule[])=>{for(const[r,c,,label]of rules){const labelCell=cell(cells,r,c)!;const value=cell(cells,r,c+(labelCell.location.gridSpan ?? 1));emit(label,value?.text ?? '',value ?? labelCell);}};
  const s=students[0]!,c=companies[0]!,e=employers[0]!;
  copy(s,student);copy(c,company);copy(e,employer);
  const identity=cell(s,1,2);
  const id=identity?.text.match(/(?<!\d)[1-9]\d{10}(?!\d)/g) ?? [];
  emit('TC kimlik no',id.length===1?id[0]!:identity?.text ?? '',identity);
  // Nationality must be explicitly present; an ID alone does not establish nationality.
  const nation=id.length===1?identity!.text.replace(id[0]!,'').replace(/^[\s/;|,\-]+|[\s/;|,\-]+$/g,''):'';
  if(nation)emit('Uyruk',nation,identity);
  const contact=cell(s,4,4);
  const emails=contact?.text.match(/[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) ?? [];
  for(const email of emails)emit('E-posta',email,contact);
  const rest=emails.reduce((text,email)=>text.replace(email,''),contact?.text ?? '');
  const phones=rest.match(/(?:\+90|0090|0)\s*\d{3}[\s().-]*\d{3}[\s.-]*\d{2}[\s.-]*\d{2}(?!\d)/g) ?? [];
  for(const phone of phones)emit('Telefon',phone,contact);
  const health=cell(s,5,4);
  if(health) {
    const value=health.text.trim();
    if(/^[1-6]$/.test(value))emit('Sağlık yardımı statüsü',value,health);
    else for(const match of value.matchAll(/([1-6])\s*[-.)]?\s*(?:[☑☒]|\[[xX]\])/g))emit('Sağlık yardımı statüsü',match[1]!,health);
  }
  for(const [row,label]of [[1,'Yurt dışı stajı'],[7,'Ücret alma durumu']] as const) {
    const source=cell(c,row,4);if(!source)continue;
    const value=source.text.trim().toLocaleLowerCase('tr-TR');
    if(['e','evet','h','hayır'].includes(value))emit(label,['e','evet'].includes(value)?'Evet':'Hayır',source);
    else for(const m of value.matchAll(/(evet|hayır|e|h)\s*[:.)-]?\s*(?:[☑☒]|\[x\])/g))emit(label,['e','evet'].includes(m[1]!)?'Evet':'Hayır',source);
  }
  // Weekend E/H is not a weekly schedule. Approval/signature cells are never parsed as names.
  return { fields: output, visualChecks: visualChecks(e, [...tables.values()]) };
}

type Observed = 'EMPTY' | 'CONTENT_PRESENT';
function visualChecks(employerCells: Cell[], tables: Cell[][]) {
  const result: Record<string, Observed> = {};
  const signature = cell(employerCells, 2, 3);
  if (signature && key(signature.text).startsWith(key('İmza / Kaşe')) && signature.location.verticalMerge === 'restart') {
    const merged = employerCells.filter(c => c.location.column === 3 && c.location.verticalMerge === 'continue');
    const addedText = signature.text.replace(/^\s*İmza\s*\/\s*Kaşe\s*[:.]*\s*/iu, '');
    const filled = addedText.trim() || [signature, ...merged].some(c => c.location.hasVisualContent);
    result.employerSignature = result.employerStamp = filled ? 'CONTENT_PRESENT' : 'EMPTY';
  }

  const approvalTables = tables.filter(t => t.some(c => key(c.text).startsWith(key('Belge üzerindeki bilgilerin doğru olduğunu bildirir'))));
  if (approvalTables.length !== 1) return result;
  const student = cell(approvalTables[0]!, 1, 1);
  const advisor = cell(approvalTables[0]!, 1, 2);
  const studentArea = student?.text.match(/arz ederim\s*(Tarih:[\s\S]*İmza:[\s\S]*)$/iu)?.[1];
  if (studentArea !== undefined) {
    result.studentApprovalEmpty = student!.location.hasVisualContent || !/^Tarih:[\s._…/-]*İmza:[\s._…/-]*$/iu.test(studentArea) ? 'CONTENT_PRESENT' : 'EMPTY';
  }
  if (advisor && /^Adı:[\s\S]*Soyadı:[\s\S]*Tarih:[\s\S]*İmza:/iu.test(advisor.text)) {
    result.advisorApprovalEmpty = advisor.location.hasVisualContent || !/^Adı:[\s._…/-]*Soyadı:[\s._…/-]*Tarih:[\s._…/-]*İmza:[\s._…/-]*$/iu.test(advisor.text) ? 'CONTENT_PRESENT' : 'EMPTY';
  }
  return result;
}
