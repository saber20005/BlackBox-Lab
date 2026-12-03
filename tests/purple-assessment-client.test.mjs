import test from 'node:test';
import assert from 'node:assert/strict';
import {purpleConfigured,parsePurpleSession,parsePurpleResult,parsePurpleReceipt,connectPurpleAssessment} from '../assets/modules/training/purple-assessment-client.js';
const id='PT-002-defensive',now=1800000000000;
const session={sessionId:'00000000-0000-4000-8000-000000000001',expiresAtMs:now+900000,challenge:{assessmentId:id,version:1,scenario:'A synthetic test fixture for the independent evaluation.',tasks:['alpha','beta','gamma'].map(id=>({id,prompt:'Enter the fixture value for '+id})),maxScore:30}};
const result={assessmentId:id,score:20,bestScore:30,maxScore:30,earnedVerifiedPoints:0,verifiedByServer:true,credentialEligible:false};
test('verified assessment stays off unless explicitly enabled independently of old grading',async()=>{
 assert.equal(purpleConfigured(),false);
 await assert.rejects(connectPurpleAssessment(),/disabled/);
 const config={enabled:true,purpleAssessment:{enabled:true},grading:{enabled:false,appCheckSiteKey:'public-test'},firebase:{projectId:'black-box-lab'}};
 assert.equal(purpleConfigured(config),true);
 assert.equal(purpleConfigured({...config,firebase:{projectId:'other'}}),false);
});
test('client validates exact assessment response identity, expiry, bounds and no extra answer fields',()=>{
 assert.deepEqual(parsePurpleSession(session,id,now),session);
 assert.throws(()=>parsePurpleSession(session,'PT-001-defensive',now));
 assert.throws(()=>parsePurpleSession(session,id,session.expiresAtMs));
 assert.throws(()=>parsePurpleSession({...session,expiresAtMs:now+99999999},id,now));
 assert.throws(()=>parsePurpleSession({...session,challenge:{...session.challenge,answers:{}}},id,now));
 assert.throws(()=>parsePurpleSession({...session,challenge:{...session.challenge,tasks:[session.challenge.tasks[0],session.challenge.tasks[0],session.challenge.tasks[2]]}},id,now));
});
test('only bounded server-confirmed scores can be rendered; never credential eligibility',()=>{
 assert.deepEqual(parsePurpleResult(result,id),result);
 for(const patch of [{verifiedByServer:false},{credentialEligible:true},{score:31},{score:5},{bestScore:10},{earnedVerifiedPoints:30},{assessmentId:'PT-001-defensive'},{extra:true}]){
  assert.throws(()=>parsePurpleResult({...result,...patch},id));
 }
});

test('canonical receipt is strictly validated and exposes only best score, not a claimed attempt',()=>{
 const first={toMillis:()=>now},updated={toMillis:()=>now+1000};
 const receipt={schemaVersion:1,source:'server-grading',assessmentId:id,bestScore:20,maxScore:30,rubricVersion:1,firstVerifiedAt:first,updatedAt:updated};
 assert.deepEqual(parsePurpleReceipt(receipt,id),{assessmentId:id,bestScore:20,maxScore:30});
 for(const patch of [{source:'client'},{assessmentId:'PT-001-defensive'},{bestScore:21},{rubricVersion:0},{updatedAt:{toMillis:()=>now-1}},{extra:true}]){
  assert.throws(()=>parsePurpleReceipt({...receipt,...patch},id));
 }
});
