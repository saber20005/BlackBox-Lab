import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {institutionalReportOperation,validateInstitutionalRequest} from '../institutional-report-service.js';
import {cybertraceClaimId} from '../cybertrace-identity-service.js';
const now=1797310000000,id='attempt-001',receipt='institutionalAttemptReceipts/'+id;
const report='Observed evidence, limitations and a justified defensive response.';
class FakeDB{
 constructor(){this.docs=new Map();this.queue=Promise.resolve();}
 doc(path){return {path};}
 runTransaction(fn){
  const job=this.queue.then(async()=>{
   const writes=new Map();
   const tx={get:async r=>{assert.equal(writes.size,0,'read after write');return {exists:this.docs.has(r.path),data:()=>structuredClone(this.docs.get(r.path))};},
    create:(r,v)=>{assert(!this.docs.has(r.path));writes.set(r.path,structuredClone(v));},
    set:(r,v)=>writes.set(r.path,structuredClone(v))};
   const result=await fn(tx);for(const [k,v] of writes)this.docs.set(k,v);return result;
  });this.queue=job.catch(()=>{});return job;
 }
}
function fixture(){
 const db=new FakeDB();
 db.docs.set('institutionalPilotAssignments/'+id,{schemaVersion:1,enabled:true,centerId:'a',cohortId:'g1',studentUid:'bb1',scenario:'linux',minutes:30,availableUntilMs:now+3600000});
 for(const [uid,role,cohorts] of [['bb1','student',['g1']],['other','student',['g1']],['coach','instructor',['g1']],['outside','instructor',['g2']],['admin','admin',[]]])db.docs.set('institutionalPilotCenters/a/members/'+uid,{active:true,role,cohortIds:cohorts});
 db.docs.set('institutionalPilotCenters/b/members/foreign',{active:true,role:'admin',cohortIds:[]});
 const link={schemaVersion:1,status:'linked',provider:'cybertrace-48ab0',blackboxUid:'bb1',cybertraceUid:'ct1'};
 db.docs.set('blackboxUsers/bb1/identityLinks/cybertrace',link);
 db.docs.set('cybertraceIdentityClaims/'+cybertraceClaimId('ct1'),link);
 return db;
}
const op=(db,action,props={},uid='bb1',at=now,ct=null)=>institutionalReportOperation(db,{uid,data:{action,attemptId:id,...props},now:at,cybertraceUid:ct});
const bb={report,consent:true},ct={report:report+' CT',consent:true,cybertraceIdToken:'synthetic-token-not-a-real-jwt'};
test('single assignment, ordered submissions, idempotent retry, manual review',async()=>{
 const db=fixture();
 assert.equal((await op(db,'read')).state,'not_started');
 const starts=await Promise.all([op(db,'start'),op(db,'start')]);
 assert.equal(starts[0].deadlineMs,now+1800000);assert.deepEqual(starts[0],starts[1]);
 await assert.rejects(op(db,'cybertrace',ct,'bb1',now,'ct1'),/failed-precondition/);
 const first=await op(db,'blackbox',bb);assert.equal(first.state,'blackbox_submitted');
 assert.equal(first.blackbox.executionVerified,false);assert.match(first.blackbox.digest,/^[a-f0-9]{64}$/);
 await assert.rejects(op(db,'blackbox',{...bb,report:report+' changed'}),/failed-precondition/);
 assert.deepEqual(await op(db,'blackbox',bb),first);
 await assert.rejects(op(db,'cybertrace',ct,'bb1',now,'ct2'),/permission-denied/);
 const submitted=await op(db,'cybertrace',ct,'bb1',now,'ct1');assert.equal(submitted.state,'submitted');
 assert.equal(submitted.cybertrace.executionVerified,false);
 const graded=await op(db,'review',{score:81,feedback:'Review the uncertainty and supporting evidence.'},'coach');
 assert.equal(graded.review.score,81);assert.equal(graded.review.method,'human-review');
 assert.equal((await op(db,'read')).state,'graded');
 await assert.rejects(op(db,'review',{score:100,feedback:'Overwrite attempt is forbidden.'},'coach'),/failed-precondition/);
 assert.equal(db.docs.get(receipt).review.score,81);
 assert(!JSON.stringify(db.docs.get(receipt)).includes(ct.cybertraceIdToken));
});
test('strict payloads, role and tenant isolation, deadline and revoked membership',async()=>{
 const db=fixture();
 for(const uid of ['other','outside','foreign'])await assert.rejects(op(db,'read',{},uid),/permission-denied/);
 for(const data of [{action:'blackbox',attemptId:id,...bb,score:100},{action:'blackbox',attemptId:id,...bb,consent:false},{action:'start',attemptId:'../escape'},{action:'review',attemptId:id,score:true,feedback:report}])assert.throws(()=>validateInstitutionalRequest(data),/invalid-argument/);
 await assert.rejects(op(db,'review',{score:100,feedback:report}),/permission-denied/);
 await op(db,'start');
 await assert.rejects(op(db,'blackbox',bb,'bb1',now+1800000),/failed-precondition/);
 assert.equal((await op(db,'read',{},'bb1',now+1800000)).state,'expired');
 db.docs.get('institutionalPilotCenters/a/members/bb1').active=false;
 await assert.rejects(op(db,'read'),/permission-denied/);
 await assert.rejects(op(db,'read',{},'coach'),/permission-denied/);
});
test('both account-link records required at transaction time',async()=>{
 const db=fixture();await op(db,'start');await op(db,'blackbox',bb);
 db.docs.delete('cybertraceIdentityClaims/'+cybertraceClaimId('ct1'));
 await assert.rejects(op(db,'cybertrace',ct,'bb1',now,'ct1'),/permission-denied/);
 assert.equal(db.docs.get(receipt).cybertrace,null);
});
test('callable remains gated and all institutional storage is client denied',()=>{
 const index=readFileSync(new URL('../index.js',import.meta.url),'utf8');
 const endpoint=index.slice(index.indexOf('export const institutionalPilotAttempt'));
 assert.match(endpoint,/enforceAppCheck: true/);
 assert.match(endpoint,/INSTITUTIONAL_PILOT_ENABLED!=='true'/);
 assert.match(endpoint,/verifyIdToken\(jwt,true\)/);
 assert.match(endpoint,/verifyIdToken\(request.data.cybertraceIdToken,true\)/);
 const rules=readFileSync(new URL('../../firestore.rules',import.meta.url),'utf8');
 assert.match(rules,/match \/institutionalAttemptReceipts\/\{receiptId\} \{ allow read, write: if false; \}/);
});
