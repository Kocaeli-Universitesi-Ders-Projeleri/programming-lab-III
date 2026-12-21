import type { ExtractionSegment } from '@kou/shared';
export const REAL_TEMPLATE_VERSION = 'kou-ek16-table-map-v1';
const key = (s: string) => s.normalize('NFKC').toLocaleLowerCase('tr-TR').replace(/[^\p{L}\p{N}]/gu, '');
type Cell = ExtractionSegment;
type Rule = [number, number, string, string];
const cell = (cells: Cell[], row: number, column: number) => cells.find(c=>c.location.row===row && c.location.column===column);
const student: Rule[] = [[1,3,'BÖLÜMÜ','Bölüm'],[2,1,'ADI SOYADI','Ad soyad'],[2,3,'DAHA ÖNCE YAPTIĞI STAJ GÜN SAYISI','Önceki staj günü'],[3,1,'DOĞUM TARİHİ','Doğum tarihi'],[3,3,'ÖĞRETİM YILI','Öğretim yılı'],[4,1,'ÖĞRENCİ NUMARASI','Öğrenci no'],[5,1,'İKAMETGÂH ADRESİ','İkametgâh adresi']];
const company: Rule[] = [[1,1,'Adı','İşyeri adı'],[2,1,'Hizmet Alanı','Hizmet alanı'],[2,3,'Staj Başlama Tarihi','Staj başlangıç tarihi'],[3,1,'Telefon No','İşyeri telefonu'],[3,3,'Staj Bitiş Tarihi','Staj bitiş tarihi'],[4,1,'Faks No','Faks'],[4,3,'Staj Gün Sayısı','Staj gün sayısı'],[5,1,'E-Posta Adresi','İşyeri e-postası'],[6,1,'Web Adresi','Web adresi'],[6,3,'Çalışan Sayısı','Çalışan sayısı'],[7,1,'Mühendis Sayısı','Mühendis sayısı'],[8,1,'Adres Bilgisi','İşyeri adresi']];
const employer: Rule[] = [[1,1,'Adı Soyadı','Yetkili ad soyad'],[2,1,'Görev / Unvanı','Görev / unvan'],[3,1,'E-Posta adresi','Yetkili e-postası'],[4,1,'Telefon No','Yetkili telefonu']];

type PdfPiece = NonNullable<ExtractionSegment['location']['pieces']>[number];
const pdfText = (text: string) => text.replace(/Ġ/g, 'İ').replace(/[Ģġ]/g, (character, index: number) =>
  /\p{Ll}/u.test(text[index - 1] ?? '') || /\p{Ll}/u.test(text[index + 1] ?? '') ? 'ş' : 'Ş');

/** Recognize the printed form by its section headings and complete label layout. */
function pdfTables(segments: ExtractionSegment[]): Cell[][] {
  const pdf = segments.filter(segment => segment.location.kind === 'PDF_LINE');
  if (!pdf.length || new Set(pdf.map(segment => segment.location.page)).size !== 1) return [];
  const pieces: PdfPiece[] = pdf.flatMap(segment => segment.location.pieces ?? []).map(piece => ({ ...piece, text: pdfText(piece.text) }));
  const section = (label: string) => pieces.filter(piece => key(piece.text) === key(label));
  const headings = [section('ÖĞRENCİNİN'), section('STAJ YAPILAN YERİN'), section('İŞVEREN VEYA YETKİLİNİN'), section('ÖĞRENCİNİN ONAYI')];
  if (headings.some(matches => matches.length !== 1)) return [];
  const [s, c, e, approval] = headings.map(matches => matches[0]!);
  if (!(s!.y > c!.y && c!.y > e!.y && e!.y > approval!.y)) return [];

  const build = (top: PdfPiece, bottom: PdfPiece, rules: Rule[], table: number, rightEdge?: string): Cell[] => {
    const region = pieces.filter(piece => piece.y < top.y && piece.y > bottom.y);
    const anchors = rules.map(([row, column, label]) => {
      const candidates = region.filter(piece => key(piece.text) === key(label) || key(label).startsWith(key(piece.text)) && key(piece.text).length >= 8);
      const anchor = candidates.find(piece => {
        const rowPieces = region.filter(p => Math.abs(p.y - piece.y) <= 2 && p.x >= piece.x).sort((a,b) => a.x - b.x);
        let combined = '';
        for (const part of rowPieces) {
          combined += part.text;
          if (key(combined) === key(label) || key(combined).startsWith(key(label))) return true;
          if (!key(label).startsWith(key(combined))) return false;
        }
        return false;
      });
      return { row, column, label, anchor };
    });
    if (anchors.some(item => !item.anchor)) return [];
    const columns = [1, 3].filter(column => anchors.some(item => item.column === column));
    const columnStarts = columns.map(column => Math.min(...anchors.filter(item => item.column === column).map(item => item.anchor!.x)));
    const extraRight = rightEdge ? region.find(piece => key(piece.text) === key(rightEdge))?.x : undefined;
    const rows = [...new Set(anchors.map(item => item.row))].sort((a,b) => a-b);
    const rowY = rows.map(row => Math.min(...anchors.filter(item => item.row === row).map(item => item.anchor!.y)));
    if (rowY.some((y,index) => index > 0 && y >= rowY[index-1]!)) return [];
    const cells: Cell[] = [];
    for (const item of anchors) {
      const anchor = item.anchor!;
      const rowIndex = rows.indexOf(item.row), columnIndex = columns.indexOf(item.column);
      const columnX = columnStarts[columnIndex]!;
      if (Math.abs(anchor.x - columnX) > 5) return [];
      const upper = rowIndex === 0 ? top.y : (rowY[rowIndex-1]! + rowY[rowIndex]!) / 2 - 1.5;
      const lower = rowIndex === rows.length-1 ? bottom.y : (rowY[rowIndex]! + rowY[rowIndex+1]!) / 2 - 1.5;
      const right = columnStarts[columnIndex+1] ?? extraRight ?? Infinity;
      const valueLeft = Math.max(...anchors.filter(other => other.column === item.column).map(other => other.anchor!.x + other.anchor!.width)) + 2;
      const spanningAddress = table === 2 && item.row === 8 && item.column === 1;
      const values = region.filter(piece => piece.x >= valueLeft && piece.x < (spanningAddress ? Infinity : right) && piece.y <= upper && piece.y > lower)
        .sort((a,b) => Math.abs(a.y-b.y) > 2 ? b.y-a.y : a.x-b.x);
      const location = { kind: 'PDF_LINE' as const, page: pdf[0]!.location.page, table, row: item.row, column: item.column, x: anchor.x, y: anchor.y };
      cells.push({ text: item.label, location });
      const joined = values.map(piece => piece.text).join(' ');
      const text = table === 3 && item.row === 3 ? joined.replace(/\s+/g, '') : joined;
      cells.push({ text, location: { ...location, column: item.column+1, x: values[0]?.x ?? anchor.x, y: values[0]?.y ?? anchor.y, pieces: values } });
    }
    return cells;
  };
  const students = build(s!, c!, [...student, [1,1,'T.C. KİMLİK NO/ UYRUĞU',''], [4,3,'E-POSTA ADRESİ /TELEFON NO',''], [5,3,'SAĞLIK YARDIM STATÜSÜ (*)','']], 1);
  const companies = build(c!, e!, [...company, [1,3,'Yurtdışı Stajımı? (E/H)',''], [5,3,'Hafta Sonu Çalışılıyor mu? (E / H)',''], [7,3,'Ücret Alıyor mu?','']], 2);
  const employers = build(e!, approval!, employer, 3, 'İmza / Kaşe');
  return students.length && companies.length && employers.length ? [students, companies, employers] : [];
}
/** Accept only a complete known label/coordinate signature, never table number alone. */
export function canonicalEk16(segments: ExtractionSegment[]) {
  const tables = new Map<number, Cell[]>();
  for (const s of segments) if(s.location.kind === 'DOCX_CELL' && s.location.table !== undefined) tables.set(s.location.table,[...(tables.get(s.location.table) ?? []),s]);
  if (!tables.size) for (const [index, cells] of pdfTables(segments).entries()) tables.set(index+1, cells);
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
  return { fields: output, visualChecks: s[0]?.location.kind === 'PDF_LINE' ? pdfApprovalChecks(segments) : visualChecks(e, [...tables.values()]) };
}

type Observed = 'EMPTY' | 'CONTENT_PRESENT';
function pdfApprovalChecks(segments: ExtractionSegment[]): Record<string, Observed> {
  const pieces = segments.flatMap(segment => segment.location.pieces ?? []).map(piece => ({ ...piece, text: pdfText(piece.text) }));
  const student = pieces.find(piece => key(piece.text) === key('ÖĞRENCİNİN ONAYI'));
  const advisor = pieces.find(piece => key(piece.text) === key('STAJ DANIŞMANI ONAYI'));
  const notes = pieces.find(piece => key(piece.text) === key('ÖNEMLİ NOT'));
  if (!student || !advisor || !notes || Math.abs(student.y-advisor.y)>5 || advisor.x<=student.x || notes.y>=student.y) return {};
  const separator = (student.x + advisor.x) / 2;
  const dates = pieces.filter(piece => piece.y < student.y && piece.y > notes.y && /^Tarih\s*:\s*\d{1,2}[./]\d{1,2}[./]\d{4}$/iu.test(piece.text.trim()));
  const result: Record<string, Observed> = {};
  if (dates.some(piece => piece.x < separator)) result.studentApprovalEmpty = 'CONTENT_PRESENT';
  if (dates.some(piece => piece.x > separator)) result.advisorApprovalEmpty = 'CONTENT_PRESENT';
  return result;
}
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
