import { createHash } from 'node:crypto';
import { cybertraceClaimId } from './cybertrace-identity-service.js';

// Explicitly provisioned pilot assignments only. A report is student-authored
// evidence, not an attestation that a lab ran. No certificate/XP writes.
const idOK = v => typeof v==='string' && /^[A-Za-z0-9_-]{1,80}$/.test(v);
const uidOK = v => typeof v==='string' && v.length>0 && v.length<=128 && !v.includes('/') && v!=='.' && v!=='..';
const scenarios = new Set(['auth','network','linux','web']);
const fail = code => { throw Error(code); };
const textOK = (v,min,max) => typeof v==='string' && v.length<=max && v.trim().length>=min;
const hash = value => createHash('sha256').update(value,'utf8').digest('hex');
const shapes = {
 read:['action','attemptId'],
 start:['action','attemptId'],
 blackbox:['action','attemptId','report','consent'],
 cybertrace:['action','attemptId','report','consent','cybertraceIdToken'],
 review:['action','attemptId','score','feedback'],
};
export function validateInstitutionalRequest(data){
 if(!data||typeof data!=='object'||Array.isArray(data)||!Object.hasOwn(shapes,data.action)||!idOK(data.attemptId))fail('invalid-argument');
 const keys=shapes[data.action];
 if(Object.keys(data).length!==keys.length||!keys.every(k=>Object.hasOwn(data,k)))fail('invalid-argument');
 if(['blackbox','cybertrace'].includes(data.action)&&(!textOK(data.report,30,4000)||data.consent!==true))fail('invalid-argument');
 if(data.action==='cybertrace'&&(!textOK(data.cybertraceIdToken,20,8192)))fail('invalid-argument');
 if(data.action==='review'&&(!Number.isInteger(data.score)||data.score<0||data.score>100||!textOK(data.feedback,10,1000)))fail('invalid-argument');
}
const memberAllowed=(m,role,cohort)=>m?.active===true&&m.role===role&&Array.isArray(m.cohortIds)&&m.cohortIds.includes(cohort);
const validAssignment=a=>a?.schemaVersion===1&&a.enabled===true&&idOK(a.centerId)&&idOK(a.cohortId)&&uidOK(a.studentUid)&&scenarios.has(a.scenario)&&Number.isInteger(a.minutes)&&a.minutes>=5&&a.minutes<=50&&Number.isSafeInteger(a.availableUntilMs);
const linked=(a,b,uid,ct)=>[a,b].every(v=>v?.schemaVersion===1&&v.status==='linked'&&v.provider==='cybertrace-48ab0'&&v.blackboxUid===uid&&v.cybertraceUid===ct);
function snapshot(s){return s.exists?s.data():null;}
function view(a,r,role,now){
 return {schemaVersion:1,scenario:a.scenario,role,state:!r?'not_started':r.state==='graded'?'graded':r.state==='submitted'?'submitted':now>=r.deadlineMs?'expired':r.state,deadlineMs:r?.deadlineMs??null,blackbox:r?.blackbox??null,cybertrace:r?.cybertrace??null,review:r?.review?{score:r.review.score,feedback:r.review.feedback,reviewedAtMs:r.review.reviewedAtMs,method:r.review.method}:null,provenance:'student-authored-unverified-execution'};
}
export async function institutionalReportOperation(db,{uid,data,cybertraceUid=null,now:fixedNow}){
 validateInstitutionalRequest(data);
 if(!uidOK(uid)||(fixedNow!==undefined&&!Number.isSafeInteger(fixedNow)))fail('permission-denied');
 const {action,attemptId}=data;
 return db.runTransaction(async tx=>{
  const now=fixedNow??Date.now();
  const a=snapshot(await tx.get(db.doc('institutionalPilotAssignments/'+attemptId)));
  if(!validAssignment(a))fail('permission-denied');
  const memberPath=u=>'institutionalPilotCenters/'+a.centerId+'/members/'+u;
  const m=snapshot(await tx.get(db.doc(memberPath(uid))));
  const student=uid===a.studentUid&&memberAllowed(m,'student',a.cohortId);
  const reviewer=uid!==a.studentUid&&m?.active===true&&(m.role==='admin'||memberAllowed(m,'instructor',a.cohortId));
  if(!student&&!reviewer)fail('permission-denied');
  if(action==='review'&&!reviewer||!['read','review'].includes(action)&&!student)fail('permission-denied');
  if(reviewer&&!memberAllowed(snapshot(await tx.get(db.doc(memberPath(a.studentUid)))),'student',a.cohortId))fail('permission-denied');
  const ref=db.doc('institutionalAttemptReceipts/'+attemptId),r=snapshot(await tx.get(ref));
  if(r&&(r.schemaVersion!==1||r.studentUid!==a.studentUid||r.centerId!==a.centerId||r.cohortId!==a.cohortId||r.scenario!==a.scenario))fail('failed-precondition');
  const role=student?'student':'reviewer';
  if(action==='read')return view(a,r,role,now);
  if(action==='start'){
   if(r)return view(a,r,role,now);
   if(now>=a.availableUntilMs)fail('failed-precondition');
   const record={schemaVersion:1,studentUid:uid,centerId:a.centerId,cohortId:a.cohortId,scenario:a.scenario,state:'started',startedAtMs:now,deadlineMs:Math.min(now+a.minutes*60000,a.availableUntilMs),blackbox:null,cybertrace:null,review:null};
   tx.create(ref,record);return view(a,record,role,now);
  }
  if(!r)fail('failed-precondition');
  if(action==='review'){
   if(r.state!=='submitted')fail('failed-precondition');
   const review={score:data.score,feedback:data.feedback.trim(),reviewedAtMs:now,reviewerUid:uid,method:'human-review'};
   const next={...r,state:'graded',review};tx.set(ref,next);return view(a,next,role,now);
  }
  if(action==='cybertrace'){
   if(!uidOK(cybertraceUid))fail('permission-denied');
   const own=snapshot(await tx.get(db.doc('blackboxUsers/'+uid+'/identityLinks/cybertrace')));
   const claim=snapshot(await tx.get(db.doc('cybertraceIdentityClaims/'+cybertraceClaimId(cybertraceUid))));
   if(!linked(own,claim,uid,cybertraceUid))fail('permission-denied');
  }
  const report=data.report.trim(),digest=hash(report);
  // Identical retries are safe, including after a lost response. No overwrite.
  if(r[action]){
   if(r[action].digest!==digest)fail('failed-precondition');
   return view(a,r,role,now);
  }
  if(now>=r.deadlineMs||now>=a.availableUntilMs||r.state!==(action==='blackbox'?'started':'blackbox_submitted'))fail('failed-precondition');
  const entry={report,digest,receivedAtMs:now,declaredStage:action,executionVerified:false};
  const next={...r,[action]:entry,state:action==='blackbox'?'blackbox_submitted':'submitted'};
  tx.set(ref,next);return view(a,next,role,now);
 });
}
