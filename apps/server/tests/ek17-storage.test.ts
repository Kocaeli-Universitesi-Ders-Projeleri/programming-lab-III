import {afterAll,beforeAll,expect,it,vi} from 'vitest';
import {readFile,rm,readdir,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
vi.mock('../src/services/privateStorage.js',async()=>{
 const {tmpdir}=await import('node:os'),{join}=await import('node:path'),{randomUUID}=await import('node:crypto');
 return {storageRoot:join(tmpdir(),'kou-ek17-isolated-'+randomUUID())};
});
import {storageRoot} from '../src/services/privateStorage.js';
import {ek17OutputRoot,saveEk17Output} from '../src/services/ek17Storage.js';
beforeAll(()=>mkdir(ek17OutputRoot,{recursive:true}));
afterAll(async()=>{
 const relative=path.relative(tmpdir(),storageRoot);
 if(relative.startsWith('kou-ek17-isolated-')&&!relative.includes(path.sep))await rm(storageRoot,{recursive:true,force:true});
});
it('stores each output separately inside private storage without overwriting earlier files',async()=>{
 const first=await saveEk17Output(Buffer.from('synthetic-a'),'xlsx'),second=await saveEk17Output(Buffer.from('synthetic-b'),'xlsx');
 expect(first).not.toBe(second);expect(path.relative(storageRoot,ek17OutputRoot)).toBe('ek17-exports');
 expect(await readFile(path.join(ek17OutputRoot,first),'utf8')).toBe('synthetic-a');
 expect(await readFile(path.join(ek17OutputRoot,second),'utf8')).toBe('synthetic-b');expect(await readdir(ek17OutputRoot)).toHaveLength(2);
});
it('rejects unsupported extensions and empty output without writing',async()=>{
 const before=(await readdir(ek17OutputRoot)).length;
 await expect(saveEk17Output(Buffer.from('synthetic'),'../xlsx' as any)).rejects.toThrow();
 await expect(saveEk17Output(Buffer.alloc(0),'zip')).rejects.toThrow();
 expect(await readdir(ek17OutputRoot)).toHaveLength(before);
});
