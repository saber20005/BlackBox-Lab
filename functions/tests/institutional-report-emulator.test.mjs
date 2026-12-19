import test,{after,before} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {institutionalReportOperation} from '../institutional-report-service.js';
import {cybertraceClaimId} from '../cybertrace-identity-service.js';

// Real Firestore SDK transactions, but only against the local demo emulator.
// The verified CyberTrace UID is injected at the service seam; real dual-project
// token verification is a separate live staging gate, not asserted by this test.
const host=process.env.FIRESTORE_EMULATOR_HOST;
if(!host){
 test('Institutional report integration requires the Firestore emulator',{skip:true},()=>{});
}else{
 assert.match(host,/^(127\.0\.0\.1|localhost):\d+$/);
 const root=process.env.BLACKBOX_FIREBASE_TEST_DEPS;assert(root);
 const require=createRequire(root+'/package.json');
 const {initializeApp,deleteApp}=require('firebase-admin/app');
 const {getFirestore}=require('firebase-admin/firestore');
 let app,db;
 before(()=>{app=initializeApp({projectId:'demo-blackbox-account-tests'},'institutional-real-emulator');db=getFirestore(app);});
 after(async()=>{if(app)await deleteApp(app);});
 const report='Synthetic evidence: observed login events, context, uncertainty and a justified follow-up.';
 const bb={report,consent:true};
 const ct={report:report+' Second case.',consent:true,cybertraceIdToken:'synthetic-only-not-a-real-token'};
 const review={score:87,feedback:'Human review of evidence, limitations and defensive action.'};
 async function fixture(){
  const tag=randomUUID(),id='attempt-'+tag,student='student-'+tag,other='other-'+tag,coach='coach-'+tag,wrongCoach='wrong-'+tag,foreign='foreign-'+tag,center='center-'+tag,otherCenter='foreign-center-'+tag,ctUid='ct-'+tag,now=Date.now();
  const assignment='institutionalPilotAssignments/'+id,receipt='institutionalAttemptReceipts/'+id;
  const member=uid=>'institutionalPilotCenters/'+center+'/members/'+uid;
  const own='blackboxUsers/'+student+'/identityLinks/cybertrace';
  const claim='cybertraceIdentityClaims/'+cybertraceClaimId(ctUid);
  const link={schemaVersion:1,status:'linked',provider:'cybertrace-48ab0',blackboxUid:student,cybertraceUid:ctUid};
  const batch=db.batch();
  batch.set(db.doc(assignment),{schemaVersion:1,enabled:true,centerId:center,cohortId:'g1',studentUid:student,scenario:'auth',minutes:30,availableUntilMs:now+3600000});
  for(const [uid,role,cohortIds] of [[student,'student',['g1']],[other,'student',['g1']],[coach,'instructor',['g1']],[wrongCoach,'instructor',['g2']]])batch.set(db.doc(member(uid)),{active:true,role,cohortIds});
  batch.set(db.doc('institutionalPilotCenters/'+otherCenter+'/members/'+foreign),{active:true,role:'admin',cohortIds:[]});
  batch.set(db.doc(own),link);batch.set(db.doc(claim),link);await batch.commit();
  const op=(action,props={},uid=student,at=now,cybertraceUid=null)=>institutionalReportOperation(db,{uid,data:{action,attemptId:id,...props},now:at,cybertraceUid});
  return {id,student,other,coach,wrongCoach,foreign,ctUid,now,receipt,member,own,claim,op};
 }
 test('actual transactional lifecycle: concurrent start, ordered reports, duplicate retries and one human review',async()=>{
  const f=await fixture(),{op,student,coach,ctUid,now}=f;
  assert.equal((await op('read')).state,'not_started');
  const starts=await Promise.all([op('start'),op('start')]);
  assert.deepEqual(starts[0],starts[1]);assert.equal(starts[0].deadlineMs,now+1800000);
  await assert.rejects(op('cybertrace',ct,student,now,ctUid),/failed-precondition/);
  await assert.rejects(op('review',review,coach),/failed-precondition/);
  const first=await Promise.all([op('blackbox',bb),op('blackbox',bb)]);
  assert.deepEqual(first[0],first[1]);assert.equal(first[0].state,'blackbox_submitted');assert.equal(first[0].blackbox.executionVerified,false);
  await assert.rejects(op('blackbox',{...bb,report:report+' altered'}),/failed-precondition/);
  const second=await Promise.all([op('cybertrace',ct,student,now,ctUid),op('cybertrace',ct,student,now,ctUid)]);
  assert.deepEqual(second[0],second[1]);assert.equal(second[0].state,'submitted');assert.equal(second[0].cybertrace.executionVerified,false);
  const grades=await Promise.allSettled([op('review',review,coach),op('review',{...review,score:12},coach)]);
  assert.equal(grades.filter(g=>g.status==='fulfilled').length,1);
  const winner=grades.find(g=>g.status==='fulfilled').value;
  const rejected=grades.find(g=>g.status==='rejected');assert.match(rejected.reason.message,/failed-precondition/);
  const saved=(await db.doc(f.receipt).get()).data();
  assert.equal(saved.state,'graded');assert.equal(saved.review.score,winner.review.score);assert.equal(saved.review.reviewerUid,coach);
  const studentView=await op('read');assert.equal(studentView.review.score,winner.review.score);
  assert.equal(Object.hasOwn(studentView.review,'reviewerUid'),false);
  assert.equal(studentView.provenance,'student-authored-unverified-execution');
  assert.doesNotMatch(JSON.stringify(saved),/synthetic-only-not-a-real-token/);
  assert.equal((await db.doc('blackboxUsers/'+student+'/state/progress').get()).exists,false);
 });
 test('actual transaction rejects other student, foreign center and wrong cohort; revocation is rechecked',async()=>{
  const f=await fixture();
  for(const uid of [f.other,f.wrongCoach,f.foreign]){
   await assert.rejects(f.op('read',{},uid),/permission-denied/);
   await assert.rejects(f.op('start',{},uid),/permission-denied/);
  }
  await assert.rejects(f.op('start',{},f.coach),/permission-denied/);
  await f.op('start');await f.op('blackbox',bb);
  await assert.rejects(f.op('cybertrace',ct,f.student,f.now,'wrong-ct'),/permission-denied/);
  await db.doc(f.claim).delete();
  await assert.rejects(f.op('cybertrace',ct,f.student,f.now,f.ctUid),/permission-denied/);
  assert.equal((await db.doc(f.receipt).get()).data().cybertrace,null);
  await db.doc(f.member(f.student)).update({active:false});
  await assert.rejects(f.op('read'),/permission-denied/);
  await assert.rejects(f.op('read',{},f.coach),/permission-denied/);
 });
 test('actual deadline prevents late submissions; repeated start cannot extend it',async()=>{
  const f=await fixture();
  const first=await f.op('start');
  assert.equal((await f.op('start',{},f.student,f.now+1000)).deadlineMs,first.deadlineMs);
  assert.equal((await f.op('read',{},f.student,first.deadlineMs)).state,'expired');
  await assert.rejects(f.op('blackbox',bb,f.student,first.deadlineMs),/failed-precondition/);
  assert.equal((await db.doc(f.receipt).get()).data().blackbox,null);
 });
}
