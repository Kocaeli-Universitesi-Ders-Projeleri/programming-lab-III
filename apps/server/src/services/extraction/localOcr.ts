import {createRequire} from 'node:module';
import {mkdtemp,copyFile,rm} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import sharp from 'sharp';
import type {Worker} from 'tesseract.js';
import type {ExtractionSegment} from '@kou/shared';
const require=createRequire(import.meta.url);
export const OCR_MAX_PAGES=3;
export function segmentsFromTsv(tsv:string,page:number):ExtractionSegment[]{
 if(tsv.length>2000000)throw new Error('OCR_TEXT_LIMIT');
 const groups=new Map<string,{text:string;x:number;y:number;width:number;height:number;confidence:number}[]>();
 const lines=tsv.split(/\r?\n/);if(lines.length>20000)throw new Error('OCR_TEXT_LIMIT');
 for(const line of lines.slice(1)){
  const c=line.split('\t');if(c[0]!=='5'||!c[11]?.trim())continue;
  const [x,y,width,height,score]=c.slice(6,11).map(Number);
  if(![x,y,width,height].every(n=>Number.isFinite(n)&&n>=0&&n<=16000000))throw new Error('OCR_COORDINATES');
  const confidence=Number.isFinite(score)&&score>=0&&score<=100?score:0;
  const key=c.slice(1,5).join(':'),words=groups.get(key)??[];
  words.push({text:c.slice(11).join('\t').trim(),x,y,width,height,confidence});groups.set(key,words);
 }
 return [...groups.values()].map(words=>{
  words.sort((a,b)=>a.x-b.x);
  const text=words.map((w,i)=>i>0&&w.x-(words[i-1]!.x+words[i-1]!.width)>Math.max(12,w.height*1.5)?'\t'+w.text:(i?' ':'')+w.text).join('');
  return {text,confidence:Math.min(...words.map(w=>w.confidence)),location:{kind:'OCR_LINE',page,x:words[0]!.x,y:words[0]!.y,pieces:words.map(({confidence,...w})=>w)}} as ExtractionSegment;
 });
}
export class LocalOcr{
 #worker?:Worker;
 #modelDir?:string;
 #closed=false;
 #deadline?:number;
 async recognize(bytes:Buffer,page=1):Promise<ExtractionSegment[]>{
  this.#deadline??=Date.now()+60000;
  const remaining=this.#deadline-Date.now();
  if(remaining<=0)throw new Error('OCR_TIMEOUT');
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{
   return await Promise.race([
    this.recognizePage(bytes,page),
    new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error('OCR_TIMEOUT')),remaining);}),
   ]);
  }catch(error){
   if(error instanceof Error&&error.message==='OCR_TIMEOUT')await this.close();
   throw error;
  }finally{if(timer)clearTimeout(timer);}
 }
 private async recognizePage(bytes:Buffer,page:number):Promise<ExtractionSegment[]>{
  const prepared=await sharp(bytes,{limitInputPixels:16000000,failOn:'warning'}).rotate().flatten({background:'#fff'}).resize({width:2400,height:3200,fit:'inside',withoutEnlargement:true}).grayscale().normalise().sharpen().png().toBuffer();
  const stats=await sharp(prepared).stats();
  if(stats.channels.every(c=>c.stdev<1))return [];
  if(this.#closed)throw new Error('OCR_CLOSED');
  if(!this.#worker){
   // Tesseract 7 initializes object-form language data incorrectly; use code names and local gzip files.
   this.#modelDir=await mkdtemp(path.join(tmpdir(),'kou-ocr-models-'));
   for(const code of ['tur','eng']){
    const source=require.resolve('@tesseract.js-data/'+code+'/4.0.0_best_int/'+code+'.traineddata.gz');
    await copyFile(source,path.join(this.#modelDir,code+'.traineddata.gz'));
   }
   const {createWorker,OEM}=await import('tesseract.js');
   const worker=await createWorker('tur+eng',OEM.LSTM_ONLY,{langPath:this.#modelDir,gzip:true,cacheMethod:'none',logger:()=>{},errorHandler:()=>{}});
   if(this.#closed){await worker.terminate();throw new Error('OCR_CLOSED');}
   this.#worker=worker;
   await this.#worker.setParameters({preserve_interword_spaces:'1'});
  }
  const {data}=await this.#worker.recognize(prepared,{}, {text:true,tsv:true});
  if(!data.tsv)throw new Error('OCR_OUTPUT_UNAVAILABLE');
  return segmentsFromTsv(data.tsv,page);
 }
 async close(){
  this.#closed=true;
  try{await this.#worker?.terminate();}finally{
   this.#worker=undefined;
   if(this.#modelDir){
    const relative=path.relative(tmpdir(),this.#modelDir);
    if(relative.startsWith('kou-ocr-models-')&&!relative.includes(path.sep))await rm(this.#modelDir,{recursive:true,force:true});
    this.#modelDir=undefined;
   }
  }
 }
}
