import test from "node:test";
import assert from "node:assert/strict";
import {premiumAssessmentBundle,gradePremiumSoc,createPremiumSocAssessment,PREMIUM_ASSESSMENT_POLICY as P} from "../suite-premium-assessment.js";
const id=P.scenarioId;
const catalog={schemaVersion:1,id,version:1,reviewed:true,enabled:true,title:"Synthetic exercise",brief:"Analyze the evidence.",evidence:["record A","record B","record C"],tasks:Array.from({length:5},(_,i)=>({id:"task-"+i,prompt:"Inspect event "+i}))};
const rubric={schemaVersion:1,scenarioId:id,version:1,reviewed:true,enabled:true,answers:Object.fromEntries(catalog.tasks.map((t,i)=>[t.id,[String(i+1)]]))};
const responses=catalog.tasks.map((t,i)=>({taskId:t.id,answer:String(i+1)}));
function fakeDb(){
 let docs=new Map([["suitePremiumSoc/"+id,catalog],["suitePremiumSocRubrics/"+id,rubric],["suiteMemberships/alice",{testAllowed:true}],["suiteMemberships/bob",{testAllowed:true}]]);
 let pending=Promise.resolve();
 return {docs,doc:path=>path,runTransaction(fn){
  const run=pending.then(async()=>{
   const copy=new Map([...docs].map(([k,v])=>[k,structuredClone(v)]));
   const tx={get:async k=>({exists:copy.has(k),data:()=>structuredClone(copy.get(k))}),set:(k,v)=>copy.set(k,v),create:(k,v)=>{if(copy.has(k))throw Error("exists");copy.set(k,v);},update:(k,v)=>copy.set(k,{...copy.get(k),...v})};
   const result=await fn(tx);docs.clear();for(const [k,v] of copy)docs.set(k,v);return result;
  });pending=run.catch(()=>{});return run;
 }};
}
test("premium rubric remains private; exact five responses and Arabic digits are scored",()=>{
 const b=premiumAssessmentBundle(catalog,rubric);
 assert.equal(gradePremiumSoc(responses,b),100);
 assert.equal(gradePremiumSoc([{taskId:"task-0",answer:"١"},...responses.slice(1)],b),100);
 assert.throws(()=>gradePremiumSoc([...responses.slice(0,4),responses[0]],b),/invalid-premium-submission/);
 assert.throws(()=>premiumAssessmentBundle(catalog,{...rubric,version:2}),/invalid-premium-rubric/);
 assert.equal(Object.hasOwn(b.challenge,"answers"),false);
});
test("production factory cannot start before sales release",async()=>{
 const db=fakeDb();
 await assert.rejects(createPremiumSocAssessment(db).begin("alice",id),/premium-access-denied/);
 assert.equal([...db.docs.keys()].some(k=>k.startsWith("suitePremiumSocSessions/")),false);
});
test("isolated test authorization: owner, entitlement expiry, replay, revision and best score",async()=>{
 const db=fakeDb();let t=100000;
 const svc=createPremiumSocAssessment(db,{clock:()=>t,authorize:m=>m?.testAllowed===true});
 const s=await svc.begin("alice",id);
 assert.equal(Object.hasOwn(s.challenge,"answers"),false);
 assert.equal(Object.hasOwn(s,"fingerprint"),false);
 await assert.rejects(svc.submit("bob",id,s.sessionId,responses),/premium-session-unavailable/);
 db.docs.set("suiteMemberships/alice",{testAllowed:false});
 await assert.rejects(svc.submit("alice",id,s.sessionId,responses),/premium-access-denied/);
 db.docs.set("suiteMemberships/alice",{testAllowed:true});
 const both=await Promise.allSettled([svc.submit("alice",id,s.sessionId,responses),svc.submit("alice",id,s.sessionId,responses)]);
 assert.equal(both.filter(x=>x.status==="fulfilled").length,1);
 assert.equal(both.find(x=>x.status==="fulfilled").value.bestScore,100);
 const next=await svc.begin("alice",id);
 assert.equal((await svc.submit("alice",id,next.sessionId,responses.map(r=>({...r,answer:"wrong"})))).bestScore,100);
 const expired=await svc.begin("alice",id);t+=P.ttlMs;
 await assert.rejects(svc.submit("alice",id,expired.sessionId,responses),/premium-session-unavailable/);
 const edited=await svc.begin("alice",id);
 db.docs.set("suitePremiumSocRubrics/"+id,{...rubric,answers:{...rubric.answers,"task-0":["different"]}});
 await assert.rejects(svc.submit("alice",id,edited.sessionId,responses),/premium-content-changed/);
 await svc.begin("alice",id);
 await assert.rejects(svc.begin("alice",id),/premium-quota/);
 assert.equal([...db.docs.keys()].some(k=>k.startsWith("blackboxUsers/")),false);
});
