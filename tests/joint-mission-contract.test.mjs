import test from 'node:test';
import assert from 'node:assert/strict';
import {JOINT_MISSION as m,reviewJointMission as review} from '../assets/modules/training/joint-mission-contract.mjs';
import {getPurpleLab} from '../assets/modules/training/purple-team-catalog.js';
const complete=()=>Object.fromEntries(m.stages.map(s=>[s.id,true]));
test('JM-001 reuses existing identity lab and case, with only public URLs',()=>{
 assert.equal(getPurpleLab(m.labId).caseId,m.caseId);
 assert.equal(m.rubric.reduce((sum,r)=>sum+r.max,0),100);
 assert.equal(new Set(m.stages.map(s=>s.id)).size,6);
 for(const stage of m.stages.filter(s=>s.href)){
  const url=new URL(stage.href);
  assert.equal(url.origin,stage.site==='blackbox'?'https://blackboxlab.dev':'https://www.cybertracelab.dev');
  assert.ok([...url.searchParams.keys()].every(k=>['lab','case'].includes(k)));
 }
});
test('75 passes only with all sequential essential steps, never as a verified award',()=>{
 const marks={tools:25,evidence:20,analysis:20,report:10};
 const r=review(marks,complete());assert.equal(r.total,75);assert.equal(r.passed,true);assert.equal(r.verified,false);assert.equal(r.credentialEligible,false);
 assert.equal(review({...marks,report:9},complete()).passed,false);
 const gap={...complete(),terminal:false};
 const partial=review({tools:30,evidence:25,analysis:25,report:20},gap);
 assert.equal(partial.passed,false);assert.equal(partial.done,1);assert.equal(partial.next,'terminal');
});
test('missing stages remain incomplete and malformed input fails closed',()=>{
 assert.equal(review({},{}).next,'brief');
 for(const value of [-1,31,1.5,'30',Infinity,NaN]) assert.throws(()=>review({tools:value},{}));
 assert.throws(()=>review({xp:100},{}));assert.throws(()=>review({},{terminal:'true'}));
 assert.throws(()=>review({},{uid:true}));assert.throws(()=>review(JSON.parse('{"__proto__":1}'),{}));
 const input=complete(), before=JSON.stringify(input);review({},input);assert.equal(JSON.stringify(input),before);
});
