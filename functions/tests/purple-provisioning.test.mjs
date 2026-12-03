import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {PURPLE_ASSESSMENTS} from '../purple-assessment-service.js';
const root=fileURLToPath(new URL('../../',import.meta.url));
const script=join(root,'functions/scripts/provision-purple-assessments.mjs');
const fixtures=PURPLE_ASSESSMENTS.map(assessmentId=>{
 const meta={schemaVersion:1,assessmentId,version:1,enabled:false,reviewed:false};
 return {catalog:{...meta,scenario:'Synthetic unit test scenario for path validation only.',tasks:['alpha','beta','gamma'].map(id=>({id,prompt:'Synthetic question '+id}))},rubric:{...meta,answers:{alpha:['one'],beta:['two'],gamma:['three']}}};
});
const run=path=>spawnSync(process.execPath,[script,path,'--validate-only'],{encoding:'utf8',cwd:root});
test('provisioning rejects repository files including dot-dot prefixed directories, and accepts external dry run',async()=>{
 const outside=await mkdtemp(join(tmpdir(),'purple-provision-'));
 const inside=await mkdtemp(join(root,'..purple-provision-'));
 try{
  const a=join(outside,'fixture.json'),b=join(inside,'fixture.json');
  await Promise.all([writeFile(a,JSON.stringify(fixtures)),writeFile(b,JSON.stringify(fixtures))]);
  const bad=run(b);assert.notEqual(bad.status,0);assert.match(bad.stderr,/outside the repository/);
  const good=run(a);assert.equal(good.status,0,good.stderr);assert.match(good.stdout,/no Firebase connection or write/);
  const malformed=join(outside,'bad.json');await writeFile(malformed,'{"PRIVATE_TEST_MARKER":"synthetic",');
  const invalid=run(malformed);assert.notEqual(invalid.status,0);assert.match(invalid.stderr,/Invalid private assessment JSON/);assert.doesNotMatch(invalid.stderr,/PRIVATE_TEST_MARKER/);
 }finally{await Promise.all([rm(outside,{recursive:true,force:true}),rm(inside,{recursive:true,force:true})]);}
});
