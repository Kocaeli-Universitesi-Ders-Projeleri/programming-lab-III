import {spawnSync} from 'node:child_process';
import {existsSync,mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {PDFDocument} from 'pdf-lib';
const root=fileURLToPath(new URL('../',import.meta.url));
const browser=['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
if(!browser)throw Error('Chrome/Edge bulunamadı; HTML sunumunu tarayıcıda PDF/Yazdır ile dışa aktarın.');
const url=pathToFileURL(path.join(root,'docs/final-presentation.html')).href;
for(const mode of ['pdf','preview']){
 const profile=mkdtempSync(path.join(tmpdir(),'kou-final-render-'));
 try{
  const output=path.join(root,mode==='pdf'?'docs/final-presentation.pdf':'docs/audit-evidence/final-presentation-preview.png');
  const args=['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-sync','--disable-extensions','--no-pdf-header-footer','--virtual-time-budget=2000','--window-size=1280,900','--user-data-dir='+profile,
   (mode==='pdf'?'--print-to-pdf=':'--screenshot=')+output,url];
  const result=spawnSync(browser,args,{windowsHide:true,timeout:60000,encoding:'utf8',maxBuffer:1024*1024});
  if(result.status!==0||!existsSync(output))throw Error(mode+' çıktısı oluşturulamadı.');
 }finally{
  const relative=path.relative(tmpdir(),profile);
  if(relative.startsWith('kou-final-render-')&&!relative.includes(path.sep))try{rmSync(profile,{recursive:true,force:true});}catch{/* Browser may still be releasing scratch files. */}
 }
}
const pdf=await PDFDocument.load(readFileSync(path.join(root,'docs/final-presentation.pdf')));
if(pdf.getPageCount()!==12)throw Error('Sunum 12 sayfa olmalı; baskı düzenini inceleyin.');
console.log(JSON.stringify({pdfPages:pdf.getPageCount(),pageSizes:pdf.getPages().map(p=>({width:p.getWidth(),height:p.getHeight()})),previewCreated:true}));
