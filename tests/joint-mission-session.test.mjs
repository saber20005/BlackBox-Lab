import test from 'node:test';
import assert from 'node:assert/strict';
import {createJointMissionSession} from '../assets/modules/training/joint-mission-session.mjs';
const ids=['E01','E02','E03','E04','E05','E06','E07'];
test('mission tools derive marks from actual local engines and block skipping',()=>{
 const s=createJointMissionSession();assert.throws(()=>s.terminalCommand('pwd'));s.acceptBrief();
 assert.throws(()=>s.containmentCommand('revoke employee'));assert.equal(s.terminalCommand('pwd; ls').completed,0);
 for(const cmd of ['pwd','ls','cd lab','cat README.txt','grep FAILED logs/auth.log'])s.terminalCommand(cmd);
 assert.equal(s.snapshot().total,10);assert.equal(s.snapshot().next,'containment');
 for(const cmd of ['check old-employee','revoke employee','check old-employee','check other-user'])s.containmentCommand(cmd);
 assert.equal(s.snapshot().total,30);assert.equal(s.snapshot().next,'evidence');
 assert.equal(s.submitEvidence(ids,[...ids].reverse(),'suspected').review.next,'evidence');
 assert.equal(s.submitEvidence(ids,ids,'suspected').review.total,80);assert.equal(s.snapshot().next,'report');
 const fields=Object.fromEntries(['scope','evidence','analysis','response'].map(k=>[k,'A synthetic training report section.']));
 assert.throws(()=>s.submitReport({},{}));
 assert.equal(s.submitReport(fields,{scope:true,evidence:false,analysis:true,response:false}).passed,false);
 const result=s.submitReport(fields,{scope:true,evidence:true,analysis:true,response:true});
 assert.equal(result.total,100);assert.equal(result.passed,true);assert.equal(result.verified,false);assert.equal(result.credentialEligible,false);
 assert.equal(createJointMissionSession().snapshot().total,0);
});
test('mandatory tasks and 75 percent threshold are independent; optional work can affect outcome',()=>{
 function prepared(){
  const s=createJointMissionSession();s.acceptBrief();
  for(const cmd of ['cd lab','cat README.txt','grep FAILED logs/auth.log'])s.terminalCommand(cmd);
  assert.equal(s.snapshot().total,6);
  for(const cmd of ['check old-employee','revoke employee','check old-employee','check other-user'])s.containmentCommand(cmd);
  const core=['E02','E04','E06','E07'];
  assert.equal(s.submitEvidence(core,core,'suspected').review.next,'report');
  return s;
 }
 const fields=Object.fromEntries(['scope','evidence','analysis','response'].map(k=>[k,'A synthetic training report section.']));
 const fail=prepared().submitReport(fields,{scope:true,evidence:false,analysis:false,response:true});
 assert.equal(fail.done,6);assert.equal(fail.total,72);assert.equal(fail.passed,false);
 const pass=prepared().submitReport(fields,{scope:true,evidence:true,analysis:false,response:true});
 assert.equal(pass.total,77);assert.equal(pass.passed,true);assert.equal(pass.verified,false);
});
test('mission terminal hints recover from arbitrary virtual directories',()=>{
 const s=createJointMissionSession();s.acceptBrief();
 let result=s.terminalCommand('cd /');
 for(const id of ['pwd','ls','cd','cat','grep']){
  assert.equal(result.nextTask[0],id);
  result=s.terminalCommand(result.nextTask[2]);
  if(id!=='grep') result=s.terminalCommand('cd /');
 }
 assert.equal(result.completed,5);
 assert.equal(result.nextTask,null);
 assert.equal(result.review.next,'containment');
 assert.equal(result.review.total,10);
});
