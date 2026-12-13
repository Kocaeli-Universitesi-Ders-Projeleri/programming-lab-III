import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import JSZip from 'jszip';
import {XMLParser,XMLBuilder} from 'fast-xml-parser';
import sharp from 'sharp';
import {todayInTurkey,countInternshipDays} from '../packages/shared/dist/index.js';
import {ValidationEngine} from '../apps/server/dist/validators/ValidationEngine.js';
import {loadValidationOptions} from '../apps/server/dist/config/validation.js';
import {DocxExtractor} from '../apps/server/dist/services/extraction/extractors.js';
import {renderEk17} from '../apps/server/dist/services/ek17Workbook.js';
const dir=new URL('../docs/demo/',import.meta.url);await mkdir(dir,{recursive:true});
const data={name:'Sentetik Öğrenci',studentNumber:'TEST2027001',identityNumber:'10000000146',nationality:'TR',department:'Yazılım Mühendisliği',birthDate:'2003-01-15',academicYear:'2026-2027',semester:'Yaz',previousInternshipDays:0,email:'sentetik.final@example.test',phone:'+905550000001',address:'Örnek Mahallesi Test Sokak No:1 D:1 İzmit Kocaeli',healthStatus:1,
 neighborhood:'Örnek Mahallesi',street:'Test Sokak',buildingNumber:'1',apartmentNumber:'1',district:'İzmit',city:'Kocaeli',
 startDate:'2027-07-01',endDate:'2027-07-30',submissionDate:todayInTurkey(),workingDays:[1,2,3,4,5],declaredDays:0,
 companyName:'Sentetik İşletme',abroad:false,serviceArea:'Yazılım',companyPhone:'+905550000002',fax:'',companyEmail:'company@example.test',website:'',employeeCount:20,engineerCount:5,engineerDepartments:'',paid:false,companyAddress:'Örnek Mahallesi Test Sokak No:2 İzmit Kocaeli',
 companyNeighborhood:'Örnek Mahallesi',companyStreet:'Test Sokak',companyBuildingNumber:'2',companyApartmentNumber:'Müstakil',companyDistrict:'İzmit',companyCity:'Kocaeli',
 employerName:'Sentetik Yetkili',employerTitle:'Mühendis',employerEmail:'employer@example.test',employerPhone:'+905550000003'};
const count=countInternshipDays(data.startDate,data.endDate,data.workingDays);if(count.days===null)throw Error('Sentetik örneğin tatil takvimi kapsamı yok.');
data.declaredDays=count.days;
const student={name:data.name,studentNumber:data.studentNumber,identityNumber:data.identityNumber,nationality:data.nationality,department:data.department,birthDate:data.birthDate};
const options=await loadValidationOptions(),engine=new ValidationEngine(),context={application:data,student,options,policy:'FINAL',today:todayInTurkey()};
const noManual=engine.validate({...context,manualChecks:null});
const simulated=engine.validate({...context,manualChecks:{employerSignature:true,employerStamp:true,studentApprovalEmpty:true,advisorApprovalEmpty:true}});
if(!simulated.readyForApproval)throw Error('Sentetik örnek güncel FINAL kurallarını geçmiyor; güncel tarihe göre örneği inceleyin.');
const templateUrl=new URL('../ek-16.docx',import.meta.url),original=await readFile(templateUrl);
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
if(hash(original)!=='0b74fb0940586a564418c76805e58b09cd8574e1774d775a1be527a0202004d6')throw Error('Ek-16 şablonu değişmiş.');
const zip=await JSZip.loadAsync(original),xml=await zip.file('word/document.xml').async('string');
const settings={preserveOrder:true,ignoreAttributes:false,parseTagValue:false,parseAttributeValue:false,trimValues:false};
const tree=new XMLParser(settings).parse(xml),tables=[];
function visit(nodes){for(const n of nodes)for(const [key,value] of Object.entries(n))if(key==='w:tbl')tables.push(value);else if(Array.isArray(value))visit(value);}
visit(tree);
const date=value=>value.split('-').reverse().join('.');
const cells=[
[0,0,1,data.identityNumber+' / '+data.nationality],[0,0,3,data.department],[0,1,1,data.name],[0,1,3,'0'],[0,2,1,date(data.birthDate)],[0,2,3,data.academicYear],[0,3,1,data.studentNumber],[0,3,3,data.email+'\n'+data.phone],[0,4,1,data.address],[0,4,3,'1-☑ 2-☐ 3-☐ 4-☐ 5-☐ 6-☐'],
[1,0,1,data.companyName],[1,0,3,'H'],[1,1,1,data.serviceArea],[1,1,3,date(data.startDate)],[1,2,1,data.companyPhone],[1,2,3,date(data.endDate)],[1,3,1,''],[1,3,3,String(data.declaredDays)],[1,4,1,data.companyEmail],[1,4,3,'H'],[1,5,1,''],[1,5,3,String(data.employeeCount)],[1,6,1,String(data.engineerCount)],[1,6,3,'H'],[1,7,1,data.companyAddress],
[2,0,1,data.employerName],[2,1,1,data.employerTitle],[2,2,1,data.employerEmail],[2,3,1,data.employerPhone]
];
for(const [t,r,c,text]of cells){
 const cell=tables[t].filter(n=>n['w:tr'])[r]['w:tr'].filter(n=>n['w:tc'])[c];
 cell['w:tc']=[...cell['w:tc'].filter(n=>n['w:tcPr']),{'w:p':[{'w:r':[{'w:t':[{'#text':text}],':@':{'@_xml:space':'preserve'}}]}]}];
}
zip.file('word/document.xml',new XMLBuilder(settings).build(tree),{createFolders:false});
const filled=await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'});
const extraction=await new DocxExtractor().extract(filled);
if(extraction.extractedFields.find(f=>f.fieldName==='name')?.normalizedValue!==data.name)throw Error('Sentetik DOCX ad eşlemesi geçmedi.');
if(extraction.extractedFields.find(f=>f.fieldName==='declaredDays')?.normalizedValue!==String(data.declaredDays))throw Error('Sentetik DOCX gün eşlemesi geçmedi.');
const columns=['name','identityNumber','nationality','studentNumber','birthDate','address','department','academicYear','previousInternshipDays','email','phone','healthStatus'];
const quote=value=>'"'+String(value).replaceAll('"','""')+'"';
await writeFile(new URL('reference-synthetic.csv',dir),'\uFEFF'+[columns,columns.map(c=>data[c])].map(r=>r.map(quote).join(',')).join('\r\n')+'\r\n');
await writeFile(new URL('application-synthetic.json',dir),JSON.stringify(data,null,2)+'\n');
await writeFile(new URL('ek16-synthetic.docx',dir),filled);
const png=await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="320"><rect width="100%" height="100%" fill="white"/><g font-family="Arial" font-size="40" fill="black"><text x="40" y="70">Ad soyad: Sentetik Öğrenci</text><text x="40" y="150">E-posta: sentetik.final@example.test</text><text x="40" y="230">Telefon: +905550000001</text></g></svg>')).png().toBuffer();
await writeFile(new URL('ocr-synthetic.png',dir),png);
const ek17=await readFile(new URL('../ek-17.xlsx',import.meta.url));
await writeFile(new URL('ek17-synthetic.xlsx',dir),await renderEk17(ek17,[{id:'synthetic',data,calculatedDays:data.declaredDays,givenName:'Sentetik',familyName:'Öğrenci'}]));
const checks={synthetic:true,generatedAt:new Date().toISOString(),submissionDate:data.submissionDate,days:data.declaredDays,externalWrites:false,
 validationReadyWithoutManualChecks:noManual.readyForApproval,manualPending:noManual.pending.length,
 validationReadyWithSimulatedManualChecks:simulated.readyForApproval,
 actualSignatureOrStampVerified:false,actualCompletedApplicationExported:false,templateVerified:extraction.templateVerified,
 extractionStatus:extraction.status,templateUnchanged:hash(await readFile(templateUrl))===hash(original),
 note:'Ek-17 örneği doğrudan sentetik veriden üretilmiştir; gerçek COMPLETED endpoint akışı veya imza/kaşe onayı değildir.'};
await writeFile(new URL('fixture-check.json',dir),JSON.stringify(checks,null,2)+'\n');
console.log(JSON.stringify({synthetic:true,days:data.declaredDays,manualPending:noManual.pending.length,originalUnchanged:checks.templateUnchanged,output:fileURLToPath(dir)}));
