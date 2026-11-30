import { createHash, randomUUID } from 'node:crypto';

export const PURPLE_ASSESSMENTS=Object.freeze(['PT-001-practical','PT-001-defensive','PT-002-practical','PT-002-defensive']);
export const PURPLE_MAX_SCORE=30;
export const PURPLE_TTL_MS=15*60*1000;
export const PURPLE_HOURLY_LIMIT=5;
const exact=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
const text=(v,max,min=1)=>typeof v==='string'&&v.length<=max&&v.trim().length>=min;
const slug=v=>typeof v==='string'&&/^[a-z][a-z0-9-]{0,47}$/.test(v)&&!['constructor','prototype','__proto__'].includes(v);
const validUid=v=>typeof v==='string'&&v.length>0&&v.length<=128&&!v.includes('/');
const uuidOK=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
export function requirePurpleAssessment(id){
 if(!PURPLE_ASSESSMENTS.includes(id))throw Error('invalid-assessment');
 return id;
}
export function normalizePurpleAnswer(v){
 if(!text(v,160))throw Error('invalid-answer');
 return v.trim().toLowerCase().replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776));
}
// Independent reviewed unseen fixtures, not the public practice answer bank.
// Both documents are provisioned by an administrator using Admin SDK only.
export function purpleAssessmentBundle(c,r,id){
 requirePurpleAssessment(id);
 if(!exact(c,['schemaVersion','assessmentId','version','enabled','reviewed','scenario','tasks'])||
 c.schemaVersion!==1||c.assessmentId!==id||c.enabled!==true||c.reviewed!==true||
 !Number.isSafeInteger(c.version)||c.version<1||c.version>1000000||!text(c.scenario,6000,30)||
 !Array.isArray(c.tasks)||c.tasks.length!==3||
 !c.tasks.every(t=>exact(t,['id','prompt'])&&slug(t.id)&&text(t.prompt,600,10))||
 new Set(c.tasks.map(t=>t.id)).size!==3)throw Error('invalid-catalog');
 if(!exact(r,['schemaVersion','assessmentId','version','enabled','reviewed','answers'])||
 r.schemaVersion!==1||r.assessmentId!==id||r.version!==c.version||r.enabled!==true||r.reviewed!==true||
 !exact(r.answers,c.tasks.map(t=>t.id))||
 !c.tasks.every(t=>Array.isArray(r.answers[t.id])&&r.answers[t.id].length>=1&&r.answers[t.id].length<=5&&r.answers[t.id].every(a=>text(a,160))))
 throw Error('invalid-rubric');
 const challenge={assessmentId:id,version:c.version,scenario:c.scenario,tasks:c.tasks.map(t=>({id:t.id,prompt:t.prompt})),maxScore:PURPLE_MAX_SCORE};
 const answers=c.tasks.map(t=>({id:t.id,accepted:r.answers[t.id].map(normalizePurpleAnswer).sort()}));
 // Never send this digest or the answers to the browser. It pins the exact rubric
 // and public scenario, even if an administrator edits without bumping version.
 const fingerprint=createHash('sha256').update(JSON.stringify({challenge,answers})).digest('hex');
 return {challenge,answers,fingerprint};
}
export function gradePurpleResponses(responses,bundle){
 if(!Array.isArray(responses)||responses.length!==3)throw Error('invalid-submission');
 const seen=new Map();
 for(const row of responses){
  if(!exact(row,['taskId','answer'])||!bundle.answers.some(t=>t.id===row.taskId)||seen.has(row.taskId))throw Error('invalid-submission');
  seen.set(row.taskId,normalizePurpleAnswer(row.answer));
 }
 return bundle.answers.reduce((score,t)=>score+(t.accepted.includes(seen.get(t.id))?10:0),0);
}
function nextQuota(prior,now){
 if(!Number.isSafeInteger(now)||now<0)throw Error('invalid-clock');
 if(!prior)return {windowStartMs:now,count:1};
 if(!exact(prior,['windowStartMs','count'])||!Number.isSafeInteger(prior.windowStartMs)||prior.windowStartMs<0||
 !Number.isInteger(prior.count)||prior.count<1||prior.count>PURPLE_HOURLY_LIMIT||now<prior.windowStartMs)throw Error('invalid-quota');
 if(now-prior.windowStartMs>=3600000)return {windowStartMs:now,count:1};
 if(prior.count>=PURPLE_HOURLY_LIMIT)throw Error('purple-quota-exceeded');
 return {windowStartMs:prior.windowStartMs,count:prior.count+1};
}
const refs=(db,id)=>[db.doc('purpleAssessmentCatalog/'+id),db.doc('purpleAssessmentRubrics/'+id)];
export async function beginPurpleAssessment(db,FV,{uid,assessmentId},now=Date.now,uuid=randomUUID){
 if(!validUid(uid))throw Error('unauthenticated');
 requirePurpleAssessment(assessmentId);
 const sessionId=uuid();if(!uuidOK(sessionId))throw Error('invalid-session');
 const [cat,rub]=refs(db,assessmentId),quota=db.doc('purpleAssessmentQuotas/'+uid),session=db.doc('purpleAssessmentSessions/'+sessionId);
 return db.runTransaction(async tx=>{
  const [c,r,q]=await Promise.all([tx.get(cat),tx.get(rub),tx.get(quota)]);
  if(!c.exists||!r.exists)throw Error('unavailable-assessment');
  const bundle=purpleAssessmentBundle(c.data(),r.data(),assessmentId);
  const current=now(),next=nextQuota(q.exists?q.data():null,current),expiresAtMs=current+PURPLE_TTL_MS;
  tx.set(quota,next);
  tx.create(session,{uid,assessmentId,status:'open',fingerprint:bundle.fingerprint,expiresAtMs,createdAt:FV.serverTimestamp()});
  return {sessionId,expiresAtMs,challenge:bundle.challenge};
 });
}
export async function submitPurpleAssessment(db,FV,{uid,assessmentId,sessionId,responses},now=Date.now){
 if(!validUid(uid))throw Error('unauthenticated');
 requirePurpleAssessment(assessmentId);
 if(!uuidOK(sessionId))throw Error('invalid-session');
 const [cat,rub]=refs(db,assessmentId),session=db.doc('purpleAssessmentSessions/'+sessionId);
 const receipt=db.doc('blackboxUsers/'+uid+'/verifiedPurpleAssessments/'+assessmentId);
 return db.runTransaction(async tx=>{
  const [ss,c,r,p]=await Promise.all([tx.get(session),tx.get(cat),tx.get(rub),tx.get(receipt)]);
  const s=ss.exists?ss.data():null,current=now();
  if(!s||s.uid!==uid||s.assessmentId!==assessmentId||s.status!=='open'||
   !Number.isSafeInteger(current)||!Number.isSafeInteger(s.expiresAtMs)||current>=s.expiresAtMs||!c.exists||!r.exists)throw Error('invalid-session');
  const bundle=purpleAssessmentBundle(c.data(),r.data(),assessmentId);
  if(s.fingerprint!==bundle.fingerprint)throw Error('rubric-changed');
  const score=gradePurpleResponses(responses,bundle),prior=p.exists?p.data():null;
  if(prior&&(!exact(prior,['schemaVersion','source','assessmentId','bestScore','maxScore','rubricVersion','firstVerifiedAt','updatedAt'])||
   prior.schemaVersion!==1||prior.source!=='server-grading'||prior.assessmentId!==assessmentId||prior.maxScore!==PURPLE_MAX_SCORE||
   !Number.isInteger(prior.bestScore)||prior.bestScore<0||prior.bestScore>PURPLE_MAX_SCORE||prior.bestScore%10!==0||
   !Number.isSafeInteger(prior.rubricVersion)||prior.rubricVersion!==bundle.challenge.version||!prior.firstVerifiedAt||!prior.updatedAt))throw Error('invalid-prior-result');
  const previous=prior?.bestScore??0,bestScore=Math.max(score,previous),earnedVerifiedPoints=bestScore-previous;
  tx.update(session,{status:'consumed',consumedAt:FV.serverTimestamp()});
  // One canonical best-score receipt per account and assessment; never increment
  // a client-controlled XP balance. The difference is informational, not a credit API.
  if(!prior||score>previous)tx.set(receipt,{schemaVersion:1,source:'server-grading',assessmentId,bestScore,maxScore:PURPLE_MAX_SCORE,
   rubricVersion:bundle.challenge.version,firstVerifiedAt:prior?.firstVerifiedAt??FV.serverTimestamp(),updatedAt:FV.serverTimestamp()});
  return {assessmentId,score,bestScore,maxScore:PURPLE_MAX_SCORE,earnedVerifiedPoints,verifiedByServer:true,credentialEligible:false};
 });
}
