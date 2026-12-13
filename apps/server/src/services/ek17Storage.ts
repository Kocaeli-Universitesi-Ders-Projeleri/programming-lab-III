import {mkdir,lstat,realpath,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {storageRoot} from './privateStorage.js';
export const ek17OutputRoot=path.join(storageRoot,'ek17-exports');
export async function saveEk17Output(bytes:Buffer,extension:'xlsx'|'zip',includesTest=false) {
  if(!['xlsx','zip'].includes(extension)||!bytes.length||bytes.length>20*1024*1024)throw new Error('Geçersiz Ek-17 çıktısı.');
  const normalize=(p:string)=>process.platform==='win32'?p.toLowerCase():p;
  for(const directory of [storageRoot,ek17OutputRoot]){
    await mkdir(directory,{recursive:true,mode:0o700});
    const stat=await lstat(directory),canonical=await realpath(directory);
    if(!stat.isDirectory()||stat.isSymbolicLink()||normalize(canonical)!==normalize(directory))throw new Error('Çıktı dizini güvenli değil.');
  }
  const name=(includesTest?'ek17-test-':'ek17-')+randomUUID()+'.'+extension;
  await writeFile(path.join(ek17OutputRoot,name),bytes,{flag:'wx',mode:0o600});
  return name;
}
