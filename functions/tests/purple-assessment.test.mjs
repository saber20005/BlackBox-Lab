import test from 'node:test';
import assert from 'node:assert/strict';
import {beginPurpleAssessment,submitPurpleAssessment,purpleAssessmentBundle,gradePurpleResponses,PURPLE_TTL_MS} from '../purple-assessment-service.js';

const id='PT-001-practical',uid='test-owner',start=1800000000000;
const catalog={schemaVersion:1,assessmentId:id,version:1,enabled:true,reviewed:true,scenario:'Synthetic test fixture, not a live examination scenario.',tasks:[{id:'alpha',prompt:'Enter the fixture identifier.'},{id:'beta',prompt:'Enter the fixture count.'},{id:'gamma',prompt:'Enter the fixture status.'}]};
const rubric={schemaVersion:1,assessmentId:id,version:1,enabled:true,reviewed:true,answers:{alpha:['fixture-a'],beta:['3'],gamma:['blocked']}};
const cat='purpleAssessmentCatalog/'+id,rub='purpleAssessmentRubrics/'+id,receipt='blackboxUsers/'+uid+'/verifiedPurpleAssessments/'+id;
const responses=(n=3)=>catalog.tasks.map((t,i)=>({taskId:t.id,answer:i<n?rubric.answers[t.id][0]:'incorrect'}));
const FV={serverTimestamp:()=>({timestamp:true})};
function fixture(){
 const rows=new Map([[cat,structuredClone(catalog)],[rub,structuredClone(rubric)]]);
 let seq=0,queue=Promise.resolve();
 const db={doc:path=>path,runTransaction:fn=>{
  const pending=queue.then(async()=>{
   const draft=new Map(rows);
   const tx={get:async p=>({exists:draft.has(p),data:()=>structuredClone(draft.get(p))}),set:(p,v)=>draft.set(p,structuredClone(v)),create:(p,v)=>{if(draft.has(p))throw Error('exists');draft.set(p,structuredClone(v));},update:(p,v)=>{if(!draft.has(p))throw Error('absent');draft.set(p,{...draft.get(p),...structuredClone(v)});}};
   const result=await fn(tx);rows.clear();for(const [k,v] of draft)rows.set(k,v);return result;
  });queue=pending.catch(()=>{});return pending;
 }};
 return {rows,db,begin:(owner=uid,clock=start)=>beginPurpleAssessment(db,FV,{uid:owner,assessmentId:id},()=>clock,()=>('00000000-0000-4000-8000-'+String(++seq).padStart(12,'0'))),submit:(sessionId,rs,owner=uid,clock=start)=>submitPurpleAssessment(db,FV,{uid:owner,assessmentId:id,sessionId,responses:rs},()=>clock)};
}
test('reviewed unseen assessment yields only public task fields and grades bounded complete responses',()=>{
 const b=purpleAssessmentBundle(catalog,rubric,id);
 assert.equal(gradePurpleResponses(responses(),b),30);
 assert.equal(gradePurpleResponses([{taskId:'alpha',answer:' FIXTURE-A '},{taskId:'beta',answer:'٣'},{taskId:'gamma',answer:'wrong'}],b),20);
 assert.throws(()=>gradePurpleResponses([...responses(2).slice(0,2),responses()[0]],b));
 assert.throws(()=>gradePurpleResponses(responses().map(r=>({...r,score:30})),b));
 assert.throws(()=>gradePurpleResponses([{taskId:'alpha',answer:'x'.repeat(161)},...responses().slice(1)],b));
 assert.throws(()=>purpleAssessmentBundle({...catalog,reviewed:false},rubric,id));
 assert.throws(()=>purpleAssessmentBundle(catalog,{...rubric,version:2},id));
 assert.throws(()=>purpleAssessmentBundle({...catalog,tasks:catalog.tasks.map(t=>({...t,answer:'secret'}))},rubric,id));
});
test('single use, best-score delta, account binding and replay resistance',async()=>{
 const f=fixture(),a=await f.begin();
 assert.deepEqual(Object.keys(a).sort(),['challenge','expiresAtMs','sessionId']);
 assert(!JSON.stringify(a).includes('fixture-a'));assert(!JSON.stringify(a).includes('fingerprint'));
 await assert.rejects(f.submit(a.sessionId,responses(),'different-owner'));
 const first=await f.submit(a.sessionId,responses(1));
 assert.equal(first.score,10);assert.equal(first.earnedVerifiedPoints,10);assert.equal(first.credentialEligible,false);
 await assert.rejects(f.submit(a.sessionId,responses()));
 const b=await f.begin(),c=await f.begin();
 const pair=await Promise.allSettled([f.submit(b.sessionId,responses()),f.submit(b.sessionId,responses())]);
 assert.equal(pair.filter(p=>p.status==='fulfilled').length,1);
 assert.equal(pair.find(p=>p.status==='fulfilled').value.earnedVerifiedPoints,20);
 assert.equal((await f.submit(c.sessionId,responses(2))).earnedVerifiedPoints,0);
 assert.equal(f.rows.get(receipt).bestScore,30);
 assert.equal([...f.rows.keys()].filter(k=>k.includes('/verifiedPurpleAssessments/')).length,1);
 assert(!JSON.stringify(f.rows.get(receipt)).includes('fixture-a'));
});
test('expired, disabled, changed rubric or version and invalid submission fail without award',async()=>{
 const f=fixture(),a=await f.begin();
 await assert.rejects(f.submit(a.sessionId,responses(),uid,start+PURPLE_TTL_MS));
 const b=await f.begin();
 f.rows.set(rub,{...rubric,answers:{...rubric.answers,alpha:['changed']}});
 await assert.rejects(f.submit(b.sessionId,responses()));
 f.rows.set(rub,rubric);
 const c=await f.begin();
 await assert.rejects(f.submit(c.sessionId,responses().slice(0,2)));
 assert.equal(f.rows.has(receipt),false);
 assert.equal(f.rows.get('purpleAssessmentSessions/'+c.sessionId).status,'open');
 f.rows.set(cat,{...catalog,enabled:false});
 await assert.rejects(f.submit(c.sessionId,responses()));
 await assert.rejects(f.begin());
});
test('account-wide quota caps starts and resets after the hour',async()=>{
 const f=fixture();
 for(let i=0;i<5;i++)await f.begin();
 await assert.rejects(f.begin(),/purple-quota-exceeded/);
 await f.begin('other-owner');
 await f.begin(uid,start+3600000);
});
