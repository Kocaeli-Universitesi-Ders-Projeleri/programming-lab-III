import JSZip from 'jszip';
import { createHash } from 'node:crypto';
import type { ApplicationInput } from '@kou/shared';
import { HttpError } from '../utils/httpError.js';

export const EK17_TEMPLATE_SHA256 = '9644e5f9fe58c7e59927b5a47ac155ee71423500fa05dafe365297eb6aae1ed1';
export const EK17_CAPACITY = 17;
export interface Ek17Row { id: string; data: ApplicationInput; calculatedDays: number; givenName: string; familyName: string; testApproval?: boolean }
export interface Ek17File { name: string; bytes: Buffer }
const sheetPath = 'xl/worksheets/sheet1.xml';
const normalized = (s:string) => s.normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleUpperCase('tr-TR');
function text(value:string) {
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/u.test(value)) throw new HttpError(409,'Excel ile uyumsuz metin karakteri bulundu.');
  return value.replace(/_x([a-f\d]{4})_/gi,'_x005F_x$1_').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
}
function cell(xml:string, ref:string, value:string|number, style?:number) {
  const pattern = new RegExp('<c\\b([^>]*\\br="'+ref+'"[^>]*?)(?:/>|>[\\s\\S]*?</c>)');
  let found=false;
  const result=xml.replace(pattern,(_all,attrs:string)=>{
    found=true; attrs=attrs.replace(/\s+t="[^"]*"/g,'');
    if (style !== undefined) attrs = attrs.replace(/\bs="\d+"/, 's="' + style + '"');
    const content=typeof value==='number'?'<v>'+value+'</v>':'<is><t xml:space="preserve">'+text(value)+'</t></is>';
    return '<c'+attrs+(typeof value==='string'?' t="inlineStr"':'')+'>'+content+'</c>';
  });
  if(!found)throw new HttpError(503,'Ek-17 şablon hücresi bulunamadı.');
  return result;
}
function columnWidth(xml: string, index: number, width: number, last = index) {
  const pattern = new RegExp('<col min="' + index + '" max="' + last + '" width="([^"]+)"([^>]*)/>');
  return xml.replace(pattern, (_column, previousWidth: string, attributes: string) => {
    const first = `<col min="${index}" max="${index}" width="${width}"${attributes}/>`;
    // The template shares a single column definition for I and J.
    return first + (last > index ? `<col min="${index + 1}" max="${last}" width="${previousWidth}"${attributes}/>` : '');
  });
}
function wrappedLines(value: string, width: number) {
  let lines = 0;
  for (const paragraph of value.split(/\r\n?|\n/)) {
    let remaining = width;
    lines++;
    for (const word of paragraph.trim().split(/\s+/)) {
      const length = word.length + (word.match(/[MW@%]/g)?.length ?? 0);
      if (remaining < width && length + 1 > remaining) {
        lines++;
        remaining = width;
      }
      if (remaining < width) remaining--;
      if (length > remaining) {
        const overflow = length - remaining;
        lines += Math.ceil(overflow / width);
        remaining = (width - overflow % width) % width;
      } else {
        remaining -= length;
      }
    }
  }
  return lines;
}
function setDataRowHeight(xml: string, row: number, lines: number) {
  const pattern = new RegExp('<row r="' + row + '"[^>]*>');
  const height = Math.min(409, lines * 16 + 2);
  return xml.replace(pattern, tag => tag.replace(/ (?:ht|customHeight)="[^"]*"/g, '').slice(0, -1) + ` ht="${height}" customHeight="1">`);
}
function excelDate(value:string) {
  const date=new Date(value+'T00:00:00Z');
  if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==value)throw new HttpError(409,'Ek-17 için geçerli tarih gerekli.');
  return (date.getTime()-Date.UTC(1899,11,30))/86400000;
}
export function verifyEk17Row(row:Ek17Row) {
  if(!row.givenName.trim()||!row.familyName.trim()||normalized(row.givenName+' '+row.familyName)!==normalized(row.data.name))throw new HttpError(409,'Ad ve soyad ayrımı doğrulanmış tam adla aynı olmalıdır.');
  if(!row.data.department.trim()||!/^\d{4}-\d{4}$/.test(row.data.academicYear)||!Number.isFinite(row.calculatedDays)||row.calculatedDays<=0)throw new HttpError(409,'Ek-17 bölüm, öğretim yılı veya doğrulanmış gün bilgisi eksik.');
}
export async function renderEk17(template:Buffer, rows:Ek17Row[]):Promise<Buffer> {
  if(createHash('sha256').update(template).digest('hex')!==EK17_TEMPLATE_SHA256)throw new HttpError(503,'Ek-17 şablonu değişmiş; alan haritası yeniden incelenmelidir.');
  if(!rows.length||rows.length>EK17_CAPACITY)throw new HttpError(400,'Bir Ek-17 dosyası 1–17 başvuru içermelidir.');
  rows.forEach(verifyEk17Row);
  const first=rows[0]!;
  if(rows.some(r=>r.data.department!==first.data.department||r.data.academicYear!==first.data.academicYear||Boolean(r.testApproval)!==Boolean(first.testApproval)))throw new HttpError(400,'Tek dosyada bölüm, öğretim yılı ve onay türü aynı olmalıdır.');
  const zip=await JSZip.loadAsync(template,{checkCRC32:true});
  let xml=await zip.file(sheetPath)!.async('string');
  xml = columnWidth(xml, 5, 12.5);
  xml = columnWidth(xml, 8, 12.5);
  xml = columnWidth(xml, 9, 12.5, 10);
  xml = columnWidth(xml, 13, 42);
  xml = xml.replace('<dimension ', '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ')
    .replace('<pageSetup ', '<pageSetup fitToWidth="1" fitToHeight="0" ');
  const department=first.data.department.replace(/\s+Bölümü$/iu,'').toLocaleUpperCase('tr-TR');
  xml=cell(xml,'B2','KOCAELİ ÜNİVERSİTESİ '+department+' BÖLÜMÜ');
  xml=cell(xml,'B3',(first.testApproval?'TEST — ':'')+first.data.academicYear+' EĞİTİM ÖĞRETİM DÖNEMİ STAJ BAŞVURU LİSTESİ');
  rows.forEach((r,index)=>{
    const n=index+6,d=r.data;
    const foreignIdentity = d.identityNumber.startsWith('99');
    const identity = foreignIdentity ? d.identityNumber + '\n' + d.nationality : d.identityNumber;
    const company = d.companyName + '\n' + d.companyAddress;
    const givenName = r.givenName.trim(), familyName = r.familyName.trim();
    const values:Record<string,string|number>={C:givenName,D:familyName,E:identity,F:excelDate(d.birthDate),G:String(d.healthStatus),H:excelDate(d.startDate),I:excelDate(d.endDate),J:r.calculatedDays,L:d.abroad?'E':'H',M:company};
    // Reuse the template's wrapped text styles, including its first-row border.
    const wrappedStyle = index === 0 ? 19 : 14;
    for (const [col,value] of Object.entries(values)) {
      xml = cell(xml, col + n, value, col === 'M' || (col === 'E' && foreignIdentity) ? wrappedStyle : undefined);
    }
    const lines = Math.max(wrappedLines(company, 36), wrappedLines(givenName, 16),
      wrappedLines(familyName, 11), foreignIdentity ? wrappedLines(identity, 11) : 1);
    xml = setDataRowHeight(xml, n, lines);
  });
  // Cell and layout changes stay in the first worksheet.
  zip.file(sheetPath,xml,{createFolders:false});
  return zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'});
}
export async function buildEk17Files(template:Buffer,rows:Ek17Row[]):Promise<Ek17File[]> {
  if(!rows.length||rows.length>100)throw new HttpError(400,'1–100 başvuru seçin.');
  const groups=new Map<string,Ek17Row[]>();
  for(const row of rows){verifyEk17Row(row);const key=JSON.stringify([row.data.department,row.data.academicYear,Boolean(row.testApproval)]);const group=groups.get(key)??[];group.push(row);groups.set(key,group);}
  const files:Ek17File[]=[];
  for(const group of groups.values())for(let start=0;start<group.length;start+=EK17_CAPACITY){
    files.push({name:(group[0]!.testApproval?'ek17-test-':'ek17-')+String(files.length+1).padStart(3,'0')+'.xlsx',bytes:await renderEk17(template,group.slice(start,start+EK17_CAPACITY))});
  }
  return files;
}
export async function packageEk17(files:Ek17File[]) {
  if(files.length===1)return {bytes:files[0]!.bytes,extension:'xlsx' as const,mime:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'};
  const zip=new JSZip();for(const file of files)zip.file(file.name,file.bytes);
  return {bytes:await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'}),extension:'zip' as const,mime:'application/zip'};
}
