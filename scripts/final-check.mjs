import {spawnSync} from 'node:child_process';
import {readFileSync,writeFileSync,existsSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {tmpdir} from 'node:os';
const root=fileURLToPath(new URL('../',import.meta.url));
const scratch=mkdtempSync(path.join(tmpdir(),'kou-final-check-'));
const evidencePath=path.join(root,'docs/audit-evidence/final-stage-7.json');
const env={...process.env,NODE_ENV:'test',LIVE_AUTH_TEST:'0',MONGODB_URI:'',GOOGLE_FORM_BRIDGE_URL:'',GOOGLE_FORM_BRIDGE_TOKEN:'',JWT_SECRET:'isolated-final-check-secret-2026-not-for-production',PRIVATE_STORAGE_DIR:path.join(scratch,'documents'),ALLOW_TEST_APPROVALS:'false'};
const expected={
 'ek-16.docx':'0b74fb0940586a564418c76805e58b09cd8574e1774d775a1be527a0202004d6',
 'ek-17.xlsx':'9644e5f9fe58c7e59927b5a47ac155ee71423500fa05dafe365297eb6aae1ed1'
};
function hashes(){return Object.fromEntries(Object.keys(expected).map(file=>[file,existsSync(path.join(root,file))?createHash('sha256').update(readFileSync(path.join(root,file))).digest('hex'):null]));}
const plans=[
 ['shared-build','.', ['node_modules/typescript/bin/tsc','-p','packages/shared/tsconfig.json']],
 ['server-build','.', ['node_modules/typescript/bin/tsc','-p','apps/server/tsconfig.json']],
 ['server-isolated-tests','apps/server',['node_modules/vitest/vitest.mjs','run','--exclude','**/*.live.test.ts','--maxWorkers=2']],
 ['client-isolated-tests','apps/client',['node_modules/vitest/vitest.mjs','run','--maxWorkers=1']],
 ['client-types','.', ['node_modules/typescript/bin/tsc','--noEmit','-p','apps/client/tsconfig.json']],
 ['client-build','apps/client',['node_modules/vite/bin/vite.js','build']],
 ['production-smoke','.', ['scripts/production-smoke.mjs']],
 ['source-secret-scan','.', ['scripts/security-scan.mjs']]
];
const evidence={startedAt:new Date().toISOString(),finishedAt:null,status:'RUNNING',node:process.version,
 liveAtlasTested:false,liveGoogleSubmitted:false,browserEndToEndTested:false,
 templateHashesBefore:hashes(),templateHashesAfter:null,
 steps:plans.map(([name,cwd,args])=>({name,cwd,command:['node',...args],status:'NOT_RUN',exitCode:null,durationMs:null,outputSummary:''}))};
function save(){mkdirSync(path.dirname(evidencePath),{recursive:true});writeFileSync(evidencePath,JSON.stringify(evidence,null,2)+'\n');}
try{
 if(Object.entries(expected).some(([file,hash])=>evidence.templateHashesBefore[file]!==hash))throw new Error('Orijinal şablon hash kontrolü geçmedi.');
 for(let i=0;i<plans.length;i++){
  const [name,cwd,args]=plans[i],step=evidence.steps[i],started=Date.now();
  console.log('['+(i+1)+'/'+plans.length+'] '+name);
  const childEnv=name==='production-smoke'?{...env,MONGODB_URI:'mongodb+srv://synthetic:synthetic@invalid.example/kou_smoke'}:name==='client-build'?{...env,NODE_ENV:'production'}:env;
  const result=spawnSync(process.execPath,[path.join(root,args[0]),...args.slice(1)],{cwd:path.join(root,cwd),env:childEnv,encoding:'utf8',timeout:240000,maxBuffer:32*1024*1024});
  const output=((result.stdout??'')+'\n'+(result.stderr??'')).replace(/\u001b\[[0-9;]*m/g,'').trim();
  step.exitCode=result.status??1;step.status=step.exitCode===0?'PASS':'FAIL';step.durationMs=Date.now()-started;
  step.outputSummary=output.split(/\r?\n/).slice(-16).join('\n');
  console.log(step.outputSummary);
  if(name.endsWith('tests')){
   const testsLine=output.split(/\r?\n/).find(line=>/^\s*Tests\s/.test(line))??'';
   step.tests={passed:Number(/(\d+) passed/.exec(testsLine)?.[1]??0),failed:Number(/(\d+) failed/.exec(testsLine)?.[1]??0),skipped:Number(/(\d+) skipped/.exec(testsLine)?.[1]??0)};
  }
  save();if(step.status==='FAIL')throw new Error(name+' başarısız; sonraki kontroller çalıştırılmadı.');
 }
 evidence.status='PASS';
}catch(error){evidence.status='FAIL';console.error(error instanceof Error?error.message:'Kontrol tamamlanamadı.');process.exitCode=1;}
finally{
 evidence.templateHashesAfter=hashes();
 if(Object.entries(expected).some(([file,hash])=>evidence.templateHashesAfter[file]!==hash)){evidence.status='FAIL';process.exitCode=1;}
 evidence.finishedAt=new Date().toISOString();save();
 const relative=path.relative(tmpdir(),scratch);
 if(relative.startsWith('kou-final-check-')&&!relative.includes(path.sep))rmSync(scratch,{recursive:true,force:true});
 console.log('Final kontrol: '+evidence.status+' | docs/audit-evidence/final-stage-7.json');
}
