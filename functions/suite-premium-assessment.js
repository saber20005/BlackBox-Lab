// Private paid-training assessment. The production entitlement resolver is
// fail-closed until a reviewed release changes SUITE_RELEASE.
import {createHash,randomUUID} from "node:crypto";
import {suiteFeatureAllowed} from "./suite-membership.js";
import {projectPremiumSoc,PREMIUM_SOC_IDS} from "./suite-premium-content.js";
const ID="PRO-SOC-001";
export const PREMIUM_ASSESSMENT_POLICY=Object.freeze({scenarioId:ID,ttlMs:20*60_000,hourlyStarts:5,maxScore:100});
const P=PREMIUM_ASSESSMENT_POLICY;
const exact=(v,keys)=>v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const hash=v=>createHash("sha256").update(v).digest("hex");
// Keep legacy PRO-SOC-001 result keys; use a separate namespace for other scenarios.
export const premiumResultKey=(uid,scenarioId)=>scenarioId===ID?hash(uid):hash(JSON.stringify([uid,scenarioId]));
const validUid=v=>typeof v==="string"&&v.length>0&&v.length<=128&&!v.includes("/");
const uuid=v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const fail=message=>{throw Error(message);};
export function normalizePremiumAnswer(v){
 if(typeof v!=="string"||!v.trim()||v.length>160)fail("invalid-premium-answer");
 return v.trim().toLowerCase().replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776));
}
export function premiumAssessmentBundle(c,r,scenarioId=c?.id){
 const scenario=projectPremiumSoc(c,scenarioId);
 if(!Number.isSafeInteger(c.version)||c.version<1||c.version>1000000||scenario.tasks.length!==5)fail("invalid-premium-catalog");
 if(!exact(r,["schemaVersion","scenarioId","version","enabled","reviewed","answers"])||r.schemaVersion!==1||r.scenarioId!==scenarioId||r.version!==c.version||r.enabled!==true||r.reviewed!==true||
 !exact(r.answers,scenario.tasks.map(t=>t.id)))fail("invalid-premium-rubric");
 const answers=scenario.tasks.map(t=>{
  const accepted=r.answers[t.id];
  if(!Array.isArray(accepted)||accepted.length<1||accepted.length>5)fail("invalid-premium-rubric");
  return {id:t.id,accepted:[...new Set(accepted.map(normalizePremiumAnswer))].sort()};
 });
 const challenge={...scenario,version:c.version,maxScore:P.maxScore};
 return {challenge,answers,fingerprint:hash(JSON.stringify({challenge,answers}))};
}
export function gradePremiumSoc(responses,bundle){
 if(!Array.isArray(responses)||responses.length!==bundle.answers.length)fail("invalid-premium-submission");
 const seen=new Map();
 for(const row of responses){
  if(!exact(row,["taskId","answer"])||!bundle.answers.some(t=>t.id===row.taskId)||seen.has(row.taskId))fail("invalid-premium-submission");
  seen.set(row.taskId,normalizePremiumAnswer(row.answer));
 }
 return bundle.answers.reduce((n,t)=>n+(t.accepted.includes(seen.get(t.id))?20:0),0);
}
// Injection is server-side only, for isolated tests. No callable accepts it.
export function createPremiumSocAssessment(db,{clock=Date.now,authorize=suiteFeatureAllowed}={}){
 const refs=(uid,scenarioId)=>({membership:db.doc("suiteMemberships/"+uid),catalog:db.doc("suitePremiumSoc/"+scenarioId),rubric:db.doc("suitePremiumSocRubrics/"+scenarioId),quota:db.doc("suitePremiumSocQuotas/"+hash(uid)),result:db.doc("suitePremiumSocResults/"+premiumResultKey(uid,scenarioId))});
 const now=()=>{const t=clock();if(!Number.isSafeInteger(t)||t<0)fail("invalid-clock");return t;};
 const access=(member,t)=>{if(!authorize(member.exists?member.data():null,"advanced-soc",t))fail("premium-access-denied");};
 return Object.freeze({
  async begin(uid,scenarioId){
   if(!validUid(uid)||!PREMIUM_SOC_IDS.includes(scenarioId))fail("invalid-premium-request");
   const ref=refs(uid,scenarioId),id=randomUUID(),session=db.doc("suitePremiumSocSessions/"+id);
   return db.runTransaction(async tx=>{
    const t=now(),member=await tx.get(ref.membership);access(member,t);
    const [c,r,q]=await Promise.all([tx.get(ref.catalog),tx.get(ref.rubric),tx.get(ref.quota)]);
    if(!c.exists||!r.exists)fail("premium-content-unavailable");
    const bundle=premiumAssessmentBundle(c.data(),r.data(),scenarioId);
    const prior=q.exists?q.data().starts:[];
    if(!Array.isArray(prior)||prior.length>P.hourlyStarts||prior.some(x=>!Number.isSafeInteger(x)||x<0||x>t))fail("invalid-premium-quota");
    const starts=prior.filter(x=>x>t-3600_000);
    if(starts.length>=P.hourlyStarts)fail("premium-quota");
    const expiresAtMs=t+P.ttlMs;
    tx.set(ref.quota,{starts:[...starts,t]});
    tx.create(session,{schemaVersion:1,uid,scenarioId:scenarioId,fingerprint:bundle.fingerprint,status:"open",expiresAtMs,createdAtMs:t});
    return {sessionId:id,expiresAtMs,challenge:bundle.challenge};
   });
  },
  async submit(uid,scenarioId,id,responses){
   if(!validUid(uid)||!PREMIUM_SOC_IDS.includes(scenarioId)||!uuid(id))fail("invalid-premium-request");
   const ref=refs(uid,scenarioId),session=db.doc("suitePremiumSocSessions/"+id);
   return db.runTransaction(async tx=>{
    const t=now(),member=await tx.get(ref.membership);access(member,t);
    const [ss,c,r,p]=await Promise.all([tx.get(session),tx.get(ref.catalog),tx.get(ref.rubric),tx.get(ref.result)]);
    const s=ss.exists?ss.data():null;
    if(!s||s.schemaVersion!==1||s.uid!==uid||s.scenarioId!==scenarioId||s.status!=="open"||!Number.isSafeInteger(s.expiresAtMs)||s.expiresAtMs<=t||!c.exists||!r.exists)fail("premium-session-unavailable");
    const bundle=premiumAssessmentBundle(c.data(),r.data(),scenarioId);
    if(s.fingerprint!==bundle.fingerprint)fail("premium-content-changed");
    const score=gradePremiumSoc(responses,bundle),prior=p.exists?p.data():null;
    if(prior&&(!Number.isInteger(prior.bestScore)||prior.bestScore<0||prior.bestScore>100||prior.bestScore%20!==0||prior.scenarioId!==scenarioId||prior.uid!==uid||prior.schemaVersion!==1||prior.version!==bundle.challenge.version))fail("premium-result-version-unavailable");
    const bestScore=Math.max(prior?.bestScore??0,score);
    tx.update(session,{status:"consumed",consumedAtMs:t});
    if(!prior||score>prior.bestScore)tx.set(ref.result,{schemaVersion:1,uid,scenarioId:scenarioId,version:bundle.challenge.version,bestScore,updatedAtMs:t});
    return {scenarioId:scenarioId,score,bestScore,maxScore:P.maxScore,verifiedKnowledge:true,credentialEligible:false};
   });
  }
 });
}
